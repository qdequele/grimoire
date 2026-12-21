-- Optional Discord delivery. Only the server can reach this interface. The
-- Keeper grants one channel per game, and approves each message separately.
-- Job rows hold a reference and fingerprint, never message text or a token.
create table circle.channels (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null unique,
  owner_id uuid not null,
  channel text not null check(channel ~ '^[0-9]{15,22}$'),
  credential text not null check(length(credential)<1500),
  verified boolean not null default false,
  permissions text[] not null default '{}' check(permissions <@ array['invite','dice','recap','reminder']::text[]),
  blocked_until timestamptz not null default '-infinity',
  foreign key(game_id,owner_id) references public.games(id,owner_id) on delete cascade
);
create table circle.outbox (
  id uuid primary key default gen_random_uuid(),
  binding uuid not null references circle.channels on delete cascade,
  kind text not null check(kind in ('test','invite','dice','recap','reminder')),
  source uuid not null,
  proof text not null,
  lang text not null check(lang in ('fr','en')),
  state text not null default 'waiting' check(state in ('waiting','sending','cancelled','delivered','failed','unknown')),
  tries int not null default 0 check(tries between 0 and 4),
  created_at timestamptz not null default now(),
  due timestamptz not null,
  deadline timestamptz not null,
  lease uuid,
  unique(binding,kind,source,proof)
);
create index delivery_pending on circle.outbox(due) where state in ('waiting','sending');
alter table circle.channels enable row level security;
alter table circle.outbox enable row level security;

-- A positive allowlist. No labels, seat names, targets, journal text, private
-- links or free-form messages. Only an immutable, approved recap can carry prose.
create function circle.delivery_sources(b circle.channels)
returns table(kind text, source uuid, payload jsonb, proof text, due timestamptz, created timestamptz)
language sql stable set search_path = '' set timezone='UTC' as $$
  with candidates(kind,source,payload,due,created) as (
    select 'test',b.id,'{}'::jsonb,now(),now() where not b.verified
    union all
    select 'invite',s.id,jsonb_build_object('code',s.code),now(),s.created_at
      from circle.sessions s where s.game_id=b.game_id and s.ended_at is null
    union all
    select 'dice',r.id,jsonb_build_object('result',r.answer->'result','passed',r.answer->'passed'),now(),r.created_at
      from circle.checks r join circle.sessions s on s.id=r.session_id
      where s.game_id=b.game_id and s.ended_at is null and r.status='resolved' and r.audience='table'
        and not exists(select from circle.checks x where x.previous=r.id)
    union all
    select 'recap',r.id,jsonb_build_object('body',r.body,'version',r.version),now(),r.created_at
      from circle.recaps r join circle.sessions s on s.id=r.session_id
      where s.game_id=b.game_id and octet_length(r.body)<=1900 and circle.clean_text(r.body)
    union all
    select 'reminder',m.id,jsonb_build_object('at',floor(extract(epoch from m.chosen)),'version',m.version),
        greatest(now(),m.chosen-interval '1 hour'),m.created_at
      from circle.meetings m join circle.chapters h on h.campaign_id=m.campaign_id
      join circle.campaigns c on c.id=h.campaign_id
      where h.game_id=b.game_id and c.owner_id=b.owner_id and m.chosen>now() and m.reminders and not m.cancelled
  )
  select kind,source,payload,encode(extensions.digest(b.id::text||kind||source::text||payload::text,'sha256'),'hex'),due,created
    from candidates where kind='test' or (b.verified and kind=any(b.permissions));
$$;

create function circle.delivery_status(b circle.channels) returns jsonb language sql stable set search_path = '' as $$
  select case when b.id is null then jsonb_build_object('connected',false)
  else jsonb_build_object('connected',true,'binding',b.id,'channel',b.channel,'verified',b.verified,'permissions',b.permissions,
    'options',coalesce((select jsonb_agg(to_jsonb(d)) from (
      select * from circle.delivery_sources(b) s where not exists(
        select from circle.outbox j where j.binding=b.id and j.proof=s.proof and j.state<>'cancelled')
      order by case s.kind when 'test' then 0 when 'invite' then 1 when 'reminder' then 2 when 'recap' then 3 else 4 end,
        s.created desc limit 60) d),'[]'::jsonb),
    'jobs',coalesce((select jsonb_agg(to_jsonb(j)) from (
      select id,kind,due,state,tries from circle.outbox where binding=b.id
        order by (state in ('waiting','sending')) desc,created_at desc limit 60) j),'[]'::jsonb)) end;
$$;

-- Revalidate immediately before acquiring a lease and again after verifying
-- the provider's channel. An ambiguous timeout never silently retries a POST.
create function circle.claim_delivery(g uuid) returns jsonb language plpgsql set search_path = '' as $$
declare
  b circle.channels;
  job circle.outbox;
  content jsonb;
begin
  -- A foreground send waits for a concurrent enqueue on the same game.
  -- Background workers may skip a busy channel and service another game.
  if g is not null then perform 1 from circle.channels where game_id=g for update; end if;
  update circle.outbox j set state='unknown',lease=null from circle.channels c where j.binding=c.id
    and (g is null or c.game_id=g) and j.state='sending' and j.due<now();
  select c.* into b from circle.channels c where (g is null or c.game_id=g)
    and c.blocked_until<=now() and not exists(select from circle.outbox j where j.binding=c.id and j.state='sending')
    and exists(select from circle.outbox j where j.binding=c.id and j.state='waiting' and j.due<=now())
    order by c.blocked_until limit 1 for update skip locked;
  if not found then return null; end if;
  select * into job from circle.outbox where binding=b.id and state='waiting' and due<=now() order by due limit 1 for update;
  if not found then return null; end if;
  select s.payload into content from circle.delivery_sources(b) s where s.proof=job.proof;
  if not found or job.deadline<=now() then
    update circle.outbox set state='cancelled' where id=job.id;
    return null;
  end if;
  update circle.outbox set state='sending',lease=gen_random_uuid(),due=now()+interval '2 minutes',tries=tries+1
    where id=job.id returning * into job;
  return jsonb_build_object('id',job.id,'lease',job.lease,'game',b.game_id,
    'credential',b.credential,'channel',b.channel,'kind',job.kind,'payload',content,'lang',job.lang);
end $$;

create function public.discord_delivery(p_action text,p_actor uuid default null,p_game uuid default null,p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b circle.channels;
  job circle.outbox;
  candidate record;
  delay int;
  response text;
begin
  if p_action='claim' then
    if p_game is not null and not exists(select from public.games where id=p_game and owner_id=p_actor)
      then raise exception 'missing_game'; end if;
    return circle.claim_delivery(p_game);
  end if;
  if p_action in ('check','complete') then
    select c.* into b from circle.channels c join circle.outbox j on j.binding=c.id where j.id=(p_data->>'id')::uuid for update of c;
    select * into job from circle.outbox where binding=b.id and id=(p_data->>'id')::uuid
      and state='sending' and lease=(p_data->>'lease')::uuid for update;
    if not found then return 'false'::jsonb; end if;
    if p_action='check' then
      if job.deadline<=now() or job.due<=now() or not exists(select from circle.delivery_sources(b) s where s.proof=job.proof) then
        update circle.outbox set state='cancelled',lease=null where id=job.id;
        return 'false'::jsonb;
      end if;
      return 'true'::jsonb;
    end if;
    response:=p_data->>'state';
    delay:=greatest(2^job.tries,coalesce((p_data->>'delay')::int,0));
    if response='waiting' then
      update circle.channels set blocked_until=now()+make_interval(secs=>delay)
        where channel=b.channel and blocked_until<now()+make_interval(secs=>delay) and id=b.id;
      if job.tries>=4 or now()+make_interval(secs=>delay)>=job.deadline then response:='failed'; end if;
    elsif response='delivered' and job.kind='test' then
      update circle.channels set verified=true where id=b.id;
    elsif response='revoked' then
      update circle.channels set permissions='{}',verified=false where id=b.id;
      update circle.outbox set state='cancelled' where binding=b.id and state='waiting';
      response:='failed';
    elsif response not in ('delivered','failed','unknown') then raise exception 'invalid_response'; end if;
    update circle.outbox set state=response,lease=null,due=case when response='waiting'
      then now()+make_interval(secs=>delay) else now() end where id=job.id;
    return 'true'::jsonb;
  end if;
  perform 1 from public.games where id=p_game and owner_id=p_actor for update;
  if not found then raise exception 'missing_game'; end if;
  select * into b from circle.channels where game_id=p_game and owner_id=p_actor for update;
  if p_action='status' then return circle.delivery_status(b); end if;
  if p_action='bind' then
    if b.id is not null then raise exception 'already_connected'; end if;
    insert into circle.channels(game_id,owner_id,channel,credential) values(p_game,p_actor,p_data->>'channel',p_data->>'credential')
      returning * into b;
  else
    if b.id is null or b.id is distinct from (p_data->>'binding')::uuid then raise exception 'channel_changed'; end if;
    case
      when p_action='disconnect' then
        delete from circle.channels where id=b.id;
        return jsonb_build_object('connected',false);
      when p_action='permissions' and b.verified then
        update circle.channels set permissions=array(select distinct jsonb_array_elements_text(p_data->'permissions'))
          where id=b.id returning * into b;
        update circle.outbox set state='cancelled',lease=null where binding=b.id and state in ('waiting','sending')
          and not (kind=any(b.permissions));
      when p_action='cancel' then
        update circle.outbox set state='cancelled',lease=null where binding=b.id and id=(p_data->>'id')::uuid and state='waiting';
      when p_action='enqueue' then
        select * into candidate from circle.delivery_sources(b) where proof=p_data->>'proof';
        if not found then raise exception 'preview_changed'; end if;
        insert into circle.outbox(binding,kind,source,proof,lang,due,deadline)
          values(b.id,candidate.kind,candidate.source,candidate.proof,p_data->>'lang',candidate.due,candidate.due+interval '1 hour')
          on conflict(binding,kind,source,proof) do update set state='waiting',tries=0,due=excluded.due,
            deadline=excluded.deadline,lang=excluded.lang where circle.outbox.state='cancelled';
      else raise exception 'invalid_action';
    end case;
  end if;
  return circle.delivery_status(b);
end $$;
revoke all on function public.discord_delivery(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.discord_delivery(text,uuid,uuid,jsonb) to service_role;
revoke all on all functions in schema circle from public,anon,authenticated;

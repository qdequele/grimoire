-- A join code is a lobby address only. All access to private material requires a
-- separate approved device. Legacy companion links never confer that permission.
create schema circle;
revoke all on schema circle from public, anon, authenticated;

create table circle.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  game_id uuid not null,
  inbox uuid not null default gen_random_uuid(),
  code uuid not null unique default gen_random_uuid(),
  phase text not null default 'lobby' check (phase in ('lobby','live','paused','ended','finished')),
  agreement text not null default '' check (char_length(agreement) <= 1200),
  revision integer not null default 1,
  requests_enabled boolean not null default true,
  budget integer not null default 180 check (budget between 0 and 1440),
  elapsed integer not null default 0,
  running_since timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  checkpoint jsonb,
  foreign key (game_id,owner_id) references public.games(id,owner_id) on delete cascade
);
create unique index active_evening on circle.sessions(game_id) where ended_at is null;
create index evenings_by_game on circle.sessions(game_id,created_at desc);

create table circle.seats (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references circle.sessions on delete cascade,
  character_id uuid not null references public.characters on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) between 1 and 42),
  inbox uuid not null default gen_random_uuid(),
  initial jsonb,
  device_hash bytea,
  status text not null check (status in ('waiting','active','paper','revoked')),
  ready boolean not null default false,
  seen_at timestamptz not null default now(),
  unique(session_id,id),
  unique(session_id,device_hash)
);
create unique index occupied_seat on circle.seats(session_id,character_id) where status in ('active','paper');

-- A replacement gets a distinct seat ID. Prior private correspondence and
-- receipts stay with the original holder. Only approved shared cards carry over.
create table circle.cards (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references circle.sessions on delete cascade,
  recipient uuid,
  template text check (template is null or (template in ('news','letter','report','telegram') and category='evidence')),
  category text not null check (category in ('whisper','evidence','vision','role','fact','map','recap')),
  title text not null check (char_length(btrim(title)) between 1 and 150),
  body text not null check (char_length(btrim(body)) between 1 and 20000),
  sent_at timestamptz not null default clock_timestamp(),
  removed boolean not null default false,
  foreign key(session_id,recipient) references circle.seats(session_id,id)
);
create index session_cards on circle.cards(session_id,sent_at);
create table circle.attachments (
  card_id uuid primary key references circle.cards on delete cascade,
  path text not null,
  description text not null check (char_length(btrim(description)) between 1 and 320)
);
alter table circle.attachments enable row level security;
create table circle.receipts (
  card_id uuid not null references circle.cards on delete cascade,
  seat_id uuid not null references circle.seats on delete cascade,
  primary key(card_id,seat_id)
);

create table circle.checks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references circle.sessions on delete cascade,
  seat_id uuid not null,
  batch uuid not null,
  kind text not null check (kind in ('single','group','opposed','san','luck')),
  audience text not null check (audience in ('keeper','seat','table')),
  label text not null check (char_length(btrim(label)) between 1 and 100),
  difficulty integer not null check (difficulty in (1,2,5)),
  net integer not null check (net between -2 and 2),
  goal integer not null check (goal between 1 and 200),
  consequence text not null check (consequence in ('san','pv','chance','pm')),
  cost integer not null check (cost between 0 and 99),
  status text not null default 'pending' check (status in ('pending','resolved','declined','cancelled','expired')),
  answer jsonb,
  previous uuid references circle.checks on delete cascade,
  correction text,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default now()+interval '20 minutes',
  foreign key(session_id,seat_id) references circle.seats(session_id,id)
);
create index session_checks on circle.checks(session_id,created_at);
create unique index one_revision on circle.checks(previous) where previous is not null;
create table circle.operations (
  session_id uuid not null references circle.sessions on delete cascade,
  actor uuid not null,
  op uuid not null,
  primary key(session_id,actor,op)
);

alter table circle.sessions enable row level security;
alter table circle.seats enable row level security;
alter table circle.cards enable row level security;
alter table circle.receipts enable row level security;
alter table circle.checks enable row level security;
alter table circle.operations enable row level security;

-- Each applicant and the Keeper get separate, random invalidation topics.
-- Only a hint is broadcast. A receiver must present its grant on every read.
create function circle.notify_inbox() returns trigger language plpgsql set search_path = '' as $$
declare
  recipient_id uuid;
  notify_all boolean:=false;
  topic uuid;
begin
  select s.inbox into topic from circle.sessions s where s.id=new.session_id;
  perform public.companion_broadcast(topic,'sync','{}'::jsonb);
  case tg_table_name
    when 'cards' then recipient_id:=new.recipient;
    when 'checks' then
      if new.audience='keeper' then return new; end if;
      recipient_id:=new.seat_id;
      notify_all:=new.audience='table';
    when 'seats' then
      perform public.companion_broadcast(new.inbox,'sync','{}'::jsonb);
      return new;
    else return new;
  end case;
  if recipient_id is not null then
    for topic in select a.inbox from circle.seats a where a.session_id=new.session_id and a.status='active'
      and (notify_all or a.id=recipient_id) and a.character_id in (select public.companion_party(s.game_id)
        from circle.sessions s where s.id=new.session_id)
    loop perform public.companion_broadcast(topic,'sync','{}'::jsonb); end loop;
  end if;
  return new;
end $$;
create trigger notify_seat after insert or update of status,ready on circle.seats for each row execute function circle.notify_inbox();
create trigger notify_card after insert or update of removed on circle.cards for each row execute function circle.notify_inbox();
create trigger notify_request after insert or update of status on circle.checks for each row execute function circle.notify_inbox();

-- A row lock on the session is held during all mutations. Replaying a request
-- reads a newly authorized snapshot. No cached response can outlive a revocation.
create function circle.once(sid uuid, actor_id uuid, payload jsonb) returns boolean
language plpgsql set search_path = '' as $$
begin
  if payload->>'op' is null or octet_length(payload::text)>100000 then raise exception 'invalid_action'; end if;
  insert into circle.operations values(sid,actor_id,(payload->>'op')::uuid) on conflict do nothing;
  return found;
end $$;

create function circle.seconds(s circle.sessions) returns integer
language sql stable set search_path = '' as $$
  select s.elapsed + greatest(0,floor(extract(epoch from now()-s.running_since))::int);
$$;

create function circle.stats(gid uuid,cid uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'pv',coalesce(p.pv,public.companion_sheet_int(c.data->'hp',10)),
    'san',coalesce(p.san,public.companion_sheet_int(c.data#>'{progress,san}',public.companion_sheet_int(c.data->'san',50))),
    'pm',coalesce(p.pm,public.companion_sheet_int(c.data->'mp',10)),
    'chance',coalesce(p.chance,public.companion_sheet_int(c.data->'luck',50)),
    'version',coalesce(p.updated_at::text,'sheet'))
  from public.characters c left join public.game_points p on p.game_id=gid and p.character_id=c.id
  where c.id=cid;
$$;

-- Update one live value while holding the row lock. Unrelated HP or SAN edits
-- survive. Explicit corrections must still have the same baseline.
create function circle.apply_cost(s circle.sessions, cid uuid, field text, amount int, expected text default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  stats jsonb;
  before_value int;
  after_value int;
begin
  if field is null or field not in ('pv','pm','san','chance') or amount is null then raise exception 'invalid_cost'; end if;
  select circle.stats(s.game_id,cid) into stats;
  insert into public.game_points(game_id,character_id,owner_id,pv,pm,san,chance,source)
    values(s.game_id,cid,s.owner_id,(stats->>'pv')::int,(stats->>'pm')::int,(stats->>'san')::int,(stats->>'chance')::int,'phone')
    on conflict do nothing;
  if expected='sheet' and not found then raise exception 'points_changed'; end if;
  perform 1 from public.game_points where game_id=s.game_id and character_id=cid for update;
  stats := circle.stats(s.game_id,cid);
  if expected is not null and expected<>'sheet' and expected<>stats->>'version' then raise exception 'points_changed'; end if;
  before_value := (stats->>field)::int;
  if field='chance' and before_value < amount then raise exception 'not_enough_luck'; end if;
  after_value := greatest(0,before_value-amount);
  update public.game_points set
    pv=case when field='pv' then after_value else pv end, pm=case when field='pm' then after_value else pm end,
    chance=case when field='chance' then after_value else chance end, san=case when field='san' then after_value else san end,
    source='phone',updated_at=clock_timestamp()
  where game_id=s.game_id and character_id=cid;
  if field='san' then
    update public.characters set data=jsonb_set(data,'{progress,san}',to_jsonb(after_value))
      where id=cid and owner_id=s.owner_id and jsonb_typeof(data->'progress')='object';
  end if;
  return jsonb_build_object('field',field,'from',before_value,'to',after_value);
end $$;

-- The host selects the stakes and the audience once. A request can cover
-- several seats with different skill values, including an opposed pair.
create function circle.request_check(s circle.sessions, d jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  target jsonb;
  n integer := jsonb_array_length(d->'targets');
  k text := d->>'kind';
  audience text := d->>'audience';
  batch_id uuid := gen_random_uuid();
begin
  if not s.requests_enabled then raise exception 'checks_off'; end if;
  if s.phase<>'live' or n is null or n not between 1 and 12 or (k='opposed' and n<>2)
    or (k not in ('opposed','group') and n<>1) or (k='group' and n<2)
    or (audience='keeper' and (d->>'cost')::int<>0)
    or (select count(distinct value->>'seat') from jsonb_array_elements(d->'targets'))<>n then
    raise exception 'invalid_check';
  end if;
  for target in select value from jsonb_array_elements(d->'targets') loop
    if not exists (select 1 from circle.seats where id=(target->>'seat')::uuid and session_id=s.id and status in ('active','paper')
      and character_id in (select public.companion_party(s.game_id))) then raise exception 'invalid_seat'; end if;
    insert into circle.checks(session_id,seat_id,batch,kind,audience,label,difficulty,net,goal,consequence,cost)
      values (s.id,(target->>'seat')::uuid,batch_id,k,audience,d->>'label',(d->>'difficulty')::int,
        (d->>'net')::int,(target->>'goal')::int,d->>'consequence',(d->>'cost')::int);
  end loop;
end $$;

create function circle.answer(s circle.sessions, viewer uuid, action text, d jsonb)
returns void language plpgsql set search_path = '' as $$
declare
  r circle.checks;
  cid uuid;
  rolled int;
  tens int[] := '{}';
  units int;
  val int;
  passed boolean;
  eff jsonb;
  spent integer;
  adjusted int;
  why text;
begin
  if s.phase<>'live' then raise exception 'not_live'; end if;
  if not s.requests_enabled and action in ('roll','push','luck') then raise exception 'checks_off'; end if;
  select * into r from circle.checks where id=(d->>'check')::uuid and session_id=s.id
    and (viewer is null or (seat_id=viewer and audience<>'keeper')) for update;
  if not found then raise exception 'check_unavailable'; end if;
  select character_id into cid from circle.seats where id=r.seat_id and status in ('active','paper')
    and character_id in (select public.companion_party(s.game_id));
  if cid is null then raise exception 'invalid_seat'; end if;

  if action in ('push','luck','correct') then
    if r.status<>'resolved' or exists (select from circle.checks where previous=r.id) then raise exception 'check_closed'; end if;
    if action='correct' then
      why := nullif(btrim(d->>'reason'),'');
      if viewer is not null or why is null or length(why)>240 then raise exception 'invalid_correction'; end if;
      -- A correction is an auditable replacement, never a second application
      -- of the first loss. Stop if another point edit would be overwritten.
      if r.answer->'effect'->>'field' is not null then
        eff:=r.answer->'effect';
        if (circle.stats(s.game_id,cid)->>(eff->>'field'))::int is distinct from (eff->>'to')::int
          or d->>'version' is null then raise exception 'points_changed'; end if;
        perform circle.apply_cost(s,cid,eff->>'field',(eff->>'to')::int-(eff->>'from')::int,d->>'version');
        eff:=null;
      end if;
      rolled:=(d->>'result')::int;
    else
      if r.kind<>'single' or r.previous is not null or r.cost<>0 or (r.answer->>'passed')::boolean
        or r.audience='keeper' or now()>r.expires_at then raise exception 'ineligible'; end if;
      if action='push' then
        if nullif(btrim(d->>'approach'),'') is null then raise exception 'new_approach_required'; end if;
        insert into circle.checks(session_id,seat_id,batch,kind,audience,label,difficulty,net,goal,consequence,cost,previous)
          values(s.id,r.seat_id,gen_random_uuid(),r.kind,r.audience,left(d->>'approach',100),r.difficulty,r.net,r.goal,r.consequence,0,r.id);
        return;
      end if;
      adjusted:=r.goal/r.difficulty;
      spent:=(r.answer->>'result')::int-adjusted;
      if spent<1 or adjusted<1 or (d->>'spend')::int is distinct from spent or d->>'version' is null then raise exception 'invalid_cost'; end if;
      eff:=circle.apply_cost(s,cid,'chance',spent,d->>'version');
      rolled:=adjusted;
    end if;
    insert into circle.checks(session_id,seat_id,batch,kind,audience,label,difficulty,net,goal,consequence,cost,previous,correction)
      values(s.id,r.seat_id,r.batch,r.kind,r.audience,r.label,r.difficulty,r.net,r.goal,r.consequence,r.cost,r.id,why)
      returning * into r;
  elsif r.status<>'pending' or r.expires_at<=now() then raise exception 'check_closed';
  elsif action in ('decline','cancel') then
    if action='cancel' and viewer is not null then raise exception 'invalid_action'; end if;
    update circle.checks set status=case when action='decline' and id=r.id then 'declined' else 'cancelled' end
      where session_id=s.id and status='pending' and (id=r.id or (r.kind='opposed' and batch=r.batch));
    return;
  elsif action='roll' then
    if d->>'result' is not null then
      rolled:=(d->>'result')::int;
    else
      units:=public.companion_d10();
      for i in 1..1+abs(r.net) loop
        tens:=array_append(tens,public.companion_d10());
        val:=case when tens[i]=0 and units=0 then 100 else tens[i]*10+units end;
        rolled:=case when r.net<0 then greatest(rolled,val) else least(rolled,val) end;
      end loop;
    end if;
  else raise exception 'invalid_action';
  end if;
  if rolled is null or rolled not between 1 and 100 then raise exception 'invalid_result'; end if;
  passed:=rolled<=r.goal/r.difficulty;
  if not passed and r.cost>0 then
    eff:=circle.apply_cost(s,cid,r.consequence,r.cost);
  end if;
  update circle.checks set status='resolved', answer=jsonb_build_object(
    'result',rolled,'passed',passed,'tens',tens,'units',units,'effect',eff,
    'method',case when action='correct' then 'correction' when action='luck' then 'luck'
      when units is null then 'manual' else 'dice' end,
    'level',case when rolled<=r.goal/5 then 'extreme' when rolled<=r.goal/2 then 'hard'
      when rolled<=r.goal then 'regular' else 'failure' end)
  where id=r.id;
end $$;

-- Separate projection hook for later, explicitly shared board state.
create function circle.extras(s circle.sessions,viewer uuid,keeper boolean) returns jsonb
language sql stable set search_path = '' as $$ select '{}'::jsonb $$;

create function circle.story_title(game uuid) returns text language sql stable set search_path = '' as $$
  select st.title from public.games g join public.stories st on st.id=g.story_id where g.id=game;
$$;

-- Send only playable skill values. The rest of progression can contain Keeper history.
create function circle.scores(values_in jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(
    case when jsonb_typeof(values_in)='object' then values_in else '{}'::jsonb end
  ) where length(key) between 1 and 90 and key !~ '[<>&"[:cntrl:]]'
    and key not in ('constructor','prototype','__proto__')
    and jsonb_typeof(value)='number' and value::text ~ '^([0-9]{1,2}|1[0-9]{2}|200)$';
$$;

create function circle.improvements(sheet jsonb) returns jsonb language sql immutable set search_path = '' as $$
  select circle.scores(sheet#>'{progress,skills}');
$$;

create function circle.snapshot(s circle.sessions,viewer uuid,keeper boolean)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  result jsonb;
  me circle.seats;
  allowed boolean;
begin
  -- A closed phone is a receipt only. Never resolve a later evening's
  -- characters, inventory, documents or current points through a former link.
  if not keeper and s.ended_at is not null then
    return jsonb_build_object('id',s.id,'phase',s.phase,'elapsed',s.elapsed,'serverNow',now(),
      'party','[]'::jsonb,'title',s.checkpoint->>'title','receipt',viewer,'cursor','closed');
  end if;
  select * into me from circle.seats where id=viewer and session_id=s.id
    and character_id in (select public.companion_party(s.game_id));
  allowed:=keeper or coalesce(me.status='active',false);
  -- An applicant can only see the public table agreement and the names of the
  -- characters they can request. No invite, grant, email, photo or secret.
  result:=jsonb_build_object(
    'id',s.id,'phase',s.phase,'agreement',s.agreement,
    'title',circle.story_title(s.game_id),
    'party',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,
        'occupied',exists(select 1 from circle.seats a where a.session_id=s.id and a.character_id=c.id and a.status in ('active','paper'))) order by c.name)
      from public.characters c where c.id in (select public.companion_party(s.game_id))),'[]'::jsonb)
  );
  if keeper then
    result:=result || jsonb_build_object('code',s.code,'budget',s.budget,'inbox',s.inbox,'revision',s.revision,'game',s.game_id,
      'checkpoint',s.checkpoint,'completed',(select state->'done' from public.games where id=s.game_id),
      'seats',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'character',a.character_id,
        'name',c.name,'nickname',a.nickname,'ready',a.ready,'status',a.status,
        'online',a.seen_at>now()-interval '25 seconds','initial',a.initial,'stats',circle.stats(s.game_id,c.id),
        'skills',circle.scores(c.data->'skills'),'improved',circle.improvements(c.data)) order by c.name,a.nickname)
        from circle.seats a join public.characters c on c.id=a.character_id
        where a.session_id=s.id and a.status<>'revoked' and c.id in (select public.companion_party(s.game_id))),'[]'::jsonb));
  elsif me.id is not null then
    result:=result || jsonb_build_object('inbox',me.inbox,'me',jsonb_build_object('id',me.id,'status',me.status,
      'nickname',me.nickname,'ready',me.ready,'character',me.character_id));
    if allowed then
      result:=result || jsonb_build_object('sheet',(select jsonb_build_object(
        'name',c.name,'occupation',case when jsonb_typeof(c.data->'occupation')='string' then c.data->>'occupation' end,
        'skills',circle.scores(c.data->'skills'),'improved',circle.improvements(c.data),'characteristics',circle.scores(c.data->'characteristics'),
        'stats',circle.stats(s.game_id,c.id)) from public.characters c where c.id=me.character_id));
    end if;
  end if;

  if allowed then
    result:=result || jsonb_build_object(
      'requestsEnabled',s.requests_enabled,
      'cards',coalesce((select jsonb_agg(jsonb_build_object(
        'id',c.id,'title',c.title,'body',c.body,'kind',c.category,'template',c.template,'recipient',c.recipient,'sent',c.sent_at,
        'read',coalesce((select jsonb_agg(r.seat_id) from circle.receipts r where r.card_id=c.id and (keeper or r.seat_id=viewer)),'[]'::jsonb)
        ) order by c.sent_at desc)
        from circle.cards c where c.session_id=s.id and not c.removed and (keeper or c.recipient is null or c.recipient=viewer)),'[]'::jsonb),
      'checks',coalesce((select jsonb_agg(jsonb_build_object(
        'id',r.id,'seat',r.seat_id,'name',c.name,'batch',r.batch,'kind',r.kind,'label',r.label,
        'difficulty',r.difficulty,'net',r.net,'goal',r.goal,'audience',r.audience,'consequence',r.consequence,
        'expires',r.expires_at,'cost',r.cost,'answer',r.answer,'previous',r.previous,'correction',r.correction,
        'status',case when r.status='pending' and now()>=r.expires_at then 'expired' else r.status end
        ) order by r.created_at desc)
        from circle.checks r join circle.seats a on a.id=r.seat_id join public.characters c on c.id=a.character_id
        where r.session_id=s.id and (keeper or r.audience='table' or (r.audience='seat' and viewer=r.seat_id))),'[]'::jsonb)
    ) || circle.extras(s,viewer,keeper);
  end if;
  if keeper and s.ended_at is null then
    -- A quiet heartbeat or a read receipt must not invalidate confirmation.
    -- A roll, a change to the roster, a cost or a new clue must invalidate it.
    result:=result||jsonb_build_object('closeKey',encode(extensions.digest(jsonb_build_array(
      s.revision,result->'completed',(select state->'scene' from public.games where id=s.game_id),
      (select jsonb_agg(x-'online' order by x->>'id') from jsonb_array_elements(result->'seats') x where x->>'status'<>'waiting'),
      (select jsonb_agg(x-'read' order by x->>'id') from jsonb_array_elements(result->'cards') x),
      result->'checks',result->'discoveries',result#>'{stage,board}',result#>'{stage,scene}'
    )::text,'sha256'),'hex'));
  end if;
  -- The cursor only reflects the fields the current audience is allowed to see.
  return result || jsonb_build_object('elapsed',circle.seconds(s),'serverNow',now(),
    'cursor',encode(extensions.digest(result::text,'sha256'),'hex'));
end $$;

create function circle.pause(s circle.sessions) returns void language plpgsql set search_path = '' as $$
begin
  if s.phase='live' then
    update circle.sessions set phase='paused',elapsed=circle.seconds(s),running_since=null,revision=revision+1 where id=s.id;
  end if;
end $$;

create function circle.close_session(s circle.sessions,finish boolean,d jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  summary jsonb;
begin
  perform 1 from public.games where id=s.game_id for update;
  if d->>'closeKey' is distinct from circle.snapshot(s,null,true)->>'closeKey' then raise exception 'checkpoint_changed'; end if;
  select jsonb_build_object(
    'title',circle.story_title(s.game_id),
    'scene',coalesce(nullif(d->>'scene',''),g.state->>'scene'),'elapsed',circle.seconds(s),
    'memo',left(d->>'memo',4000),'preparation',(select id from public.keeper_preparations where game_id=s.game_id),
    'seats',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'character',a.character_id,'status',a.status,'name',c.name,
      'sheet',c.data-'creation','updated',c.updated_at,'initial',a.initial,'stats',circle.stats(s.game_id,a.character_id)))
      from circle.seats a join public.characters c on c.id=a.character_id
      where a.session_id=s.id and a.status in ('active','paper')),'[]'::jsonb),
    'pending',coalesce((select jsonb_agg(id) from circle.checks where session_id=s.id and status='pending' and expires_at>now()),'[]'::jsonb),
    'evidence',coalesce((select jsonb_agg(id) from circle.cards where session_id=s.id and not removed),'[]'::jsonb)
  ) into summary from public.games g where g.id=s.game_id;
  update circle.checks set status=case when expires_at<=now() then 'expired' else 'cancelled' end
    where session_id=s.id and status='pending';
  update circle.sessions set phase=case when finish then 'finished' else 'ended' end,
    elapsed=circle.seconds(s),running_since=null,revision=revision+1,ended_at=now(),checkpoint=summary where id=s.id;
  if finish then update public.games set finished_at=now() where id=s.game_id and owner_id=s.owner_id; end if;
end $$;

-- Central owner-only dispatcher. Never trust a client-supplied game owner, a
-- seat from another session or a caller-provided journal author.
create function public.keeper_session(p_game uuid,p_action text default 'view',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  old_s circle.sessions;
  g public.games;
  a circle.seats;
  cid uuid;
  who uuid;
  prior_card circle.cards;
  new_card uuid;
begin
  select * into g from public.games where owner_id=auth.uid() and id=p_game;
  if not found then raise exception 'missing_game'; end if;
  if p_action='open' then
    select * into g from public.games where id=p_game and owner_id=auth.uid() for update;
    select * into old_s from circle.sessions where game_id=p_game order by created_at desc limit 1;
    if old_s.id is not null and (old_s.ended_at is null or exists(select from circle.operations
        where session_id=old_s.id and actor=g.owner_id and op=(p_data->>'op')::uuid)) then
      return circle.snapshot(old_s,null,true);
    end if;
    if g.finished_at is not null or (old_s.id is not null and old_s.id is distinct from (p_data->>'resume')::uuid)
      then raise exception 'session_changed'; end if;
    insert into circle.sessions(game_id,owner_id,budget,agreement)
      values(g.id,g.owner_id,coalesce((p_data->>'budget')::int,old_s.budget,180),coalesce(p_data->>'agreement',old_s.agreement,''))
      returning * into s;
    perform circle.once(s.id,g.owner_id,p_data);
    if old_s.id is not null then
      -- Paper assignments persist, people confirm their devices again.
      insert into circle.seats(session_id,character_id,nickname,status,ready,initial)
        select s.id,character_id,nickname,'paper',true,circle.stats(g.id,character_id) from circle.seats
          where session_id=old_s.id and status='paper' and character_id in (select public.companion_party(g.id));
      for prior_card in select * from circle.cards where session_id=old_s.id and not removed and recipient is null order by sent_at loop
        insert into circle.cards(session_id,title,body,category,template)
          values(s.id,prior_card.title,prior_card.body,prior_card.category,prior_card.template) returning id into new_card;
        insert into circle.attachments(card_id,path,description)
          select new_card,path,description from circle.attachments where card_id=prior_card.id;
      end loop;
      update circle.sessions set checkpoint=jsonb_build_object('last',old_s.checkpoint->'memo','scene',old_s.checkpoint->'scene',
        'returning',(select coalesce(jsonb_agg(x->'character'),'[]'::jsonb) from jsonb_array_elements(old_s.checkpoint->'seats') x
          where x->>'status'='active'))
        where id=s.id returning * into s;
    end if;
  else
    select * into s from circle.sessions where game_id=p_game order by created_at desc limit 1;
    if p_action='view' then
      if s.id is null then return 'null'::jsonb; end if;
      return circle.snapshot(s,null,true);
    end if;
    if s.id is null or s.id is distinct from (p_data->>'session')::uuid then raise exception 'session_changed'; end if;
    select * into s from circle.sessions where id=s.id for update;
    if not circle.once(s.id,g.owner_id,p_data) then return circle.snapshot(s,null,true); end if;
    if s.ended_at is not null then raise exception 'session_closed'; end if;
    if p_action in ('start','pause','resume','end','finish','settings','rotate','beat','requests') and
       (p_data->>'revision')::int is distinct from s.revision then raise exception 'session_changed'; end if;
    case
      when p_action='beat' then
        if s.phase not in ('live','paused') or coalesce((p_data->>'minutes')::int,-1) not between 0 and 600
          or length(p_data->>'label')>120 then raise exception 'invalid_beat'; end if;
        update circle.sessions set checkpoint=(coalesce(checkpoint,'{}'::jsonb)-'beat')||
          case when (p_data->>'minutes')::int=0 then '{}'::jsonb else
            jsonb_build_object('beat',jsonb_build_object('at',circle.seconds(s)+(p_data->>'minutes')::int*60,
              'label',btrim(coalesce(p_data->>'label','')))) end,revision=revision+1 where id=s.id;
      when p_action='requests' then
        if jsonb_typeof(p_data->'enabled') is distinct from 'boolean' then raise exception 'invalid_settings'; end if;
        update circle.sessions set requests_enabled=(p_data->>'enabled')::boolean,revision=revision+1 where id=s.id;
        if not (p_data->>'enabled')::boolean then
          update circle.checks set status=case when expires_at<=now() then 'expired' else 'cancelled' end
            where session_id=s.id and status='pending';
        end if;
      when p_action='settings' then
        update circle.sessions set budget=(p_data->>'budget')::int,agreement=p_data->>'agreement',revision=revision+1 where id=s.id;
      when p_action='rotate' then
        update circle.sessions set code=gen_random_uuid(),revision=revision+1 where id=s.id;
        update circle.seats set status='revoked' where session_id=s.id and status='waiting';
      when p_action='paper' then
        cid:=(p_data->>'character')::uuid;
        if not exists(select from public.companion_party(p_game) as c where c=cid) then raise exception 'invalid_seat'; end if;
        insert into circle.seats(session_id,character_id,nickname,status,ready,initial)
          values(s.id,cid,'—','paper',true,circle.stats(g.id,cid));
        update circle.seats set status='revoked' where session_id=s.id and character_id=cid and status='waiting';
      when p_action in ('approve','revoke') then
        select * into a from circle.seats where id=(p_data->>'seat')::uuid and session_id=s.id and status<>'revoked';
        if not found or (p_action='approve' and (a.status<>'waiting' or a.character_id not in (select public.companion_party(p_game)))) then
          raise exception 'invalid_seat';
        end if;
        if p_action='approve' then
          update circle.seats set status='active',initial=circle.stats(g.id,a.character_id) where id=a.id;
          update circle.seats set status='revoked' where session_id=s.id and character_id=a.character_id and status='waiting';
        else
          update circle.seats set status='revoked' where id=a.id;
          update circle.checks set status='cancelled' where session_id=s.id and status='pending'
            and (seat_id=a.id or batch in (select batch from circle.checks where seat_id=a.id and kind='opposed' and status='pending'));
        end if;
      when p_action='pause' and s.phase='live' then perform circle.pause(s);
      when (p_action='start' and s.phase='lobby') or (p_action='resume' and s.phase='paused') then
        update circle.sessions set phase='live',running_since=now(),revision=revision+1 where id=s.id;
      when p_action in ('end','finish') and s.phase in ('live','paused') then
        perform circle.close_session(s,p_action='finish',p_data);
      when p_action='send' then
        who:=(p_data->>'recipient')::uuid;
        if (who is null and (p_data->>'confirmGroup')::boolean is distinct from true)
          or (who is not null and not exists(select from circle.seats where id=who and session_id=s.id and status='active')) then
          raise exception 'invalid_audience';
        end if;
        insert into circle.cards(session_id,recipient,category,title,body,template)
          values(s.id,who,p_data->>'kind',p_data->>'title',p_data->>'body',p_data->>'template');
      when p_action='withdraw' then
        update circle.cards set removed=true where session_id=s.id and id=(p_data->>'card')::uuid;
      when p_action='request' then perform circle.request_check(s,p_data);
      when p_action in ('cancel','roll','correct','push','luck') then perform circle.answer(s,null,p_action,p_data);
      else raise exception 'invalid_action';
    end case;
  end if;
  select * into s from circle.sessions where id=s.id;
  return circle.snapshot(s,null,true);
end $$;

create function public.seat_session(p_code uuid,p_device uuid,p_action text default 'view',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  a circle.seats;
  cid uuid;
  key_hash bytea;
begin
  if p_device is null or p_device=p_code then raise exception 'missing_device'; end if;
  select * into s from circle.sessions where code=p_code;
  if not found then raise exception 'invalid_invite'; end if;
  if p_action<>'view' then
    select * into s from circle.sessions where code=p_code for update;
    if not found then raise exception 'invalid_invite'; end if;
  end if;
  key_hash:=extensions.digest(s.id::text || ':' || p_device::text,'sha256');
  select * into a from circle.seats where session_id=s.id and device_hash=key_hash;
  if a.status='revoked' or (a.id is not null and a.character_id not in (select public.companion_party(s.game_id))) then
    raise exception 'seat_revoked';
  end if;
  if p_action='claim' then
    if a.id is not null then return circle.snapshot(s,a.id,false); end if;
    cid:=(p_data->>'character')::uuid;
    if s.ended_at is not null or cid is null or cid not in (select public.companion_party(s.game_id))
      or exists(select from circle.seats where session_id=s.id and character_id=cid and status in ('active','paper'))
      or (select count(*) from circle.seats where session_id=s.id and status='waiting')>=36
      then raise exception 'seat_unavailable'; end if;
    insert into circle.seats(session_id,character_id,nickname,device_hash,status)
      values(s.id,cid,p_data->>'nickname',key_hash,'waiting') returning * into a;
  elsif p_action='view' then
    if s.ended_at is null and a.status='active' and a.seen_at<now()-interval '8 seconds' then update circle.seats set seen_at=now() where id=a.id; end if;
  else
    if a.status is distinct from 'active' or s.ended_at is not null then raise exception 'seat_unavailable'; end if;
    -- An anonymous pause has one session-wide deduplication namespace. Keep
    -- the operation id alone so a delayed retry cannot pause a resumed game.
    if not circle.once(s.id,case when p_action='pause' then s.id else a.id end,p_data) then
      return circle.snapshot(s,a.id,false);
    end if;
    case
      when p_action='ready' then update circle.seats set ready=(p_data->>'ready')::boolean where id=a.id;
      when p_action='pause' then perform circle.pause(s);
      when p_action='read' then
        insert into circle.receipts select id,a.id from circle.cards where session_id=s.id and id=(p_data->>'card')::uuid
          and not removed and (recipient is null or recipient=a.id) on conflict do nothing;
      when p_action in ('roll','decline','push','luck') then perform circle.answer(s,a.id,p_action,p_data);
      else raise exception 'invalid_action';
    end case;
  end if;
  select * into s from circle.sessions where id=s.id;
  return circle.snapshot(s,a.id,false);
end $$;

revoke all on function public.keeper_session(uuid,text,jsonb) from public,anon;
grant execute on function public.keeper_session(uuid,text,jsonb) to authenticated;
revoke all on function public.seat_session(uuid,uuid,text,jsonb) from public;
grant execute on function public.seat_session(uuid,uuid,text,jsonb) to anon,authenticated;
revoke all on all functions in schema circle from public,anon,authenticated;

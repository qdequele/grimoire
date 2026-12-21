-- One mark at the first qualifying action. No names, dice or messages in
-- this ledger. A classic companion roll has no evening/seat and cannot
-- authorize a review. Listing identity comes from the pinned text at play.
create table circle.participation (
  game_id uuid not null references public.games on delete cascade,
  session_id uuid references circle.sessions on delete cascade,
  seat_id uuid,
  listing_id uuid references circle.listings on delete set null,
  first_play timestamptz not null default clock_timestamp(),
  foreign key(session_id,seat_id) references circle.seats(session_id,id) on delete cascade,
  check ((session_id is null) = (seat_id is null)),
  unique nulls not distinct (game_id,session_id,seat_id)
);
alter table circle.participation enable row level security;
revoke all on circle.participation from public,anon,authenticated;
create index played_listing on circle.participation(listing_id,game_id) where listing_id is not null;
create index attended_seats on circle.participation(session_id,seat_id);

create function circle.pinned_listing(game uuid) returns uuid language sql stable set search_path = '' as $$
  select l.id from circle.game_editions e join circle.distributions d on d.story_id=e.story_id
    join circle.listings l on l.id=d.listing_id and l.body=e.content where e.game_id=game
$$;

-- Older snapshots have no readiness timeline. Credit actual resolved rolls,
-- never infer who was present from the final list of checked-in devices.
insert into circle.participation(game_id,session_id,seat_id,listing_id,first_play)
  select s.game_id,s.id,c.seat_id,
    case when s.ended_at is null then circle.pinned_listing(s.game_id) else (s.checkpoint->>'played')::uuid end,
    min(c.created_at)
  from circle.checks c join circle.sessions s on s.id=c.session_id where c.status='resolved'
  group by s.id,c.seat_id;
insert into circle.participation(game_id,first_play)
  select game_id,min(created_at) from public.game_rolls group by game_id;

create function circle.record_play(sid uuid, participant uuid, shared boolean) returns void
language sql set search_path = '' as $$
  insert into circle.participation(game_id,session_id,seat_id,listing_id)
    select s.game_id,s.id,a.id,circle.pinned_listing(s.game_id)
    from circle.sessions s join circle.seats a on a.session_id=s.id
    where s.id=sid and s.phase in ('live','paused') and a.status in ('active','paper')
      and (a.id=participant or (shared and a.ready))
    on conflict do nothing
$$;

-- The classic Keeper can insert under game_rolls RLS. Only this trigger
-- needs write access to the private ledger on their behalf.
create function circle.record_classic_play() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into circle.participation(game_id,listing_id) values(new.game_id,circle.pinned_listing(new.game_id))
    on conflict do nothing;
  return new;
end $$;

create function circle.play_action() returns trigger language plpgsql set search_path = '' as $$
begin
  case tg_table_name
    when 'checks' then perform circle.record_play(new.session_id,new.seat_id,new.audience='table');
    when 'board' then perform circle.record_play(new.session_id,new.author,true);
    else perform circle.record_play(new.session_id,null,true);
  end case;
  return new;
end $$;
create trigger participated after insert on public.game_rolls for each row execute function circle.record_classic_play();
create trigger participated after update of status on circle.checks for each row
  when (new.status='resolved' and old.status='pending' and new.previous is null) execute function circle.play_action();
create trigger participated after insert on circle.cards for each row
  when (new.recipient is null and new.carried_from is null and new.category in ('fact','evidence','map'))
  execute function circle.play_action();
create trigger participated after insert on circle.board for each row execute function circle.play_action();
create trigger participated after update of scene on circle.stages for each row
  when (new.scene<>'' and old.scene<>new.scene) execute function circle.play_action();

-- Do not credit a revised edition for a previous evening. Closing a blank
-- evening, even with everyone ready, grants no review rights.
create or replace function circle.played_edition() returns trigger language plpgsql set search_path = '' as $$
declare listing uuid;
begin
  select p.listing_id into listing from circle.participation p
    where p.session_id=new.id and p.listing_id is not null limit 1;
  if found then new.checkpoint:=new.checkpoint||jsonb_build_object('played',listing); end if;
  return new;
end $$;

create or replace function circle.close_session(s circle.sessions,finish boolean,d jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  summary jsonb;
  present uuid;
begin
  perform 1 from public.games where id=s.game_id for update;
  if d->>'closeKey' is distinct from circle.snapshot(s,null,true)->>'closeKey' then raise exception 'checkpoint_changed'; end if;
  if jsonb_typeof(d->'attended') is distinct from 'array' and d ? 'attended' then
    raise exception 'invalid_attendance';
  end if;
  for present in select distinct value::uuid from jsonb_array_elements_text(d->'attended') loop
    if not exists(select from circle.seats where id=present and session_id=s.id and status in ('active','paper'))
      then raise exception 'invalid_attendance'; end if;
    perform circle.record_play(s.id,present,false);
  end loop;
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

create or replace function circle.game_history(owner uuid) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',coalesce(e.content#>>'{meta,title}',st.title),
    'story',g.story_id,'updated',g.updated_at,'end',g.finished_at,'campaign',h.campaign_id,'position',h.position,
    'played',exists(select from circle.participation p where p.game_id=g.id),
    'party',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name))
      from public.characters c where c.id in (select public.companion_party(g.id)) and c.owner_id=g.owner_id),'[]'::jsonb),
    'sessions',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'date',s.created_at,'end',s.ended_at,
        'phase',s.phase,'elapsed',circle.seconds(s),
        'recap',(select jsonb_build_object('id',r.id,'body',r.body,'version',r.version) from circle.recaps r
          where r.session_id=s.id order by r.created_at desc limit 1))
        order by s.created_at desc) from circle.sessions s where s.game_id=g.id),'[]'::jsonb))
    order by g.updated_at desc),'[]'::jsonb)
  from public.games g join public.stories st on st.id=g.story_id
    left join circle.game_editions e on e.game_id=g.id left join circle.chapters h on h.game_id=g.id where g.owner_id=owner;
$$;

-- Edits must return to the queue. A moderator looking at old copy cannot
-- unknowingly approve new text. The optional browser key is scoped to one
-- game and listing and is never an authorization credential.
alter table circle.feedback add column version integer not null default 1,
  add column browser_key bytea,
  add column edit_op uuid,
  add unique(listing_id,browser_key);

create or replace function circle.catalog(actor uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('open',circle.staffed(),'admin',public.is_admin(),
    'staff',coalesce(m.moderator=actor and public.is_admin(),false),'policy',m.policy,
    'publications',coalesce((select jsonb_agg(jsonb_build_object(
        'id',l.id,'meta',l.body->'meta','credit',l.credit,'access',l.access,'tone',l.tone,'level',l.level,
        'license',l.license,'published',l.published_at,'mine',l.owner_id=actor,
        'played',exists(select from circle.participation p join public.games g on g.id=p.game_id
          where p.listing_id=l.id and g.owner_id=actor),
        'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'spoiler',r.spoiler,
          'body',case when not r.spoiler then r.body end) order by r.created_at desc)
          from circle.feedback r where r.listing_id=l.id and r.state='visible'),'[]'::jsonb))
        order by l.published_at desc) from circle.listings l where l.state='published' and circle.staffed()),'[]'::jsonb),
    'mine',coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',body#>>'{meta,title}','state',state,
      'credit',credit,'decision',decision,'edition',edition) order by submitted_at desc) from circle.listings where owner_id=actor),'[]'::jsonb),
    'eligible',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'num',e.num,'title',e.body#>>'{meta,title}') order by e.created_at desc)
      from circle.editions e join circle.manuscripts a on e.manuscript_id=a.id where a.owner_id=actor and a.origin='original'
        and not exists(select from circle.listings where edition=e.id)),'[]'::jsonb),
    'queue',case when public.is_admin() then jsonb_build_object(
      'works',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'title',l.body#>>'{meta,title}','state',l.state,
          'mine',l.owner_id=actor,'credit',l.credit,'access',l.access,'license',l.license,'attested',l.attested_at)
          order by l.submitted_at) from circle.listings l where l.state in ('submitted','approved','published','removed','changes')),'[]'::jsonb),
      'reports',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'listing',f.listing_id,'review',f.feedback,'reason',f.reason,
          'kind',f.kind,'created',f.created_at) order by f.created_at) from circle.flags f where f.resolved_at is null),'[]'::jsonb),
      'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'listing',r.listing_id,'body',r.body,'spoiler',r.spoiler,'state',r.state,'version',r.version)
        order by r.created_at) from circle.feedback r where r.state in ('submitted','visible')),'[]'::jsonb)) end)
    from circle.moderation m;
$$;

create or replace function public.community(p_action text default 'list',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid(); admin boolean:=public.is_admin(); ticket uuid;
  l circle.listings; pack jsonb; story public.stories; target_id uuid;
  result_state text; rationale text:=left(btrim(p_data->>'reason'),2000);
  review_id uuid:=(p_data->>'review')::uuid;
  can_review boolean;
begin
  if actor is null then raise exception 'sign_in'; end if;
  if p_action='list' then return circle.catalog(actor); end if;
  if p_action in ('preview','submit','publish','copy','approve','allow-review','spoiler')
    and not circle.staffed() then raise exception 'community_closed'; end if;
  if p_action='preview' then
    pack:=circle.distribution(actor,p_data);
    return jsonb_build_object('body',pack,'proof',encode(extensions.digest(pack::text||
      (p_data->>'tone')||(p_data->>'level')||(p_data->>'access'),'sha256'),'hex'));
  end if;
  if p_action='moderator-preview' and admin then
    return (select jsonb_build_object('body',body) from circle.listings where id=(p_data->>'id')::uuid);
  end if;
  if p_action='spoiler' then
    return (select jsonb_build_object('body',r.body) from circle.feedback r join circle.listings b on b.id=r.listing_id
      where r.id=review_id and b.state='published' and r.state='visible');
  end if;
  if octet_length(p_data::text)>10000 then raise exception 'too_large'; end if;
  ticket:=(p_data->>'op')::uuid;
  insert into circle.campaign_ops(owner_id,op) values(actor,ticket) on conflict do nothing;
  if not found then
    select target into target_id from circle.campaign_ops where owner_id=actor and op=ticket;
    return circle.catalog(actor)||jsonb_build_object('target',target_id);
  end if;
  if p_action='configure' and admin then
    if (p_data->>'enabled')::boolean is true then
      if coalesce(length(btrim(p_data->>'policy')),0)<20 or (p_data->>'accept')::boolean is distinct from true
        then raise exception 'moderator_required'; end if;
      update circle.moderation set enabled=true,moderator=actor,policy=p_data->>'policy' where singleton;
    else update circle.moderation set enabled=false where singleton; end if;
  elsif p_action='submit' then
    pack:=circle.distribution(actor,p_data);
    if (p_data->>'rights')::boolean is distinct from true or (p_data->>'privacy')::boolean is distinct from true
      or p_data->>'proof' is distinct from encode(extensions.digest(pack::text||
        (p_data->>'tone')||(p_data->>'level')||(p_data->>'access'),'sha256'),'hex') then raise exception 'attestation_required'; end if;
    insert into circle.listings(owner_id,edition,state,credit,license,tone,level,access,body)
      values(actor,(p_data->>'edition')::uuid,'submitted',p_data->>'credit',p_data->>'license',p_data->>'tone',p_data->>'level',p_data->>'access',pack);
  else
    select * into l from circle.listings where id=(p_data->>'id')::uuid for update;
    if not found then raise exception 'missing_listing'; end if;
    can_review:=admin and (l.owner_id<>actor or p_action in ('remove','hide-review','resolve'));
    case
      when p_action='copy' and l.state='published' then
        -- Re-opening a pristine distribution must not fill a library with copies.
        -- An edited version keeps its place beside a fresh, playable original.
        select s.id into target_id from circle.distributions d join public.stories s on s.id=d.story_id
          where d.listing_id=l.id and s.owner_id=actor and s.content=l.body limit 1;
        if target_id is null then
          insert into public.stories(owner_id,content) values(actor,l.body) returning * into story;
          insert into circle.manuscripts(owner_id,target,story_id,body,origin,base_updated_at)
            values(actor,story.id,story.id,l.body,'community',story.updated_at);
          insert into circle.distributions(story_id,listing_id) values(story.id,l.id);
          target_id:=story.id;
        end if;
        update circle.campaign_ops set target=target_id where owner_id=actor and op=ticket;
      when p_action='withdraw' and l.owner_id=actor and l.state in ('submitted','changes','approved','published') then
        update circle.listings set state='withdrawn' where id=l.id;
      when p_action='publish' and l.owner_id=actor and l.state='approved' then
        update circle.listings set state='published',published_at=now() where id=l.id;
      when can_review and ((p_action='approve' and l.state='submitted') or (p_action='changes' and l.state='submitted')
        or (p_action='remove' and l.state in ('submitted','approved','published'))
        or (p_action='reopen' and l.state in ('removed','changes'))) then
        if coalesce(length(rationale),0)<5 then raise exception 'missing_reason'; end if;
        result_state:=case p_action when 'approve' then 'approved' when 'remove' then 'removed'
          when 'reopen' then 'submitted' else 'changes' end;
        update circle.listings set state=result_state,decision=rationale where id=l.id;
      when p_action in ('report','rights','appeal') then
        if (p_action='appeal' and (l.owner_id<>actor or l.state not in ('removed','changes')))
          or (p_action<>'appeal' and l.state<>'published')
          or (review_id is not null and not exists(select from circle.feedback where id=review_id and listing_id=l.id and state='visible'))
          then raise exception 'invalid_report'; end if;
        insert into circle.flags(listing_id,reporter,feedback,kind,reason) values(l.id,actor,review_id,p_action,rationale);
      when p_action='resolve' and admin then
        if coalesce(length(rationale),0)<5 then raise exception 'missing_reason'; end if;
        update circle.flags set resolved_at=now(),decision=rationale where id=(p_data->>'report')::uuid
          and listing_id=l.id and resolved_at is null;
        if not found then raise exception 'missing_report'; end if;
      when p_action in ('allow-review','hide-review') and can_review then
        update circle.feedback set state=case when p_action='allow-review' then 'visible' else 'removed' end
          where listing_id=l.id and id=review_id and version=coalesce((p_data->>'version')::integer,1)
            and (state='submitted' or (p_action='hide-review' and state='visible'));
        if not found then raise exception 'missing_review'; end if;
      else raise exception 'unavailable_action';
    end case;
    if p_action not in ('copy','report','rights','appeal') then
      insert into circle.decisions(listing_id,moderator,action,reason) values(l.id,actor,p_action,rationale);
    end if;
  end if;
  return circle.catalog(actor)||jsonb_build_object('target',target_id);
end $$;

create or replace function public.played_review(p_code uuid,p_device uuid,p_action text default 'get',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  viewer uuid;
  l circle.listings;
  fingerprint bytea;
  seat_key bytea;
  browser bytea;
  scope text;
  own_feedback circle.feedback;
  can_send boolean;
begin
  select * into s from circle.sessions where code=p_code and ended_at is not null;
  if not found or p_device is null then return null; end if;
  viewer:=circle.authorize(s,null,p_code,p_device);
  if viewer is null or not exists(select from jsonb_array_elements(s.checkpoint->'seats') a
      where a->>'id'=viewer::text and a->>'status'='active') then return null; end if;
  select * into l from circle.listings where id=(s.checkpoint->>'played')::uuid;
  if not found then return null; end if;
  fingerprint:=extensions.digest(l.id::text||':'||p_device::text,'sha256');
  select extensions.digest(l.id::text||':'||character_id::text,'sha256') into seat_key from circle.seats where id=viewer;
  scope:=encode(extensions.digest(l.id::text||':'||s.game_id::text,'sha256'),'hex');
  browser:=extensions.digest(scope||':'||((p_data->>'browser')::uuid)::text,'sha256');
  can_send:=circle.staffed() and l.state='published' and exists(
    select from circle.participation p where p.session_id=s.id and p.seat_id=viewer and p.listing_id=l.id);

  -- Always preserve withdrawal for an older, already-submitted review. A
  -- repeated device or investigator never gets another seat's review text.
  select * into own_feedback from circle.feedback
    where listing_id=l.id and participant=fingerprint and seat_id=viewer for update;
  if own_feedback.id is null and (not can_send or exists(select from circle.feedback
    where listing_id=l.id and (participant=fingerprint or investigator_key=seat_key or browser_key=browser)))
    then return null; end if;
  if p_action='withdraw' and own_feedback.id is not null then
    update circle.feedback set state='withdrawn' where id=own_feedback.id;
  elsif p_action in ('send','edit') and can_send then
    if circle.clean_text(p_data->>'body') is not true or (p_data->>'confirm')::boolean is distinct from true
      then raise exception 'invalid_review'; end if;
    if p_action='send' then
      insert into circle.feedback(listing_id,session_id,seat_id,participant,investigator_key,body,spoiler,browser_key)
        values(l.id,s.id,viewer,fingerprint,seat_key,p_data->>'body',coalesce((p_data->>'spoiler')::boolean,true),browser)
        on conflict do nothing;
    elsif own_feedback.id is null or own_feedback.state not in ('submitted','visible') then
      raise exception 'unavailable_action';
    elsif own_feedback.edit_op is null or own_feedback.edit_op is distinct from (p_data->>'op')::uuid then
      if own_feedback.version is distinct from (p_data->>'version')::integer then raise exception 'review_changed'; end if;
      update circle.feedback set body=p_data->>'body',spoiler=coalesce((p_data->>'spoiler')::boolean,true),
        state='submitted',version=version+1,edit_op=(p_data->>'op')::uuid where id=own_feedback.id;
    end if;
  elsif p_action<>'get' then raise exception 'unavailable_action'; end if;
  select * into own_feedback from circle.feedback where listing_id=l.id and participant=fingerprint and seat_id=viewer;
  if own_feedback.id is null then
    if p_action='send' then return null; end if;
    return jsonb_build_object('state','new','scope',scope);
  end if;
  if own_feedback.state in ('submitted','visible') and can_send then
    return jsonb_build_object('state',own_feedback.state,'body',own_feedback.body,'spoiler',own_feedback.spoiler,'version',own_feedback.version);
  end if;
  return jsonb_build_object('state',own_feedback.state);
end $$;

revoke all on all functions in schema circle from public,anon,authenticated;

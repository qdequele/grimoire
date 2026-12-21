-- Community distribution is independent of the staff-curated marketplace.
-- A real admin must accept moderation duties and give a response policy. If
-- they leave, publication and discovery fail closed. Private play continues.
create table circle.moderation (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  moderator uuid references public.profiles on delete set null,
  policy text not null default '' check(length(policy)<=2000)
);
insert into circle.moderation default values;
create table circle.listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  edition uuid not null unique,
  state text not null check(state in ('submitted','changes','approved','published','withdrawn','removed')),
  credit text not null check(length(btrim(credit)) between 2 and 90),
  license text not null check(license in ('personal-play','CC-BY-4.0','CC-BY-SA-4.0')),
  tone text not null check(tone in ('classic','gothic','folk','cosmic')),
  level text not null check(level in ('first','some','experienced')),
  access text not null check(length(btrim(access)) between 2 and 350),
  body jsonb not null,
  submitted_at timestamptz not null default now(),
  published_at timestamptz,
  attested_at timestamptz not null default now(),
  decision text check(length(decision)<=2000)
);
create index creator_submissions on circle.listings(owner_id,submitted_at desc);
create index visible_listings on circle.listings(published_at desc) where state='published';
create table circle.distributions (
  story_id uuid primary key references public.stories on delete cascade,
  listing_id uuid not null references circle.listings on delete cascade
);
-- Capture eligibility while closing the evening. A later edition switch
-- must never turn last week's session into a play of a different text.
create function circle.played_edition() returns trigger language plpgsql set search_path = '' as $$
declare listing uuid;
begin
  select l.id into listing from circle.game_editions e join circle.distributions d on d.story_id=e.story_id
    join circle.listings l on l.id=d.listing_id and l.body=e.content where e.game_id=new.game_id;
  if found then new.checkpoint:=new.checkpoint||jsonb_build_object('played',listing); end if;
  return new;
end $$;
create trigger record_played_edition before update of ended_at on circle.sessions for each row
  when (old.ended_at is null and new.ended_at is not null) execute function circle.played_edition();

create table circle.feedback (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references circle.listings on delete cascade,
  session_id uuid not null references circle.sessions on delete cascade,
  seat_id uuid not null references circle.seats on delete cascade,
  participant bytea not null,
  investigator_key bytea not null,
  body text not null check(length(btrim(body)) between 8 and 1800),
  spoiler boolean not null default true,
  state text not null default 'submitted' check(state in ('submitted','visible','removed','withdrawn')),
  created_at timestamptz not null default now(),
  unique(listing_id,participant),
  unique(listing_id,investigator_key),
  unique(session_id,seat_id)
);
create table circle.flags (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references circle.listings on delete cascade,
  feedback uuid references circle.feedback on delete cascade,
  reporter uuid references public.profiles on delete set null,
  kind text not null check(kind in ('report','appeal','rights')),
  reason text not null check(length(btrim(reason)) between 5 and 2000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  decision text
);
create table circle.decisions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references circle.listings on delete cascade,
  moderator uuid references public.profiles on delete set null,
  action text not null,
  reason text,
  created_at timestamptz not null default now()
);
alter table circle.moderation enable row level security;
alter table circle.listings enable row level security;
alter table circle.distributions enable row level security;
alter table circle.feedback enable row level security;
alter table circle.flags enable row level security;
alter table circle.decisions enable row level security;

create function circle.staffed() returns boolean language sql stable set search_path = '' as $$
  select exists(select from circle.moderation m join public.profiles p on p.id=m.moderator
    where p.is_admin and m.enabled and length(btrim(m.policy))>=20);
$$;

create function circle.protect_origin() returns trigger language plpgsql set search_path = '' as $$
begin
  if old.provenance is distinct from new.provenance or old.origin is distinct from new.origin or old.owner_id is distinct from new.owner_id or old.target<>new.target
    or (old.origin='original' and old.body#>>'{meta,id}' is distinct from new.body#>>'{meta,id}') then
    raise exception 'origin_locked';
  end if;
  return new;
end $$;
create trigger preserve_origin before update on circle.manuscripts for each row execute function circle.protect_origin();

-- Free text is still reviewed by a person. Stop embedded credentials, web
-- addresses, contact data and markup before anything reaches that queue.
create function circle.clean_text(body text) returns boolean language sql immutable set search_path = '' as $$
  select body !~* '(https?[:/]|www\.|[^[:space:]@]+@[^[:space:]@]+\.[[:alpha:]]+|data:|javascript:|file:|ftp:|[<>]|/join/|/recap/|/meet/|/auth/v1/|/storage/v1/|bearer[[:space:]]|sb_secret_|access_token|refresh_token|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})';
$$;

-- A private draft is never the distribution copy. The frozen schema excludes
-- players, media and imports. Use credited, original, text-only packs until
-- a separate file-rights and scanning service is staffed.
create function circle.distribution(owner uuid,d jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
declare
  m circle.manuscripts;
  e circle.editions;
  pack jsonb;
  meta jsonb;
  min_players int;
  max_players int;
begin
  select * into e from circle.editions where id=(d->>'edition')::uuid;
  select * into m from circle.manuscripts where id=e.manuscript_id and owner_id=owner and origin='original';
  if not found or e.body#>>'{meta,id}' is distinct from m.body#>>'{meta,id}' or m.story_id is null
    or exists(select from public.stories s where s.id=m.target and (s.copied_from is not null or s.owner_id<>owner))
    or exists(select from circle.distributions x where x.story_id=m.target) then raise exception 'origin_ineligible'; end if;
  meta:=e.body->'meta';
  if cardinality(e.pack_files)>0 or meta ?| array['source','author','license'] then raise exception 'media_or_import'; end if;
  if not circle.valid_distribution(e.body) or octet_length(e.body::text)>750000
    or coalesce(meta->>'lang','') not in ('en','fr') or coalesce(length(btrim(meta->>'summary')),0)<10
    or coalesce(length(btrim(e.body#>>'{overview,secret}')),0)<10
    or coalesce(length(btrim(meta->>'era')),0)<1 or coalesce(length(btrim(meta->>'duration')),0)<1
    or jsonb_typeof(meta->'contentWarnings') is distinct from 'array' or jsonb_array_length(meta->'contentWarnings')=0
    or exists(select from jsonb_array_elements_text(meta->'contentWarnings') warning where nullif(btrim(warning),'') is null)
    then raise exception 'incomplete_listing'; end if;
  min_players:=(meta#>>'{players,min}')::int; max_players:=(meta#>>'{players,max}')::int;
  if min_players is null or max_players is null or min_players>max_players or max_players>12 then raise exception 'incomplete_listing'; end if;
  if not circle.clean_text(regexp_replace((e.body#-'{meta,id}')::text,
    '(act|scene|npc|doc|place|role|clue|fact)-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}','entity','g'))
    or not circle.clean_text(concat_ws(' ',d->>'credit',d->>'access')) then raise exception 'unsafe_text'; end if;
  if exists(select from public.stories s where (s.owner_id=owner or s.visibility='marketplace')
      and s.id<>m.target and s.content->'acts'=e.body->'acts' and s.content->'overview'=e.body->'overview')
    or exists(select from circle.listings l where l.owner_id<>owner and l.state='published'
      and l.body->'acts'=e.body->'acts' and l.body->'overview'=e.body->'overview')
    then raise exception 'origin_ineligible'; end if;
  if coalesce(d->>'license','') not in ('personal-play','CC-BY-4.0','CC-BY-SA-4.0')
    or coalesce(length(btrim(d->>'credit')),0) not between 2 and 90 or coalesce(length(btrim(d->>'access')),0) not between 2 and 350
    or coalesce(d->>'tone','') not in ('classic','gothic','folk','cosmic')
    or coalesce(d->>'level','') not in ('first','some','experienced') then raise exception 'incomplete_listing'; end if;
  pack:=jsonb_set(e.body,'{meta}',meta||jsonb_build_object('author',d->>'credit','license',d->>'license'));
  return pack;
end $$;

create function circle.catalog(actor uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('open',circle.staffed(),'admin',public.is_admin(),
    'staff',coalesce(m.moderator=actor and public.is_admin(),false),'policy',m.policy,
    'publications',coalesce((select jsonb_agg(jsonb_build_object(
        'id',l.id,'meta',l.body->'meta','credit',l.credit,'access',l.access,'tone',l.tone,'level',l.level,
        'license',l.license,'published',l.published_at,'mine',l.owner_id=actor,
        'played',exists(select from circle.distributions dist join public.games g on g.story_id=dist.story_id
          where dist.listing_id=l.id and g.owner_id=actor),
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
      'reviews',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'listing',r.listing_id,'body',r.body,'spoiler',r.spoiler,'state',r.state)
        order by r.created_at) from circle.feedback r where r.state in ('submitted','visible')),'[]'::jsonb)) end)
    from circle.moderation m;
$$;

create function public.community(p_action text default 'list',p_data jsonb default '{}') returns jsonb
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
          where listing_id=l.id and id=review_id and (state='submitted' or (p_action='hide-review' and state='visible'));
        if not found then raise exception 'missing_review'; end if;
      else raise exception 'unavailable_action';
    end case;
    if p_action not in ('copy','report','rights','appeal') then
      insert into circle.decisions(listing_id,moderator,action,reason) values(l.id,actor,p_action,rationale);
    end if;
  end if;
  return circle.catalog(actor)||jsonb_build_object('target',target_id);
end $$;
revoke all on function public.community(text,jsonb) from public,anon;
grant execute on function public.community(text,jsonb) to authenticated;

-- The player needs the same device, an approved seat at a closed evening
-- and a pinned distribution copy identical to the played revision. No lookup
-- by name and no public profile for a player.
create function public.played_review(p_code uuid,p_device uuid,p_action text default 'get',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s circle.sessions;
  viewer uuid;
  l circle.listings;
  fingerprint bytea;
  seat_key bytea;
  feedback circle.feedback;
begin
  select * into s from circle.sessions where code=p_code and ended_at is not null;
  if not found or p_device is null then return null; end if;
  viewer:=circle.authorize(s,null,p_code,p_device);
  if viewer is null or not exists(select from jsonb_array_elements(s.checkpoint->'seats') a
      where a->>'id'=viewer::text and a->>'status'='active')
      or not exists(select from circle.seats where id=viewer and ready) then return null; end if;
  select * into l from circle.listings where id=(s.checkpoint->>'played')::uuid;
  if not found then return null; end if;
  fingerprint:=extensions.digest(l.id::text||':'||p_device::text,'sha256');
  select extensions.digest(l.id::text||':'||character_id::text,'sha256') into seat_key from circle.seats where id=viewer;
  -- New links create new device credentials. Keep a second, edition-scoped
  -- limit on a continuing investigator. Only the original device can withdraw.
  if exists(select from circle.feedback where listing_id=l.id and investigator_key=seat_key and participant<>fingerprint)
    then return null; end if;
  if p_action='withdraw' then
    update circle.feedback set state='withdrawn' where participant=fingerprint and listing_id=l.id;
  elsif p_action='send' and circle.staffed() and l.state='published' then
    if not circle.clean_text(p_data->>'body') or (p_data->>'confirm')::boolean is distinct from true
      then raise exception 'invalid_review'; end if;
    insert into circle.feedback(listing_id,session_id,seat_id,participant,investigator_key,body,spoiler)
      values(l.id,s.id,viewer,fingerprint,seat_key,p_data->>'body',coalesce((p_data->>'spoiler')::boolean,true))
      on conflict do nothing;
  elsif p_action<>'get' then raise exception 'unavailable_action'; end if;
  select * into feedback from circle.feedback where listing_id=l.id and participant=fingerprint;
  if feedback.id is null and (not circle.staffed() or l.state<>'published') then return null; end if;
  return jsonb_build_object('state',coalesce(feedback.state,'new'));
end $$;
revoke all on function public.played_review(uuid,uuid,text,jsonb) from public;
grant execute on function public.played_review(uuid,uuid,text,jsonb) to authenticated,anon;
revoke all on all functions in schema circle from public,anon,authenticated;

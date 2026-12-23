-- One player app again: the companion (/t/…). A table link opens the investigator list, as it did
-- before 21 December, and the two useful parts of the session (private messages, rolls the keeper
-- asks for) move to the companion. Campaigns become a list of games with a recap.
-- Adds and replaces only: the session tables stay until docs/cleanup-sessions.sql has been run.

-- ------------------------------------------------------------------ 1. Table links

-- Links handed out since 21 December were announced as "no access to the sheets". They must not
-- gain that access silently: every shared link is closed and the keeper makes a new one. Personal
-- links keep working.
update public.table_links set revoked_at = now() where character_id is null and revoked_at is null;

-- From now on a shared link opens the party. `allow_creation` keeps its column: always true for them.
create or replace function circle.read_link(p_token text) returns public.table_links
language plpgsql security definer stable set search_path = '' as $$
declare
  v_link public.table_links;
begin
  select l.* into v_link
  from public.table_links l
  join public.games g on g.id = l.game_id and g.owner_id = l.owner_id
  where l.token = p_token and l.revoked_at is null;
  if not found then
    raise exception 'link_invalid';
  end if;
  if v_link.character_id is not null
     and not exists (select from public.companion_party(v_link.game_id) c where c = v_link.character_id) then
    raise exception 'link_invalid';
  end if;
  return v_link;
end;
$$;

create or replace function circle.can_create(l public.table_links) returns boolean
language sql stable set search_path = '' as $$
  select l.character_id is null and l.allow_creation
    and exists (select from public.games g where g.id = l.game_id and g.finished_at is null);
$$;

-- Every phone write starts here, then checks its investigator against the link and the party.
create or replace function public.companion_link(p_token text) returns public.table_links
language plpgsql security definer stable set search_path = '' as $$
declare
  l public.table_links := circle.read_link(p_token);
begin
  if l.character_id is null and not l.allow_creation then raise exception 'not_in_game'; end if;
  return l;
end;
$$;

create or replace function public.companion_set_point(p_token text, p_character uuid, p_field text, p_value integer, p_expected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l public.table_links := public.companion_link(p_token);
begin
  perform public.companion_roll_character(l.game_id, l.character_id, p_character);
  if p_field is null then raise exception 'bad_value'; end if;
  perform circle.lock_points(l.game_id, p_character, l.owner_id);
  -- Again after waiting for the lock: the link may have been revoked meanwhile.
  perform public.companion_link(p_token);
  perform circle.set_points(l.game_id, p_character, l.owner_id, 'phone',
    jsonb_build_object(p_field, p_expected), jsonb_build_object(p_field, p_value));
end;
$$;

-- The investigators a link opens: its own, or the whole party.
create function circle.reach(l public.table_links) returns setof uuid
language sql security definer stable set search_path = '' as $$
  select c from public.companion_party(l.game_id) c
  where c = l.character_id or (l.character_id is null and l.allow_creation);
$$;

create or replace function public.companion_open(p_token text) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  v_link public.table_links := circle.read_link(p_token);
  v_reach uuid[] := array(select circle.reach(v_link));
  v_result jsonb;
begin
  select jsonb_build_object(
    'game', jsonb_build_object(
      'id', g.id,
      'channel', v_link.id,
      'title', coalesce(e.content, s.content) -> 'meta' ->> 'title'
    ),
    'focus', v_link.character_id,
    'canCreate', circle.can_create(v_link),
    'party', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'data', jsonb_strip_nulls(jsonb_build_object(
          'name', c.data->'name', 'occupation', c.data->'occupation', 'age', c.data->'age',
          'link', c.data->'link', 'characteristics', c.data->'characteristics',
          'hp', c.data->'hp', 'mp', c.data->'mp', 'san', c.data->'san', 'luck', c.data->'luck',
          'move', c.data->'move', 'build', c.data->'build', 'damageBonus', c.data->'damageBonus',
          'skills', c.data->'skills', 'profile', c.data->'profile',
          'progress', jsonb_build_object('san', c.data#>'{progress,san}', 'skills', circle.improvements(c.data))
        )),
        'player', p.name,
        'photo', c.photo
      ) order by array_position(v_reach, c.id))
      from public.characters c
      left join public.players p on p.id = c.player_id and p.owner_id = c.owner_id
      where c.id = any(v_reach) and c.owner_id = g.owner_id
    ), '[]'::jsonb),
    'points', coalesce((
      select jsonb_agg(jsonb_build_object(
        'characterId', gp.character_id, 'pv', gp.pv, 'san', gp.san, 'chance', gp.chance, 'pm', gp.pm,
        'checks', to_jsonb(gp.checks), 'source', gp.source, 'updatedAt', gp.updated_at
      ))
      from public.game_points gp
      where gp.game_id = g.id and gp.owner_id = g.owner_id and gp.character_id = any(v_reach)
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'characterId', n.character_id, 'body', n.body, 'createdAt', n.created_at
      ) order by n.created_at desc)
      from public.character_notes n
      where n.owner_id = g.owner_id and n.character_id = any(v_reach)
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'characterId', i.character_id, 'card', i.card, 'uses', i.uses, 'condition', i.condition,
        'catalogId', i.catalog_id, 'storyId', i.story_id, 'storyItem', i.story_item,
        'position', i.position, 'updatedAt', i.updated_at
      ) order by i.position, i.created_at)
      from public.character_items i
      where i.owner_id = g.owner_id and i.character_id = any(v_reach)
    ), '[]'::jsonb)
  ) into v_result
  from public.games g
  join public.stories s on s.id = g.story_id
  left join circle.game_editions e on e.game_id = g.id
  where g.id = v_link.game_id;
  return v_result;
end;
$$;

create or replace function public.companion_table(p_token text) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  v_link public.table_links := circle.read_link(p_token);
  v_reach uuid[] := array(select circle.reach(v_link));
  v_result jsonb;
begin
  select jsonb_build_object(
    'screen', g.screen,
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'key', d.key, 'title', d.title, 'text', d.body, 'image', d.image,
        'createdAt', d.created_at, 'updatedAt', d.updated_at
      ) order by d.created_at desc)
      from public.game_documents d
      where d.game_id = g.id and d.owner_id = g.owner_id
    ), '[]'::jsonb),
    'rolls', coalesce((
      select jsonb_agg(case when r.character_id = any(v_reach) then public.companion_roll_json(r)
          else jsonb_build_object('id', r.id, 'kind', r.kind, 'result', r.result, 'source', r.source, 'createdAt', r.created_at)
        end order by r.created_at desc)
      from (
        select x.* from public.game_rolls x
        where x.game_id = g.id and x.owner_id = g.owner_id
        order by x.created_at desc limit 30
      ) r
    ), '[]'::jsonb)
  ) into v_result
  from public.games g
  where g.id = v_link.game_id and g.owner_id = v_link.owner_id;
  return v_result;
end;
$$;

-- Each link listens on its own topic and only ever gets empty hints; shared links get everyone's.
create or replace function public.companion_broadcast(p_channel uuid, p_event text, p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  topic uuid;
begin
  perform realtime.send(p_payload, p_event, 'companion:' || p_channel::text, false);
  if p_event = 'sync' then return; end if;
  for topic in
    select l.id from public.table_links l join public.games g on g.id = l.game_id
    where g.channel = p_channel and l.revoked_at is null and (
      p_event in ('screen', 'documents', 'roll', 'rotate')
      or (p_event in ('points', 'notes', 'items', 'photo', 'inbox')
          and (l.character_id is null or l.character_id::text = p_payload ->> 'characterId'))
      or (p_event = 'member' and l.character_id is null)
    )
  loop
    perform realtime.send('{}'::jsonb, p_event, 'companion:' || topic::text, false);
  end loop;
exception when others then
  raise warning 'companion broadcast failed: %', sqlerrm;
end;
$$;

-- What sessions did to personal links, preparations and rolls no longer applies.
drop trigger check_personal_link on public.table_links;
drop trigger attach_next on public.keeper_preparations;
drop trigger participated on public.game_rolls;

-- ------------------------------------------------------------------ 2. Private messages

create table public.table_messages (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game_id       uuid not null,
  character_id  uuid not null,
  title         text not null check (char_length(btrim(title)) between 1 and 150),
  body          text not null check (char_length(btrim(body)) between 1 and 8000),
  read_at       timestamptz,
  created_at    timestamptz not null default now(),
  foreign key (game_id, owner_id) references public.games (id, owner_id) on delete cascade,
  foreign key (character_id, owner_id) references public.characters (id, owner_id) on delete cascade
);
create index table_messages_game on public.table_messages (game_id, created_at desc);

-- ------------------------------------------------------------------ 3. Rolls the keeper asks for

create table public.roll_requests (
  id            uuid primary key default gen_random_uuid(),
  owner_id      uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  game_id       uuid not null,
  character_id  uuid not null,
  -- As companion_roll_check takes it.
  subject       text not null check (
    char_length(subject) <= 90 and subject !~ '[<>&"]'
    and subject ~ '^(skill:[a-z][a-z0-9-]*(:.+)?|char:(STR|CON|SIZ|DEX|APP|INT|POW|EDU)|san|luck)$'),
  -- Unused for SAN and Luck: the live value is rolled against.
  target        int not null check (target between 0 and 200),
  net           int not null default 0 check (net between -2 and 2),
  difficulty    int not null default 1 check (difficulty in (1, 2, 5)),
  loss_ok       text not null default '0' check (loss_ok ~* '^([0-9]{1,2}|[1-9]?D(2|3|4|6|8|10|20|100)(\+[0-9]{1,2})?)$'),
  loss_fail     text not null default '0' check (loss_fail ~* '^([0-9]{1,2}|[1-9]?D(2|3|4|6|8|10|20|100)(\+[0-9]{1,2})?)$'),
  note          text not null default '' check (char_length(note) <= 200),
  roll          jsonb,
  created_at    timestamptz not null default now(),
  foreign key (game_id, owner_id) references public.games (id, owner_id) on delete cascade,
  foreign key (character_id, owner_id) references public.characters (id, owner_id) on delete cascade
);
create index roll_requests_game on public.roll_requests (game_id, created_at desc);

alter table public.table_messages enable row level security;
alter table public.roll_requests enable row level security;
revoke all on public.table_messages, public.roll_requests from public, anon, authenticated;
-- The keeper writes and withdraws. Only the phone's functions mark a message read or a roll done.
grant select, delete, insert (game_id, character_id, title, body) on public.table_messages to authenticated;
grant select, delete, insert (game_id, character_id, subject, target, net, difficulty, loss_ok, loss_fail, note)
  on public.roll_requests to authenticated;
create policy "table_messages: own rows" on public.table_messages for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "roll_requests: own rows" on public.roll_requests for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create function public.inbox_changed() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r record := coalesce(new, old);
  v_channel uuid;
begin
  select g.channel into v_channel from public.games g where g.id = r.game_id;
  if v_channel is not null then
    perform public.companion_broadcast(v_channel, 'inbox', jsonb_build_object('characterId', r.character_id));
  end if;
  return null;
end;
$$;
create trigger table_messages_hint after insert or update or delete on public.table_messages
  for each row execute function public.inbox_changed();
create trigger roll_requests_hint after insert or update or delete on public.roll_requests
  for each row execute function public.inbox_changed();

-- One investigator's messages and the rolls still asked of them.
create function public.companion_inbox(p_token text, p_character uuid) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  l public.table_links := public.companion_link(p_token);
begin
  perform public.companion_roll_character(l.game_id, l.character_id, p_character);
  return jsonb_build_object(
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'title', m.title, 'body', m.body,
        'read', m.read_at is not null, 'createdAt', m.created_at) order by m.created_at desc)
      from (select * from public.table_messages x where x.game_id = l.game_id and x.character_id = p_character
        order by x.created_at desc limit 50) m), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'subject', q.subject, 'target', q.target, 'net', q.net,
        'difficulty', q.difficulty, 'note', q.note, 'lossOk', q.loss_ok, 'lossFail', q.loss_fail,
        'createdAt', q.created_at) order by q.created_at)
      from public.roll_requests q
      where q.game_id = l.game_id and q.character_id = p_character and q.roll is null), '[]'::jsonb));
end;
$$;

create function public.companion_read_message(p_token text, p_message uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.table_links := public.companion_link(p_token);
begin
  update public.table_messages set read_at = now()
  where id = p_message and game_id = l.game_id and read_at is null
    and character_id in (select circle.reach(l));
end;
$$;

-- Rolls what the keeper asked, once: a second tap or a retry gets the first result back.
create function public.companion_answer_request(p_token text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.table_links := public.companion_link(p_token);
  q public.roll_requests;
  v_target int;
  v_roll jsonb;
begin
  -- The game first, like every other write of points, so two writers never wait for each other.
  perform 1 from public.games where id = l.game_id for update;
  select * into q from public.roll_requests
    where id = p_request and game_id = l.game_id and character_id in (select circle.reach(l))
    for update;
  if not found then raise exception 'request_gone'; end if;
  if q.roll is not null then return q.roll; end if;
  if q.subject = 'san' then
    v_roll := public.companion_roll_san(p_token, q.character_id, q.loss_ok, q.loss_fail);
  else
    v_target := case when q.subject = 'luck'
      then (circle.stats(l.game_id, q.character_id) ->> 'chance')::int else q.target end;
    v_roll := public.companion_roll_check(p_token, q.character_id, q.subject, v_target, q.net);
  end if;
  update public.roll_requests set roll = v_roll where id = q.id;
  return v_roll;
end;
$$;

revoke all on function circle.reach(public.table_links), public.inbox_changed(),
  public.companion_inbox(text, uuid), public.companion_read_message(text, uuid),
  public.companion_answer_request(text, uuid) from public, anon, authenticated;
grant execute on function public.companion_inbox(text, uuid), public.companion_read_message(text, uuid),
  public.companion_answer_request(text, uuid) to anon, authenticated;

-- ------------------------------------------------------------------ 4. Campaigns: games and recaps

create table public.campaigns (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 140),
  created_at  timestamptz not null default now(),
  unique (id, owner_id)
);
create index campaigns_owner on public.campaigns (owner_id, created_at desc);
alter table public.campaigns enable row level security;
revoke all on public.campaigns from public, anon;
create policy "campaigns: own rows" on public.campaigns for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

alter table public.games
  add column campaign_id uuid,
  -- What the group remembers, and what only the keeper should read.
  add column recap text not null default '' check (char_length(recap) <= 60000),
  add column keeper_notes text not null default '' check (char_length(keeper_notes) <= 120000),
  add constraint games_campaign_fkey foreign key (campaign_id, owner_id)
    references public.campaigns (id, owner_id) on delete set null (campaign_id);
create index games_campaign on public.games (campaign_id);

-- Carry over what keepers already made: campaigns, their games, and both texts of every evening.
insert into public.campaigns (id, owner_id, title, created_at)
  select id, owner_id, title, created_at from circle.campaigns;
alter table public.games disable trigger games_touch;
update public.games g set campaign_id = c.id
  from circle.chapters h join circle.campaigns c on c.id = h.campaign_id
  where h.game_id = g.id and c.owner_id = g.owner_id;
update public.games g set recap = left(x.shared, 60000), keeper_notes = left(x.private, 120000)
  from (
    select s.game_id,
      coalesce(string_agg(nullif(btrim(d.group_text), ''), E'\n\n' order by s.created_at), '') as shared,
      coalesce(string_agg(nullif(btrim(d.private_text), ''), E'\n\n' order by s.created_at), '') as private
    from circle.sessions s join circle.recap_drafts d on d.session_id = s.id
    group by s.game_id
  ) x
  where x.game_id = g.id;
alter table public.games enable trigger games_touch;

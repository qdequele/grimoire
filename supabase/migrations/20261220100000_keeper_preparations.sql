-- One private, resumable preparation per story. A launched preparation stays with
-- its own game. No part of the draft belongs in the state shared with the table.
create table public.keeper_preparations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  game_id uuid unique,
  draft jsonb not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  foreign key (game_id, owner_id) references public.games(id, owner_id) on delete cascade,
  constraint preparation_shape check ((
    jsonb_typeof(draft) = 'object'
    and jsonb_typeof(draft->'settings') = 'object'
    and jsonb_typeof(draft->'party') = 'array'
    and jsonb_array_length(draft->'party') between 1 and 12
    and draft #> '{settings,players}' = to_jsonb(jsonb_array_length(draft->'party'))
    and jsonb_typeof(draft->'notes') = 'object'
    and jsonb_typeof(draft->'checked') = 'array'
    and octet_length(draft::text) <= 262144
  ) is true)
);

create unique index preparation_open on public.keeper_preparations (owner_id, story_id) where game_id is null;
create index preparation_story on public.keeper_preparations (story_id);
alter table public.keeper_preparations enable row level security;

-- A keeper can only edit the draft. The database assigns ownership and
-- revision. Only start_prepared_game can bind a preparation to a game.
revoke all on public.keeper_preparations from public, anon, authenticated;
grant select, insert(story_id, draft), update(draft), delete on public.keeper_preparations to authenticated;

create policy "read own preparations" on public.keeper_preparations for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "prepare visible story" on public.keeper_preparations for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.stories s where s.id = story_id));
create policy "edit open preparation" on public.keeper_preparations for update to authenticated
  using (owner_id = (select auth.uid()) and game_id is null)
  with check (owner_id = (select auth.uid()) and game_id is null);
create policy "discard open preparation" on public.keeper_preparations for delete to authenticated
  using (owner_id = (select auth.uid()) and game_id is null);

create function public.preparation_revision() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;

create trigger preparation_changed before update on public.keeper_preparations
  for each row execute function public.preparation_revision();

-- Same permissions as direct game / character creation, plus the single
-- transition from open to launched. Lock before checking the revision so a
-- request retried after a lost response receives the original game ID.
create function public.start_prepared_game(
  p_id uuid, p_revision integer, p_story_updated_at timestamptz, p_pregens jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  keeper uuid := auth.uid();
  prep public.keeper_preparations;
  scenario public.stories;
  first_scene text;
  seat text;
  seen text[] := '{}';
  sheet jsonb;
  character_id uuid;
  party jsonb := '[]';
  started uuid;
begin
  select * into prep from public.keeper_preparations
    where id = p_id and owner_id = keeper for update;
  if not found then raise exception 'preparation_missing'; end if;
  if prep.game_id is not null then return prep.game_id; end if;
  if prep.revision is distinct from p_revision then raise exception 'preparation_changed'; end if;

  select * into scenario from public.stories
    where id = prep.story_id and (owner_id = keeper or visibility = 'marketplace') for share;
  if not found or scenario.updated_at is distinct from p_story_updated_at then
    raise exception 'story_changed';
  end if;
  first_scene := scenario.content #>> '{acts,0,scenes,0,id}';
  if nullif(trim(first_scene), '') is null
    or jsonb_typeof(scenario.content #> '{acts,0,scenes,0,id}') <> 'string' then
    raise exception 'no_opening_scene';
  end if;

  -- The saved order is authoritative. A pregen is a new, ordinary keeper-owned
  -- character. Its photo and name also pass the usual characters constraints.
  for seat in select jsonb_array_elements_text(prep.draft->'party') loop
    if seat is null or seat = any(seen) then raise exception 'invalid_party'; end if;
    seen := array_append(seen, seat);
    if seat ~ '^p:[a-z0-9-]+$' then
      sheet := p_pregens->seat;
      if jsonb_typeof(sheet->'data') is distinct from 'object'
        or jsonb_typeof(sheet #> '{data,name}') is distinct from 'string'
        or nullif(trim(sheet #>> '{data,name}'), '') is null
        or octet_length(sheet::text) > 131072 then
        raise exception 'invalid_party';
      end if;
      insert into public.characters(owner_id, data, photo)
        values (keeper, sheet->'data', sheet->>'photo') returning id into character_id;
    else
      select c.id into character_id from public.characters c
        where c.id = seat::uuid and c.owner_id = keeper for key share;
      if not found or character_id::text <> seat then raise exception 'invalid_party'; end if;
    end if;
    party := party || jsonb_build_object('characterId', character_id);
  end loop;

  insert into public.games(owner_id, story_id, state) values (
    keeper, prep.story_id, jsonb_build_object('scene', first_scene, 'done', '[]'::jsonb, 'party', party)
  ) returning id into started;
  update public.keeper_preparations set game_id = started where id = p_id;
  return started;
end;
$$;

revoke all on function public.start_prepared_game(uuid, integer, timestamptz, jsonb) from public, anon;
grant execute on function public.start_prepared_game(uuid, integer, timestamptz, jsonb) to authenticated;

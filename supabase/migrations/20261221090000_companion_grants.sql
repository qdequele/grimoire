-- Legacy links must grant no more than the Keeper selected. Existing table QR codes
-- become shared-only. Creating a new sheet requires a separately opted-in link.
alter table public.table_links add column allow_creation boolean not null default false;
alter table public.table_links add constraint creation_links_are_shared check (character_id is null or not allow_creation);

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
  if v_link.character_id is not null and
     (not exists (select from public.companion_party(v_link.game_id) c where c=v_link.character_id)
       or exists (select from circle.sessions s join circle.seats a on s.id=a.session_id
         where s.game_id=v_link.game_id and s.ended_at is null and a.character_id=v_link.character_id
           and a.status in ('active','paper'))) then
    raise exception 'link_invalid';
  end if;
  return v_link;
end;
$$;

create function circle.can_create(l public.table_links) returns boolean language sql stable set search_path = '' as $$
  select l.character_id is null and l.allow_creation and exists (
    select from public.games g where g.id=l.game_id and g.finished_at is null
      and not exists(select from circle.sessions s where s.game_id=g.id and s.ended_at is null)
  );
$$;

-- Every legacy investigator write (including dice, item uses, photos and notes)
-- starts here and then checks its target against the non-null assignment.
create or replace function public.companion_link(p_token text) returns public.table_links
language plpgsql security definer stable set search_path = '' as $$
declare l public.table_links:=circle.read_link(p_token);
begin
  if l.character_id is null then raise exception 'not_in_game'; end if;
  return l;
end;
$$;

create or replace function public.companion_owner(p_token text) returns uuid
language plpgsql security definer stable set search_path = '' as $$
declare l public.table_links:=circle.read_link(p_token);
begin
  if not circle.can_create(l) then raise exception 'link_invalid'; end if;
  return l.owner_id;
end;
$$;

create or replace function public.companion_create_character(p_token text, p_data jsonb, p_player_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_link public.table_links := circle.read_link(p_token);
  v_player_name text := btrim(coalesce(p_player_name, ''));
  v_data jsonb;
  v_player uuid;
  v_id uuid;
  v_channel uuid;
begin
  if v_link.character_id is not null or not v_link.allow_creation then
    raise exception 'not_in_game';
  end if;
  if char_length(v_player_name) > 80 or public.companion_has_markup(v_player_name) then
    raise exception 'bad_value';
  end if;
  v_data := public.companion_clean_character(p_data);

  -- Serialise concurrent creations on the same game.
  select g.channel into v_channel from public.games g
  where g.id = v_link.game_id and g.owner_id = v_link.owner_id for update;
  if not found then
    raise exception 'link_invalid';
  end if;

  if not circle.can_create(circle.read_link(p_token)) then raise exception 'not_in_game'; end if;

  if (select count(*) from public.companion_party(v_link.game_id)) >= 12 then
    raise exception 'party_full';
  end if;

  if v_player_name <> '' then
    select p.id into v_player from public.players p
    where p.owner_id = v_link.owner_id and lower(btrim(p.name)) = lower(v_player_name)
    limit 1;
    if v_player is null then
      insert into public.players (owner_id, name) values (v_link.owner_id, v_player_name)
      returning id into v_player;
    end if;
  end if;

  insert into public.characters (owner_id, data, player_id)
  values (v_link.owner_id, v_data, v_player)
  returning id into v_id;

  update public.games
  set state = jsonb_set(
    state, '{party}',
    (case when jsonb_typeof(state -> 'party') = 'array' then state -> 'party' else '[]'::jsonb end)
      || jsonb_build_array(jsonb_build_object('characterId', v_id)),
    true)
  where id = v_link.game_id and owner_id = v_link.owner_id;

  -- Starting points from the sheet (same keys as toLegacyCharacter), defaults 10 / 50 / 50 / 10.
  -- v_data holds whole numbers only (companion_clean_character).
  insert into public.game_points (game_id, character_id, owner_id, pv, san, chance, pm, source)
  values (
    v_link.game_id, v_id, v_link.owner_id,
    public.companion_sheet_int(v_data -> 'hp', 10),
    public.companion_sheet_int(v_data -> 'san', 50),
    public.companion_sheet_int(v_data -> 'luck', 50),
    public.companion_sheet_int(v_data -> 'mp', 10),
    'phone'
  );

  perform public.companion_broadcast(v_channel, 'member', jsonb_build_object('characterId', v_id));
  return v_id;
end;
$$;

-- Only the creator receives the personal token, only for the row just created.
create function public.companion_register(p_token text,p_data jsonb,p_player_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  l public.table_links:=circle.read_link(p_token);
  cid uuid:=public.companion_create_character(p_token,p_data,p_player_name);
  personal text;
begin
  insert into public.table_links(game_id,owner_id,character_id)
    values(l.game_id,l.owner_id,cid) returning token into personal;
  return personal;
end;
$$;
revoke all on function public.companion_register(text,jsonb,text) from public;
grant execute on function public.companion_register(text,jsonb,text) to anon,authenticated;

create or replace function public.companion_open(p_token text) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  v_link public.table_links := circle.read_link(p_token);
  v_result jsonb;
begin
  select jsonb_build_object(
    'game', jsonb_build_object(
      'id', g.id,
      'channel', v_link.id,
      'title', coalesce(e.content,s.content) -> 'meta' ->> 'title'
    ),
    'focus', v_link.character_id,
    'canCreate', circle.can_create(v_link),
    'party', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'data', jsonb_strip_nulls(jsonb_build_object(
          'name',c.data->'name','occupation',c.data->'occupation','age',c.data->'age',
          'link',c.data->'link','characteristics',c.data->'characteristics',
          'hp',c.data->'hp','mp',c.data->'mp','san',c.data->'san','luck',c.data->'luck',
          'move',c.data->'move','build',c.data->'build','damageBonus',c.data->'damageBonus',
          'skills',c.data->'skills','profile',c.data->'profile',
          'progress',jsonb_build_object('san',c.data#>'{progress,san}','skills',circle.improvements(c.data))
        )),
        'player', p.name,
        'photo', c.photo
      ))
      from public.characters c
      left join public.players p on p.id = c.player_id and p.owner_id = c.owner_id
      where c.id = v_link.character_id and c.owner_id = g.owner_id
    ), '[]'::jsonb),
    'points', coalesce((
      select jsonb_agg(jsonb_build_object(
        'characterId', gp.character_id,
        'pv', gp.pv,
        'san', gp.san,
        'chance', gp.chance,
        'pm', gp.pm,
        'checks', to_jsonb(gp.checks),
        'source', gp.source,
        'updatedAt', gp.updated_at
      ))
      from public.game_points gp
      where gp.game_id = g.id and gp.owner_id = g.owner_id
        and gp.character_id = v_link.character_id
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id,
        'characterId', n.character_id,
        'body', n.body,
        'createdAt', n.created_at
      ) order by n.created_at desc)
      from public.character_notes n
      where n.owner_id = g.owner_id
        and n.character_id = v_link.character_id
    ), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'characterId', i.character_id,
        'card', i.card,
        'uses', i.uses,
        'condition', i.condition,
        'catalogId', i.catalog_id,
        'storyId', i.story_id,
        'storyItem', i.story_item,
        'position', i.position,
        'updatedAt', i.updated_at
      ) order by i.position, i.created_at)
      from public.character_items i
      where i.owner_id = g.owner_id
        and i.character_id = v_link.character_id
    ), '[]'::jsonb)
  ) into v_result
  from public.games g
  join public.stories s on s.id = g.story_id
  left join circle.game_editions e on e.game_id=g.id
  where g.id = v_link.game_id;
  return v_result;
end;
$$;

create or replace function public.companion_table(p_token text) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  v_link public.table_links := circle.read_link(p_token);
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
      select jsonb_agg(case when r.character_id = v_link.character_id then public.companion_roll_json(r)
          else jsonb_build_object('id',r.id,'kind',r.kind,'result',r.result,'source',r.source,'createdAt',r.created_at)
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

-- Older clients already know the game's realtime topic. Rotate it once and
-- send guests only empty invalidation hints on their individual topics.
create or replace function public.companion_broadcast(p_channel uuid,p_event text,p_payload jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare topic uuid;
begin
  perform realtime.send(p_payload,p_event,'companion:'||p_channel::text,false);
  if p_event='sync' then return; end if;
  for topic in
    select l.id from public.table_links l join public.games g on g.id=l.game_id
    where g.channel=p_channel and l.revoked_at is null and (
      p_event in ('screen','documents','roll','rotate') or
      (p_event in ('points','notes','items','photo') and l.character_id::text=p_payload->>'characterId')
    )
  loop
    perform realtime.send('{}'::jsonb,p_event,'companion:'||topic::text,false);
  end loop;
exception when others then
  raise warning 'companion broadcast failed: %',sqlerrm;
end;
$$;

create function circle.close_link() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.companion_broadcast(old.id,'rotate','{}'::jsonb);
  return null;
end;
$$;
create trigger close_link after update of revoked_at on public.table_links for each row
  when (old.revoked_at is null and new.revoked_at is not null) execute function circle.close_link();

-- A private session handover supersedes the earlier companion grant. It may
-- never silently reactivate after this seat is revoked or the session ends.
create function circle.retire_personal_link() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.games g join circle.sessions s on s.game_id=g.id where s.id=new.session_id for update of g;
  update public.table_links l set revoked_at=now() from circle.sessions s
    where s.id=new.session_id and l.game_id=s.game_id and l.character_id=new.character_id and l.revoked_at is null;
  return null;
end;
$$;
create trigger retire_personal_link after insert or update of status on circle.seats for each row
  when (new.status in ('active','paper')) execute function circle.retire_personal_link();

update public.table_links l set revoked_at=now() from circle.sessions s join circle.seats a on a.session_id=s.id
  where l.game_id=s.game_id and s.ended_at is null and l.character_id=a.character_id
    and a.status in ('active','paper') and l.revoked_at is null;
do $$
declare g record;
begin
  for g in select id,channel from public.games where exists(select from public.table_links where game_id=games.id)
  loop
    perform public.companion_broadcast(g.channel,'rotate','{}'::jsonb);
    update public.games set channel=gen_random_uuid() where id=g.id;
  end loop;
end;
$$;
revoke all on function circle.read_link(text),circle.can_create(public.table_links),circle.close_link(),circle.retire_personal_link()
  from public,anon,authenticated;


-- Serialize approval and link issue so a second grant cannot outlive the seat.
create function circle.check_personal_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.games where id=new.game_id and owner_id=auth.uid() for update;
  if found and exists(select from circle.sessions s join circle.seats a on a.session_id=s.id
      where s.game_id=new.game_id and s.ended_at is null and a.status in ('active','paper')
        and a.character_id=new.character_id) then raise exception 'seat_taken'; end if;
  return new;
end $$;
create trigger check_personal_link before insert or update of character_id,game_id,revoked_at on public.table_links
  for each row when (new.character_id is not null and new.revoked_at is null) execute function circle.check_personal_link();
revoke all on function circle.check_personal_link() from public,anon,authenticated;

-- Absolute edits compare the fields the user actually saw. A check charges
-- the live row under the same lock. Only the server creates the first row.
create function circle.lock_points(gid uuid,cid uuid,actor uuid) returns boolean
language plpgsql set search_path = '' as $$
begin
  -- The game serializes first writes even before a points row exists.
  perform 1 from public.games where id=gid and owner_id=actor for update;
  if not found or not exists(select from public.companion_party(gid) id where id=cid)
    then raise exception 'not_in_game'; end if;
  perform 1 from public.game_points where game_id=gid and character_id=cid and owner_id=actor for update;
  return found;
end $$;

create function circle.set_points(gid uuid,cid uuid,actor uuid,origin text,expected jsonb,patch jsonb) returns void
language plpgsql set search_path = '' as $$
declare live jsonb; field text; hp integer; has_row boolean;
begin
  if jsonb_typeof(patch) is distinct from 'object' or patch='{}' or jsonb_typeof(expected) is distinct from 'object'
    then raise exception 'bad_value'; end if;
  has_row:=circle.lock_points(gid,cid,actor);
  live:=circle.stats(gid,cid)||jsonb_build_object('checks',coalesce(
    (select to_jsonb(p.checks) from public.game_points p where p.game_id=gid and p.character_id=cid),
    (select c.data#>'{progress,checks}' from public.characters c where c.id=cid
      and jsonb_typeof(c.data#>'{progress,checks}')='array'),'[]'::jsonb));
  select public.companion_sheet_int(data->'hp',10) into hp from public.characters where id=cid;
  for field in select jsonb_object_keys(patch) loop
    if field='checks' and origin='keeper' then
      if jsonb_typeof(patch->field)<>'array'
        or exists(select from jsonb_array_elements(patch->field) k where jsonb_typeof(k)<>'string')
        then raise exception 'bad_value'; end if;
      -- A parallel progress save may already have initialized the checks.
      if live->field=patch->field then continue; end if;
    elsif field not in ('pv','pm','san','chance') or jsonb_typeof(patch->field)<>'number'
      or (patch->>field) !~ '^[0-9]{1,6}$'
      then raise exception 'bad_value';
    elsif origin='phone' and (patch->>field)::int > (case when field='pv' then hp else 99 end)
      then raise exception 'bad_value';
    end if;
    if live->field is distinct from expected->field then raise exception 'points_changed'; end if;
  end loop;
  live:=live||patch;
  insert into public.game_points(game_id,character_id,owner_id,pv,san,chance,pm,checks,source)
    values(gid,cid,actor,(live->>'pv')::int,(live->>'san')::int,(live->>'chance')::int,
      (live->>'pm')::int,array(select jsonb_array_elements_text(live->'checks')),origin)
    on conflict(game_id,character_id) do update
      set pv=excluded.pv,san=excluded.san,chance=excluded.chance,pm=excluded.pm,
        checks=excluded.checks,source=excluded.source where has_row;
  if not found then raise exception 'points_changed'; end if;
  if patch ? 'san' then
    update public.characters set data=jsonb_set(data,'{progress,san}',patch->'san')
      where id=cid and owner_id=actor and jsonb_typeof(data->'progress')='object'
        and data#>'{progress,san}' is distinct from patch->'san';
  end if;
end $$;

create function public.save_keeper_points(p_game uuid,p_character uuid,p_before jsonb,p_patch jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform circle.set_points(p_game,p_character,auth.uid(),'keeper',p_before,p_patch);
end $$;

drop function public.companion_set_point(text,uuid,text,integer);
create function public.companion_set_point(p_token text,p_character uuid,p_field text,p_value integer,p_expected integer)
returns void language plpgsql security definer set search_path = '' as $$
declare l public.table_links:=public.companion_link(p_token);
begin
  if p_character is distinct from l.character_id then raise exception 'not_in_game'; end if;
  if p_field is null then raise exception 'bad_value'; end if;
  perform circle.lock_points(l.game_id,p_character,l.owner_id);
  perform public.companion_link(p_token);
  perform circle.set_points(l.game_id,p_character,l.owner_id,'phone',
    jsonb_build_object(p_field,p_expected),jsonb_build_object(p_field,p_value));
end $$;

create or replace function public.companion_roll_san(p_token text, p_character uuid, p_loss_ok text, p_loss_fail text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_link public.table_links := public.companion_link(p_token);
  v_san int;
  v_units int;
  v_tens int;
  v_result int;
  v_level text;
  v_formula text;
  v_loss int;
  v_to int;
  v_row public.game_rolls;
begin
  perform public.companion_roll_character(v_link.game_id, v_link.character_id, p_character);
  if public.companion_roll_loss(p_loss_ok) is null or public.companion_roll_loss(p_loss_fail) is null then
    raise exception 'bad_value';
  end if;

  perform circle.lock_points(v_link.game_id,p_character,v_link.owner_id);
  -- Revalidate after waiting for concurrent seat approval or link rotation.
  perform public.companion_link(p_token);
  v_san:=(circle.stats(v_link.game_id,p_character)->>'san')::int;
  v_units := public.companion_d10();
  v_tens := public.companion_d10();
  v_result := case when v_tens = 0 and v_units = 0 then 100 else v_tens * 10 + v_units end;
  v_level := case
    when v_result <= v_san / 5 then 'extreme'
    when v_result <= v_san / 2 then 'hard'
    when v_result <= v_san then 'regular'
    else 'failure'
  end;
  v_formula := upper(case when v_level = 'failure' then p_loss_fail else p_loss_ok end);
  v_loss := public.companion_roll_loss(v_formula);
  v_to := greatest(0, v_san - v_loss);

  perform circle.set_points(v_link.game_id,p_character,v_link.owner_id,'phone',
    jsonb_build_object('san',v_san), jsonb_build_object('san',v_to));

  insert into public.game_rolls (game_id, owner_id, character_id, kind, subject, target, net, dice, result, level, effect)
  values (v_link.game_id, v_link.owner_id, p_character, 'check', 'san', v_san, 0,
          jsonb_build_object('tens', jsonb_build_array(v_tens), 'units', v_units), v_result, v_level,
          jsonb_build_object('field', 'san', 'delta', v_to - v_san, 'from', v_san, 'to', v_to, 'formula', v_formula))
  returning * into v_row;
  perform public.companion_roll_prune(v_link.game_id);

  return public.companion_roll_json(v_row);
end;
$$;

-- Progress autosaves may run before or after a check. They must never write
-- an old SAN over the authoritative row, or revert a reviewed development.
create function public.save_play_progress(p_character uuid,p_before jsonb,p_progress jsonb,p_game uuid default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare previous jsonb; next_progress jsonb; live_san integer;
begin
  if jsonb_typeof(p_progress) is distinct from 'object' then raise exception 'bad_value'; end if;
  if p_game is not null then
    -- First-time sheets may already have a live SAN value from a phone.
    -- Take the same game lock before creating progression for the first time.
    perform 1 from public.games where owner_id=auth.uid() and id=p_game for update;
    if not found then raise exception 'missing_game'; end if;
    select san into live_san from public.game_points where game_id=p_game and character_id=p_character;
  end if;
  select coalesce(data->'progress','{}'::jsonb) into previous from public.characters
    where id=p_character and owner_id=auth.uid() for update;
  if not found then raise exception 'not_found'; end if;
  next_progress:=(p_progress-'san')||case
    when previous ? 'san' then jsonb_build_object('san',previous->'san')
    when live_san is not null then jsonb_build_object('san',live_san)
    else '{}'::jsonb end;
  if next_progress=previous then return; end if;
  if previous-'san' is distinct from coalesce(nullif(p_before,'null'::jsonb),'{}'::jsonb)-'san'
    then raise exception 'sheet_changed'; end if;
  update public.characters set data=jsonb_set(data,'{progress}',next_progress) where id=p_character;
end $$;

create or replace function circle.apply_cost(s circle.sessions, cid uuid, field text, amount int, expected text default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  stats jsonb;
  before_value int;
  after_value int;
begin
  if field is null or field not in ('pv','pm','san','chance') or amount is null then raise exception 'invalid_cost'; end if;
  perform circle.lock_points(s.game_id,cid,s.owner_id);
  stats := circle.stats(s.game_id,cid);
  if expected is not null and expected<>stats->>'version' then raise exception 'points_changed'; end if;
  before_value := (stats->>field)::int;
  if field='chance' and before_value < amount then raise exception 'not_enough_luck'; end if;
  after_value := greatest(0,before_value-amount);
  perform circle.set_points(s.game_id,cid,s.owner_id,'phone',
    jsonb_build_object(field,before_value),jsonb_build_object(field,after_value));
  return jsonb_build_object('field',field,'from',before_value,'to',after_value);
end $$;

revoke all on function circle.lock_points(uuid,uuid,uuid),circle.set_points(uuid,uuid,uuid,text,jsonb,jsonb),
  public.companion_set_point(text,uuid,text,integer,integer),public.save_keeper_points(uuid,uuid,jsonb,jsonb),
  public.save_play_progress(uuid,jsonb,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.companion_set_point(text,uuid,text,integer,integer) to anon,authenticated;
grant execute on function public.save_keeper_points(uuid,uuid,jsonb,jsonb),public.save_play_progress(uuid,jsonb,jsonb,uuid) to authenticated;

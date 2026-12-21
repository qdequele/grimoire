-- SAN recovery and its correction are an atomic change to this investigation
-- and the ongoing sheet. Never rewrite the historical checkpoint.
alter table circle.development add column live_before integer, add column san_updated timestamptz;

create or replace function circle.develop(actor uuid,d jsonb) returns void language plpgsql set search_path = '' as $$
declare
  s circle.sessions;
  sheet public.characters;
  checkpoint jsonb;
  live jsonb;
  previous_san int;
  applied_at timestamptz;
  expected text;
  next_sheet jsonb;
  progress jsonb;
  lasting jsonb;
  wound jsonb;
  change_id uuid:=gen_random_uuid();
  before_change circle.development;
  action text:=d->>'kind';
  n integer;
  label text:=btrim(d->>'label');
  stamp bigint:=floor(extract(epoch from now())*1000);
begin
  select * into s from circle.sessions where owner_id=actor and id=(d->>'session')::uuid and ended_at is not null;
  if not found or not exists(select from jsonb_array_elements(s.checkpoint->'seats') a
    where a->>'character'=d->>'character') then raise exception 'missing_history'; end if;
  -- Opening another evening and publishing recovery must agree on one order.
  perform 1 from public.games where id=s.game_id and owner_id=actor for update;
  perform 1 from public.game_points where game_id=s.game_id and character_id=(d->>'character')::uuid for update;
  select * into sheet from public.characters where id=(d->>'character')::uuid and owner_id=actor for update;
  if not found or (d->>'updated')::timestamptz is distinct from sheet.updated_at then raise exception 'sheet_changed'; end if;
  progress:=case when jsonb_typeof(sheet.data->'progress')='object' then sheet.data->'progress' else '{}'::jsonb end;
  lasting:=case when jsonb_typeof(sheet.data->'continuity')='array' then sheet.data->'continuity' else '[]'::jsonb end;
  if action='correction' then
    select * into before_change from circle.development where session_id=s.id and id=(d->>'reverses')::uuid
      and character_id=sheet.id and kind<>'correction' for update;
    if not found or sheet.data is distinct from before_change.after_sheet then raise exception 'sheet_changed'; end if;
    next_sheet:=before_change.before_sheet;
  else
    if action in ('san','skill') then
      n:=(d->>'value')::int;
      if n is null or n not between 0 and 99 then raise exception 'invalid_value'; end if;
      if action='san' then progress:=progress||jsonb_build_object('san',n);
      else
        if label is null or length(label) not between 1 and 90 or label ~ '[<>&"[:cntrl:]]'
            or label in ('constructor','prototype','__proto__') then raise exception 'invalid_skill'; end if;
        progress:=progress||jsonb_build_object('skills',coalesce(progress->'skills','{}'::jsonb)||jsonb_build_object(label,n),
          'checks',case when jsonb_typeof(progress->'checks')='array' then (progress->'checks')-label else '[]'::jsonb end);
      end if;
    end if;
    if action in ('wound','possession','bond') then
      lasting:=lasting||jsonb_build_array(jsonb_build_object('kind',action,'id',change_id,'label',label));
    elsif action='recovery' then
      select x into wound from jsonb_array_elements(lasting) x where x->>'kind'='wound' and x->>'id'=d->>'wound';
      if not found then raise exception 'missing_wound'; end if;
      select coalesce(jsonb_agg(x),'[]'::jsonb) into lasting from jsonb_array_elements(lasting) x
        where x->>'id' is distinct from d->>'wound';
      label:=wound->>'label';
    end if;
    progress:=progress||jsonb_build_object('hist',jsonb_build_array(jsonb_build_object('at',stamp,
      'txt',concat_ws(' · ',case action when 'recovery' then '✓' when 'wound' then '+' end,label,n::text))) || coalesce(progress->'hist','[]'::jsonb));
    next_sheet:=jsonb_set(sheet.data,'{progress}',progress);
    if action in ('wound','possession','bond','recovery') then
      next_sheet:=jsonb_set(next_sheet,'{continuity}',lasting);
    end if;
  end if;
  if action='san' or before_change.kind='san' then
    if exists(select from circle.sessions later where later.game_id=s.game_id and later.created_at>s.created_at)
      then raise exception 'later_session'; end if;
    select a->'stats' into checkpoint from jsonb_array_elements(s.checkpoint->'seats') a
      where a->>'character'=sheet.id::text;
    live:=circle.stats(s.game_id,sheet.id);
    -- Older clients may only apply against the original checkpoint (or our
    -- last accepted change). Newer ones also send the reviewed live version.
    select x.san_updated::text into expected from circle.development x
      where x.session_id=s.id and x.character_id=sheet.id and x.san_updated is not null
      order by x.recorded desc limit 1;
    expected:=coalesce(d->>'pointsVersion',expected,checkpoint->>'version');
    if nullif(expected,'sheet')::timestamptz is distinct from nullif(live->>'version','sheet')::timestamptz
      then raise exception 'points_changed'; end if;
    previous_san:=(live->>'san')::int;
    if action='correction' then
      -- A sheet without progression can still have taken damage at the table.
      n:=coalesce(before_change.live_before,(checkpoint->>'san')::int);
      if public.companion_sheet_int(next_sheet#>'{progress,san}',public.companion_sheet_int(next_sheet->'san',50))<>n then
        next_sheet:=jsonb_set(next_sheet,'{progress}',
          (case when jsonb_typeof(next_sheet->'progress')='object' then next_sheet->'progress' else '{}'::jsonb end)
          ||jsonb_build_object('san',n));
      end if;
    end if;
    -- If this is the first live edit, retain pending skill checks from the sheet.
    -- An existing row keeps its own checks and other points.
    insert into public.game_points(game_id,character_id,owner_id,pv,san,chance,pm,checks,source)
      values(s.game_id,sheet.id,actor,(live->>'pv')::int,n,(live->>'chance')::int,(live->>'pm')::int,
        array(select item #>> '{}' from jsonb_array_elements(circle.safe_list(next_sheet#>'{progress,checks}')) item
          where jsonb_typeof(item)='string'),'phone')
      on conflict(game_id,character_id) do update set san=excluded.san,source='phone'
      returning updated_at into applied_at;
  end if;
  insert into circle.development(id,session_id,character_id,kind,label,before_sheet,after_sheet,reverses,live_before,san_updated)
    values(change_id,s.id,sheet.id,action,label,sheet.data,next_sheet,before_change.id,previous_san,applied_at);
  update public.characters set data=next_sheet where id=sheet.id;
end $$;

-- Repair an already approved recovery only if the points row is still exactly
-- the one saved at close, the sheet agrees and no later evening was opened.
do $$
declare r record; stamp timestamptz;
begin
  for r in
    select distinct on (s.game_id,d.character_id) d.id,s.game_id,d.character_id,
      (a#>>'{stats,san}')::int prior,(d.after_sheet#>>'{progress,san}')::int approved
    from circle.sessions s join circle.development d on d.session_id=s.id and d.kind='san'
    join public.characters c on c.id=d.character_id and c.owner_id=s.owner_id
    join public.game_points p on p.game_id=s.game_id and p.character_id=c.id
    cross join lateral jsonb_array_elements(s.checkpoint->'seats') a
    where a->>'character'=d.character_id::text and c.data#>'{progress,san}'=d.after_sheet#>'{progress,san}'
      and nullif(a#>>'{stats,version}','sheet')::timestamptz=p.updated_at
      and not exists(select from circle.development correction where correction.reverses=d.id)
      and not exists(select from circle.sessions later where later.game_id=s.game_id and later.created_at>s.created_at)
    order by s.game_id,d.character_id,d.recorded desc
  loop
    update public.game_points set san=r.approved,source='phone' where game_id=r.game_id and character_id=r.character_id
      returning updated_at into stamp;
    update circle.development set live_before=r.prior,san_updated=stamp where id=r.id;
  end loop;
end $$;

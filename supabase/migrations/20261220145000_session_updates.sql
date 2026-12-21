-- Cursor and section revisions are computed after audience projection, including
-- temporary pointer/cue expiry. A cursor can only omit bytes, never grant access.
-- Each response replaces the client's view except for explicitly retained keys.
create function public.session_updates(p_identity jsonb,p_since jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  token text;
  name text;
  digest text;
  versions jsonb:='{}';
  retained text[]:='{}';
  timing jsonb;
begin
  if octet_length(p_identity::text)>512 or octet_length(p_since::text)>4096 then raise exception 'invalid_cursor'; end if;
  if p_identity ? 'display' then
    snapshot:=public.watch_table((p_identity->>'display')::uuid);
  elsif p_identity ? 'game' then
    snapshot:=public.keeper_session((p_identity->>'game')::uuid);
  else
    snapshot:=public.seat_session((p_identity->>'code')::uuid,(p_identity->>'device')::uuid);
  end if;
  if snapshot is null or snapshot='null'::jsonb then return null; end if;
  timing:=jsonb_build_object('elapsed',snapshot->'elapsed','serverNow',snapshot->'serverNow');
  token:=coalesce(nullif(snapshot->>'cursor','closed'),
    encode(extensions.digest((snapshot-'elapsed'-'serverNow')::text,'sha256'),'hex'));
  if token=p_since->>'cursor' then
    return jsonb_build_object('same',true,'view',timing,'cursor',token);
  end if;
  foreach name in array array['seats','party','sheet','stage','cards','checks','documents','pictures','discoveries',
    'items','tableRolls','journal','checkpoint'] loop
    if not snapshot ? name then continue; end if;
    digest:=encode(extensions.digest((snapshot->name)::text,'sha256'),'hex');
    versions:=versions||jsonb_build_object(name,digest);
    if digest=p_since->'versions'->>name then
      retained:=array_append(retained,name);
      snapshot:=snapshot-name;
    end if;
  end loop;
  return jsonb_build_object('view',snapshot,'cursor',token,'versions',versions,'retain',retained);
end $$;
revoke all on function public.session_updates(jsonb,jsonb) from public;
grant execute on function public.session_updates(jsonb,jsonb) to anon,authenticated;

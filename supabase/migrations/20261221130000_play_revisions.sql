-- One row lock and one revision across ordinary saves, reviewed fieldwork and
-- edition switches. Link rotation, realtime hints and a newly joining player
-- do not invalidate play. The existing party merge remains in force.
drop function if exists public.save_game_state(uuid,jsonb,uuid[]);
create function public.save_game_state(p_game uuid,p_state jsonb,p_removed uuid[],p_op uuid default null)
returns integer
language plpgsql security invoker set search_path = '' as $$
declare present jsonb; revision integer;
begin
  if jsonb_typeof(p_state) is distinct from 'object' then raise exception 'bad_value'; end if;
  select state into present from public.games where id=p_game and owner_id=auth.uid() for update;
  if not found then raise exception 'missing_game'; end if;
  revision:=coalesce((present->>'playRevision')::int,0);
  if p_op is not null and present->>'saveOp'=p_op::text then return revision; end if;
  if coalesce((p_state->>'playRevision')::int,0)<>revision then raise exception 'game_changed'; end if;
  revision:=revision+1;
  update public.games g
  set state = jsonb_set(
    p_state || jsonb_build_object('playRevision',revision,'saveOp',p_op,'serverSavedAt', floor(extract(epoch from clock_timestamp()) * 1000)),
    '{party}',
    (case when jsonb_typeof(p_state -> 'party') = 'array' then p_state -> 'party' else '[]'::jsonb end)
    || coalesce((
      select jsonb_agg(m.member order by m.pos)
      from jsonb_array_elements(
        case when jsonb_typeof(g.state -> 'party') = 'array' then g.state -> 'party' else '[]'::jsonb end
      ) with ordinality as m(member, pos)
      where not exists (
          select 1 from jsonb_array_elements(
            case when jsonb_typeof(p_state -> 'party') = 'array' then p_state -> 'party' else '[]'::jsonb end
          ) as e(member)
          where e.member ->> 'characterId' = m.member ->> 'characterId'
        )
        and (m.member ->> 'characterId') <> all (coalesce(p_removed, '{}')::text[])
    ), '[]'::jsonb),
    true)
  where g.id = p_game;
  return revision;
end $$;
revoke all on function public.save_game_state(uuid,jsonb,uuid[],uuid) from public,anon;
grant execute on function public.save_game_state(uuid,jsonb,uuid[],uuid) to authenticated;

create or replace function circle.set_scene(state jsonb,story text,scene text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  result jsonb:=(state-'saveOp')||jsonb_build_object('scene',scene,'playRevision',coalesce((state->>'playRevision')::int,0)+1);
  legacy jsonb:=state->'legacy';
  scenarios jsonb;
  play jsonb;
begin
  if jsonb_typeof(legacy)='object' then
    scenarios:=coalesce(legacy->'scen','{}'::jsonb);
    play:=coalesce(scenarios->story,'{}'::jsonb)||jsonb_build_object('scene',scene,'mode','scene');
    if jsonb_typeof(play->'groups')='array' then
      play:=jsonb_set(play,'{groups}',coalesce((select jsonb_agg(case when g->>'id'=play->>'active'
          then g||jsonb_build_object('scene',scene) else g end order by pos)
        from jsonb_array_elements(play->'groups') with ordinality as groups(g,pos)),'[]'::jsonb));
    end if;
    scenarios:=jsonb_set(scenarios,array[story],play);
    result:=jsonb_set(result,'{legacy}',legacy||jsonb_build_object('scen',scenarios,
      'savedAt',floor(extract(epoch from clock_timestamp())*1000)));
  end if;
  return result;
end $$;

-- Older accounts can have a field decision and no engine snapshot at all.
-- A stale unversioned browser copy cannot be allowed to mask that decision.
update public.games g set state=state||jsonb_build_object('playRevision',1)
  where not (state ? 'playRevision') and exists (
    select from circle.field_notes n where n.game_id=g.id and n.kind='scene' and n.body=g.state->>'scene'
  );

create or replace function public.adopt_edition(p_game uuid,p_version text default null,p_replace jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games; e circle.game_editions; st public.stories;
  removed text[]; options text[]; new_scene text;
  comparison text; done jsonb; legacy_done jsonb; story text;
begin
  select * into g from public.games where owner_id=auth.uid() and id=p_game for update;
  if not found or g.finished_at is not null then raise exception 'missing_game'; end if;
  select * into st from public.stories where id=g.story_id and (owner_id=g.owner_id or visibility='marketplace') for share;
  if not found then raise exception 'missing_story'; end if;
  select * into e from circle.game_editions where game_id=g.id;
  story:=st.content#>>'{meta,id}';
  if story is null or (e.content is not null and e.content#>>'{meta,id}' is distinct from story)
    then raise exception 'incompatible_story'; end if;
  options:=array(select z->>'id' from jsonb_array_elements(st.content->'acts') a
    cross join lateral jsonb_array_elements(a->'scenes') z where nullif(z->>'id','') is not null);
  removed:=array(select distinct k from (
    select z->>'id' k from jsonb_array_elements(e.content->'acts') a cross join lateral jsonb_array_elements(a->'scenes') z
    union all select g.state->>'scene'
    union all select jsonb_array_elements_text(g.state->'done')
    union all select grp->>'scene' from jsonb_array_elements(circle.safe_list(g.state#>array['legacy','scen',story,'groups'])) grp
  ) old where k is not null and k<>all(options) order by k);
  comparison:=encode(extensions.digest(g.state::text||coalesce(e.content::text,'')||st.content::text||
    coalesce(st.pack_revision::text,'')||coalesce(e.pack_revision::text,''),'sha256'),'hex');
  if p_version is null then
    return jsonb_build_object('version',comparison,'removed',removed,'choices',options,'title',st.title,
      'available',e.game_id is null or e.content is distinct from st.content or e.pack_revision is distinct from st.pack_revision);
  end if;
  if p_version<>comparison then raise exception 'game_changed'; end if;
  if exists(select from unnest(removed) k where (p_replace->>k) is null or (p_replace->>k)<>all(options))
    or exists(select from jsonb_object_keys(p_replace) k where k<>all(removed)) then raise exception 'invalid_replacement'; end if;
  new_scene:=coalesce(p_replace->>(g.state->>'scene'),g.state->>'scene',options[1]);
  if new_scene is null or new_scene<>all(options) then raise exception 'invalid_scene'; end if;
  select coalesce(jsonb_agg(distinct coalesce(p_replace->>k,k)),'[]'::jsonb) into done
    from jsonb_array_elements_text(g.state->'done') k;
  g.state:=circle.set_scene(g.state,story,new_scene)||jsonb_build_object('done',done);
  if jsonb_typeof(g.state#>array['legacy','scen',story,'done'])='object' then
    select coalesce(jsonb_object_agg(coalesce(p_replace->>key,key),value),'{}'::jsonb) into legacy_done
      from jsonb_each(g.state#>array['legacy','scen',story,'done']);
    g.state:=jsonb_set(g.state,array['legacy','scen',story,'done'],legacy_done);
  end if;
  if jsonb_typeof(g.state#>array['legacy','scen',story,'groups'])='array' then
    g.state:=jsonb_set(g.state,array['legacy','scen',story,'groups'],coalesce((
      select jsonb_agg(case when p_replace ? (grp->>'scene') then grp||jsonb_build_object('scene',p_replace->(grp->>'scene'))
        else grp end order by pos)
      from jsonb_array_elements(g.state#>array['legacy','scen',story,'groups']) with ordinality as x(grp,pos)),'[]'::jsonb));
  end if;
  update public.games set state=g.state where id=g.id;
  insert into circle.game_editions(game_id,story_id,content,owner_id,pack_revision,pack_files)
    values(g.id,st.id,st.content,st.owner_id,st.pack_revision,st.pack_files)
    on conflict(game_id) do update set content=excluded.content,owner_id=excluded.owner_id,
      story_id=excluded.story_id,pack_revision=excluded.pack_revision,pack_files=excluded.pack_files;
  return jsonb_build_object('scene',new_scene);
end $$;

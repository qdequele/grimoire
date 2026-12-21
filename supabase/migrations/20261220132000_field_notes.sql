-- Offline writes have a deliberately small vocabulary. Only an authenticated
-- Keeper can append to the private journal, and applying a scene is opt-in.
create table circle.field_notes (
  game_id uuid not null references public.games on delete cascade,
  id uuid not null,
  recorded timestamptz not null,
  kind text not null check (kind in ('scene','roll','note')),
  body text not null check (char_length(btrim(body)) between 1 and 4000),
  position bigint generated always as identity,
  primary key(game_id,id)
);
alter table circle.field_notes enable row level security;
create index field_history on circle.field_notes(game_id,position);

create function circle.set_scene(state jsonb,story text,scene text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  result jsonb:=jsonb_set(state,'{scene}',to_jsonb(scene));
  legacy jsonb:=state->'legacy';
  scenarios jsonb;
begin
  if jsonb_typeof(legacy)='object' then
    scenarios:=coalesce(legacy->'scen','{}'::jsonb);
    scenarios:=jsonb_set(scenarios,array[story],coalesce(scenarios->story,'{}'::jsonb)||jsonb_build_object('scene',scene));
    result:=jsonb_set(result,'{legacy}',legacy||jsonb_build_object('scen',scenarios,
      'savedAt',floor(extract(epoch from clock_timestamp())*1000)));
  end if;
  return result;
end $$;

create function circle.field_status(g public.games) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  kit jsonb;
begin
  select jsonb_build_object(
    'scene',g.state->>'scene','edition',e.pack_revision,'pinned',e.game_id is not null,
    'notes',coalesce((select draft->'notes' from public.keeper_preparations where game_id=g.id),'{}'::jsonb),
    'memo',(select checkpoint->>'memo' from circle.sessions where game_id=g.id and ended_at is not null order by ended_at desc limit 1),
    'party',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'occupation',c.data->>'occupation',
        'skills',c.data->'skills','improved',circle.improvements(c.data),'continuity',c.data->'continuity',
        'points',circle.stats(g.id,c.id)) order by c.id)
        from public.characters c where c.id in (select public.companion_party(g.id)) and c.owner_id=g.owner_id),'[]'::jsonb),
    'shared',coalesce((select jsonb_agg(jsonb_build_object('title',c.title,'body',c.body) order by c.sent_at)
      from circle.cards c where c.session_id=(select id from circle.sessions where game_id=g.id order by created_at desc limit 1)
        and c.recipient is null and not c.removed),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(jsonb_build_object('id',n.id,'kind',n.kind,'body',n.body,'at',n.recorded)
        order by n.position) from circle.field_notes n where n.game_id=g.id),'[]'::jsonb)
  ) into kit from (select 1) base left join circle.game_editions e on e.game_id=g.id;
  return kit||jsonb_build_object('version',encode(extensions.digest(kit::text||g.state::text||
    coalesce((select content::text from circle.game_editions where game_id=g.id),''),'sha256'),'hex'));
end $$;

create function public.fieldwork(p_game uuid,p_action text default 'get',p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  g public.games;
  status jsonb;
  item jsonb;
  pack jsonb;
  choice text;
  added boolean:=false;
begin
  select * into g from public.games where owner_id=auth.uid() and id=p_game for update;
  if not found then raise exception 'missing_game'; end if;
  status:=circle.field_status(g);
  if p_action='get' then return status; end if;
  if p_action<>'import' or jsonb_typeof(p_data->'events') is distinct from 'array'
    or jsonb_array_length(p_data->'events') not between 1 and 500 or octet_length(p_data::text)>2000000
    then raise exception 'invalid_action'; end if;
  for item in select value from jsonb_array_elements(p_data->'events') loop
    insert into circle.field_notes(game_id,id,recorded,kind,body)
      values(g.id,(item->>'id')::uuid,(item->>'at')::timestamptz,item->>'kind',item->>'body') on conflict do nothing;
    if found then
      added:=true;
      if item->>'kind'='scene' then choice:=item->>'body'; end if;
    elsif not exists(select from circle.field_notes n where n.game_id=g.id and n.id=(item->>'id')::uuid
          and n.body=item->>'body' and n.kind=item->>'kind' and n.recorded=(item->>'at')::timestamptz) then
      raise exception 'operation_changed';
    end if;
  end loop;
  if not added then return status; end if;
  if p_data->>'version' is distinct from status->>'version' then raise exception 'game_changed'; end if;
  if choice is not null and (p_data->>'adopt')::boolean is true then
    select content into pack from circle.game_editions where game_id=g.id;
    if g.finished_at is not null or not exists(select from jsonb_array_elements(pack->'acts') a
      cross join lateral jsonb_array_elements(a->'scenes') z where z->>'id'=choice) then raise exception 'invalid_scene'; end if;
    update public.games set state=circle.set_scene(state,pack#>>'{meta,id}',choice)
      where id=g.id returning * into g;
  end if;
  return circle.field_status(g);
end $$;
revoke all on function public.fieldwork(uuid,text,jsonb) from public,anon;
grant execute on function public.fieldwork(uuid,text,jsonb) to authenticated;

-- Other sessions remain on their pinned content until the Keeper supplies
-- replacements for every removed scene and confirms this exact comparison.
create function public.adopt_edition(p_game uuid,p_version text default null,p_replace jsonb default '{}') returns jsonb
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
  update public.games set state=g.state where id=g.id;
  insert into circle.game_editions(game_id,story_id,content,owner_id,pack_revision,pack_files)
    values(g.id,st.id,st.content,st.owner_id,st.pack_revision,st.pack_files)
    on conflict(game_id) do update set content=excluded.content,owner_id=excluded.owner_id,
      story_id=excluded.story_id,pack_revision=excluded.pack_revision,pack_files=excluded.pack_files;
  return jsonb_build_object('scene',new_scene);
end $$;
revoke all on function public.adopt_edition(uuid,text,jsonb) from public,anon;
grant execute on function public.adopt_edition(uuid,text,jsonb) to authenticated;
revoke all on all functions in schema circle from public,anon,authenticated;

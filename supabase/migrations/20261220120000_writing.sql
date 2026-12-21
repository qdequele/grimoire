-- Mutable, private manuscripts. Only explicitly committed editions change the
-- playable library. Origin comes from the creation path, never a pack tag.
create table circle.manuscripts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles on delete cascade,
  target uuid not null unique default gen_random_uuid(),
  story_id uuid unique references public.stories on delete cascade,
  origin text not null check(origin in ('original','existing','community')),
  provenance jsonb not null,
  body jsonb not null check(jsonb_typeof(body)='object' and octet_length(body::text)<=4194304),
  base_updated_at timestamptz,
  pack_revision uuid,
  pack_files text[] not null default '{}',
  version int not null default 1,
  updated_at timestamptz not null default now(),
  check(story_id is null or target=story_id)
);
create function circle.capture_source() returns trigger language plpgsql set search_path = '' as $$
begin
  new.provenance:=jsonb_strip_nulls(jsonb_build_object('origin',new.origin,'source',new.body#>>'{meta,source}',
    'author',new.body#>>'{meta,author}','license',new.body#>>'{meta,license}'));
  return new;
end $$;
create trigger record_origin before insert on circle.manuscripts for each row execute function circle.capture_source();
create index manuscripts_owner on circle.manuscripts(owner_id,updated_at desc);
create table circle.editions (
  id uuid primary key,
  manuscript_id uuid not null references circle.manuscripts on delete cascade,
  num int not null,
  body jsonb not null,
  pack_files text[] not null,
  created_at timestamptz not null default now(),
  unique(manuscript_id,num)
);
create table circle.game_editions (
  game_id uuid primary key references public.games on delete cascade,
  story_id uuid not null references public.stories on delete cascade,
  content jsonb not null,
  owner_id uuid references public.profiles on delete cascade,
  pack_revision uuid,
  pack_files text[] not null
);
alter table circle.manuscripts enable row level security;
alter table circle.editions enable row level security;
alter table circle.game_editions enable row level security;

-- Pin both the JSON and its folder, outside the mutable engine save. Games
-- created before this migration keep resolving their existing story.
create function circle.pin_game() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into circle.game_editions(game_id,story_id,content,owner_id,pack_revision,pack_files)
    select new.id,s.id,s.content,s.owner_id,s.pack_revision,s.pack_files from public.stories s
    where s.id=new.story_id and (s.owner_id=new.owner_id or visibility='marketplace');
  return new;
end $$;
create trigger pin_game after insert on public.games for each row execute function circle.pin_game();

create or replace function circle.story_title(game uuid) returns text language sql stable set search_path = '' as $$
  select coalesce(e.content#>>'{meta,title}',st.title) from public.games g join public.stories st on st.id=g.story_id
    left join circle.game_editions e on e.game_id=g.id and e.story_id=g.story_id where g.id=game;
$$;

-- The home screen needs titles and headcounts only. Large story packs and
-- saved game state stay on the game route, and older games retain their title.
create function public.active_games()
returns table(id uuid,title text,updated_at timestamptz,investigators integer)
language sql stable security definer set search_path = '' as $$
  select g.id,circle.story_title(g.id),g.updated_at,
    case when jsonb_typeof(g.state->'party')='array' then jsonb_array_length(g.state->'party') else 0 end
    from public.games g where g.owner_id=auth.uid() and g.finished_at is null order by g.updated_at desc;
$$;
revoke all on function public.active_games() from public,anon;
grant execute on function public.active_games() to authenticated;

create function public.game_edition(p_game uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(e)-'game_id'-'story_id') || jsonb_build_object('id',e.story_id)
    from circle.game_editions e join public.games g on g.id=e.game_id and g.story_id=e.story_id
    where g.id=p_game and g.owner_id=auth.uid() and (e.owner_id=g.owner_id or e.owner_id is null);
$$;
revoke all on function public.game_edition(uuid) from public,anon;
grant execute on function public.game_edition(uuid) to authenticated;

-- Keep assets used by any live game, saved draft, revision or public display.
create or replace function public.referenced_pack_paths(p_folder text)
returns text[] language sql stable security definer set search_path = '' as $$
  with folders as (
    select st.id,st.pack_revision rev,st.pack_files files from public.stories st where st.owner_id=auth.uid()
    union all
    select m.target as id,m.pack_revision rev,m.pack_files files from circle.manuscripts m where m.owner_id=auth.uid()
    union all
    select m.target,e.id,e.pack_files from circle.editions e join circle.manuscripts m on e.manuscript_id=m.id
      where m.owner_id=auth.uid()
    union all
    select e.story_id,e.pack_revision,e.pack_files from circle.game_editions e join public.games g on g.id=e.game_id
      where g.owner_id=auth.uid() and e.owner_id=auth.uid()
  )
  select coalesce(array_agg(distinct path),'{}'::text[]) from (
    select image->>'path' as path from public.game_documents where owner_id=auth.uid()
    union all select screen #>> '{scene,image,path}' from public.games where owner_id=auth.uid()
    union all select screen #>> '{handout,image,path}' from public.games where owner_id=auth.uid()
    union all select a.path from circle.attachments a join circle.cards c on c.id=a.card_id
      join circle.sessions s on s.id=c.session_id where s.owner_id=auth.uid() and not c.removed
    -- An edition lookup protects one folder. A story-root lookup also
    -- enumerates the private draft, historical and pinned subfolders.
    union all select concat_ws('/',auth.uid()::text,f.id::text,f.rev::text,x) from folders f
      cross join lateral unnest(array_append(f.files,'story.json')) as x
      where p_folder in (concat_ws('/',auth.uid()::text,f.id::text),concat_ws('/',auth.uid()::text,f.id::text,f.rev::text))
  ) refs where starts_with(path,p_folder||'/');
$$;

create function circle.describe_draft(m circle.manuscripts) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(m) || jsonb_build_object('editions',coalesce((
    select jsonb_agg(jsonb_build_object('id',e.id,'num',e.num,'title',e.body#>>'{meta,title}','created',e.created_at)
        order by e.num desc) from circle.editions e where e.manuscript_id=m.id),'[]'::jsonb));
$$;

create function public.workshop(p_action text, p_data jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid:=auth.uid();
  m circle.manuscripts;
  st public.stories;
  ed circle.editions;
  payload jsonb;
  rev uuid;
  folder text;
  seq integer;
  files text[];
begin
  if actor is null then raise exception 'sign_in'; end if;
  if p_action='list' then
    return coalesce((select jsonb_agg(jsonb_build_object('id',id,'title',body#>>'{meta,title}',
      'updated',updated_at,'origin',origin,'story',story_id) order by updated_at desc)
      from circle.manuscripts where owner_id=actor),'[]'::jsonb);
  elsif p_action='example' then
    -- A practice copy stays private even after extensive edits or export.
    payload:=p_data->'body';
    if payload->>'format' is distinct from 'grimoire-story/1' or jsonb_typeof(payload->'acts') is distinct from 'array'
      or jsonb_typeof(payload->'meta') is distinct from 'object' then raise exception 'invalid_pack'; end if;
    insert into circle.manuscripts(id,owner_id,origin,body)
      values((p_data->>'id')::uuid,actor,'existing',
        jsonb_set(payload,'{meta}',(payload->'meta')||jsonb_build_object('id','example-'||gen_random_uuid()::text,
          'source','Grimoire / Last Train'))) on conflict(id) do nothing;
  elsif p_action='new' then
    -- Blank work always starts here. Neither a copied pack nor editable
    -- metadata can acquire an original-work flag.
    insert into circle.manuscripts(id,owner_id,origin,body)
      values((p_data->>'id')::uuid,actor,'original',jsonb_build_object('format','grimoire-story/1',
        'meta',jsonb_build_object('title',left(p_data->>'title',140),'lang',case when p_data->>'lang'='en' then 'en' else 'fr' end,
          'id','case-'||gen_random_uuid()::text),
        'acts',jsonb_build_array(jsonb_build_object('id','act-one','title',left(p_data->>'act',100),
          'scenes',jsonb_build_array(jsonb_build_object('id','opening','title',left(p_data->>'scene',100)))))))
      on conflict (id) do nothing;
  elsif p_action='edit' then
    select * into st from public.stories where id=(p_data->>'story')::uuid and owner_id=actor and visibility='private' for share;
    if not found then raise exception 'missing_story'; end if;
    insert into circle.manuscripts(owner_id,origin,body,story_id,target,pack_revision,pack_files,base_updated_at)
      values(actor,'existing',st.content,st.id,st.id,st.pack_revision,st.pack_files,st.updated_at)
      on conflict (story_id) do nothing;
    select * into m from circle.manuscripts where story_id=st.id and owner_id=actor;
    return circle.describe_draft(m);
  end if;
  select * into m from circle.manuscripts where owner_id=actor and id=(p_data->>'id')::uuid for update;
  if not found then raise exception 'missing_draft'; end if;
  if p_action in ('get','new','example') then return circle.describe_draft(m); end if;
  -- Read an immutable edition without restoring or changing the active working copy.
  if p_action in ('edition','rehearse') then
    if p_data->>'revision' is not null or p_action='edition' then
      select * into ed from circle.editions where manuscript_id=m.id and id=(p_data->>'revision')::uuid;
      if not found then raise exception 'missing_edition'; end if;
      m.body:=ed.body;
      m.pack_files:=ed.pack_files;
      m.pack_revision:=ed.id;
      if p_action='edition' then return circle.describe_draft(m); end if;
    elsif m.version is distinct from (p_data->>'version')::integer then
      raise exception 'draft_changed';
    end if;
    -- The preview is never a seat grant or a link. Match the text a Keeper
    -- can load into the live composer, without paths, IDs or interpretation.
    if p_data->>'role' is not null and p_data->>'audience'='seat' then
      select jsonb_build_object('title',left(r->>'title',150),
        'body',left(concat_ws(E'\n\n',nullif(r->>'connection',''),nullif(r->>'secret',''),nullif(r->>'goal','')),20000))
        into payload from jsonb_array_elements(m.body#>'{investigation,roles}') r where r->>'id'=p_data->>'role';
    elsif p_data->>'role' is null and p_data->>'audience' in ('seat','table') then
      select jsonb_strip_nulls(jsonb_build_object('title',left(h->>'title',150),'body',left(coalesce(h->>'text',''),20000),
        'template',(select p->>'style' from jsonb_array_elements(m.body#>'{investigation,props}') p
          where p->>'handout'=h->>'id' and p->>'style' in ('news','letter','report','telegram') limit 1)))
        into payload from jsonb_array_elements(m.body->'handouts') h where h->>'id'=p_data->>'handout';
    end if;
    if payload is null then raise exception 'invalid_preview'; end if;
    return payload;
  end if;
  if p_action='save' and m.body=p_data->'body' then return circle.describe_draft(m); end if;
  if p_action='media' and m.pack_revision=(p_data->>'revision')::uuid and m.pack_files @> array[p_data->>'path']
    then return circle.describe_draft(m); end if;
  if p_action='publish' and m.pack_revision=(p_data->>'revision')::uuid
    and exists(select from circle.editions where id=m.pack_revision and manuscript_id=m.id)
    then return circle.describe_draft(m); end if;
  if m.version is distinct from (p_data->>'version')::int then raise exception 'draft_changed'; end if;
  case p_action
    when 'save' then
      payload:=p_data->'body';
      if payload->>'format' is distinct from 'grimoire-story/1' or jsonb_typeof(payload->'acts') is distinct from 'array'
        or jsonb_typeof(payload->'meta') is distinct from 'object' then raise exception 'invalid_pack'; end if;
      update circle.manuscripts set body=payload where id=m.id;
    when 'restore' then
      select * into ed from circle.editions where id=(p_data->>'revision')::uuid and manuscript_id=m.id;
      if not found then raise exception 'missing_edition'; end if;
      update circle.manuscripts set body=ed.body,pack_files=ed.pack_files,pack_revision=ed.id where id=m.id;
    when 'media' then
      rev:=(p_data->>'revision')::uuid;
      folder:=actor::text||'/'||m.target::text||'/'||rev::text||'/';
      if rev is null or rev=m.pack_revision or exists(select from circle.editions where id=rev)
        or coalesce(p_data->>'path','') !~ '^images/[a-f0-9-]{36}\.(png|webp)$'
        or (p_data->>'path')=any(m.pack_files) then raise exception 'invalid_asset'; end if;
      files:=array_append(m.pack_files,p_data->>'path');
      if cardinality(files)>500 or exists(select from unnest(array_append(files,'story.json')) as f
        where f is null or not exists(select from storage.objects where bucket_id='story-packs' and name=folder||f))
        then raise exception 'missing_asset'; end if;
      update circle.manuscripts set pack_revision=rev,pack_files=files where id=m.id;
    when 'publish' then
      rev:=(p_data->>'revision')::uuid;
      folder:=actor::text||'/'||m.target::text||'/'||rev::text||'/';
      if rev is null or nullif(btrim(m.body#>>'{meta,title}'),'') is null
        or nullif(btrim(m.body#>>'{acts,0,scenes,0,id}'),'') is null then raise exception 'invalid_pack'; end if;
      files:=array(select jsonb_array_elements_text(p_data->'files'));
      if cardinality(files)>500 or exists(select from unnest(array_append(files,'story.json')) as f
        where f is null or f ~ '(^/|(^|/)\.\.(/|$))' or not exists(select from storage.objects
          where bucket_id='story-packs' and name=folder||f)) then raise exception 'missing_asset'; end if;
      if files is distinct from m.pack_files then raise exception 'manifest_changed'; end if;
      if m.story_id is null then
        insert into public.stories(id,owner_id,content,pack_revision,pack_files)
          values(m.target,actor,m.body,rev,files) returning * into st;
      else
        update public.stories set content=m.body,pack_revision=rev,pack_files=files
          where id=m.story_id and owner_id=actor and updated_at=m.base_updated_at returning * into st;
        if not found then raise exception 'source_changed'; end if;
      end if;
      select coalesce(max(num),0)+1 into seq from circle.editions where manuscript_id=m.id;
      insert into circle.editions(id,manuscript_id,num,body,pack_files) values(rev,m.id,seq,m.body,files);
      update circle.manuscripts set story_id=st.id,base_updated_at=st.updated_at,pack_revision=rev,pack_files=files where id=m.id;
    when 'discard' then
      if m.story_id is not null then raise exception 'published_draft'; end if;
      delete from circle.manuscripts where id=m.id;
      return 'null'::jsonb;
    else raise exception 'invalid_action';
  end case;
  update circle.manuscripts set version=version+1,updated_at=now() where id=m.id returning * into m;
  return circle.describe_draft(m);
end $$;
revoke all on function public.workshop(text,jsonb) from public,anon;
grant execute on function public.workshop(text,jsonb) to authenticated;
revoke all on all functions in schema circle from public,anon,authenticated;

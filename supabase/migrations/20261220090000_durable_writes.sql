-- A published pack points at a complete folder. Existing packs keep their original path.
alter table public.stories add column pack_revision uuid;

-- Only the import function may claim or finish a batch. Serialize on the import and
-- check the offset again under lock. A dead worker loses its lease after ten minutes.
alter table public.story_import_batches add column active boolean not null default false;
create unique index story_import_active on public.story_import_batches(import_id) where active;

create function public.claim_import_batch(p_owner uuid, p_import uuid, p_offset int, p_pages int)
returns uuid language plpgsql set search_path = '' as $$
declare b uuid;
begin
  perform 1 from public.story_imports where id=p_import and owner_id=p_owner and page_count=p_offset for update;
  if not found then return null; end if;
  update public.story_import_batches set active=false where import_id=p_import and active
    and created_at < now() - interval '10 minutes';
  if exists (select from public.story_import_batches where import_id=p_import and active) then return null; end if;
  insert into public.story_import_batches(owner_id,import_id,pages,active)
    values(p_owner,p_import,p_pages,true) returning id into b;
  update public.story_imports set status='running', error=null where id=p_import;
  return b;
end $$;

create function public.finish_import_batch(p_owner uuid, p_import uuid, p_batch uuid, p_offset int,
  p_content jsonb, p_draft jsonb, p_input int, p_output int)
returns uuid language plpgsql set search_path = '' as $$
declare s uuid; n int;
begin
  select story_id into strict s from public.story_imports
    where id=p_import and owner_id=p_owner and page_count=p_offset for update;
  update public.story_import_batches set saved=true, active=false
    where id=p_batch and owner_id=p_owner and import_id=p_import and active returning pages into strict n;
  if s is not null then
    update public.stories set content=p_content where id=s and owner_id=p_owner;
    if not found then raise exception 'missing story'; end if;
  elsif jsonb_array_length(p_content->'acts') > 0 then
    insert into public.stories(owner_id, visibility, content) values(p_owner,'private',p_content) returning id into s;
  end if;
  update public.story_imports set status='succeeded', draft=p_draft, story_id=s, page_count=p_offset+n,
    input_tokens=p_input, output_tokens=p_output, finished_at=now(), error=null where id=p_import;
  return s;
end $$;

-- Storage objects must be deleted through Storage's API. The scheduled job only needs paths.
create function public.expired_import_pages()
returns table(path text) language sql stable set search_path = '' as $$
  select name from storage.objects where bucket_id='import-pages'
    and created_at < now() - interval '1 hour' order by created_at limit 500
$$;

revoke execute on function public.claim_import_batch(uuid,uuid,int,int),
 public.finish_import_batch(uuid,uuid,uuid,int,jsonb,jsonb,int,int), public.expired_import_pages()
 from public, anon, authenticated;
grant execute on function public.claim_import_batch(uuid,uuid,int,int),
 public.finish_import_batch(uuid,uuid,uuid,int,jsonb,jsonb,int,int), public.expired_import_pages()
 to service_role;

-- Published screen and archive links can still refer to the previous folder.
-- RLS limits this lookup to the keeper's own games and documents.
create function public.referenced_pack_paths(p_folder text)
returns text[] language sql stable security invoker set search_path = '' as $$
  select coalesce(array_agg(distinct path), '{}'::text[]) from (
    select image->>'path' as path from public.game_documents
    union all select screen #>> '{scene,image,path}' from public.games
    union all select screen #>> '{handout,image,path}' from public.games
  ) refs where starts_with(path, p_folder || '/')
$$;
revoke execute on function public.referenced_pack_paths(text) from public, anon;
grant execute on function public.referenced_pack_paths(text) to authenticated;

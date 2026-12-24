-- Private originals. Handing out a card or revealing a room copies only the
-- existing player-facing data, never a reference to the keeper's collection.
create table public.keeper_creations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('map', 'item')),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 150000),
  revision integer not null default 1,
  check (coalesce(length(trim(case kind when 'map' then body->>'title' else body->>'name' end)),0) between 1 and 120)
);
create index keeper_creations_by_owner on public.keeper_creations(owner_id,kind);
alter table public.keeper_creations enable row level security;
revoke all on public.keeper_creations from public, anon, authenticated;
grant select, delete, insert(kind,body), update(body,revision) on public.keeper_creations to authenticated;
create policy keeper_private on public.keeper_creations for all to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

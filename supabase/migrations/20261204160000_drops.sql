-- ===========================================================================
-- MXT store — drops table
-- ===========================================================================
-- A drop is a named collection of products (e.g. "MXT First Edition").
-- Products reference a drop by name (products.drop_name). The drops table
-- lets the owner create a drop before assigning products to it.
-- ===========================================================================

create table if not exists public.drops (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

alter table public.drops enable row level security;

-- Drops are public read (catalog needs them).
drop policy if exists "drops are readable by everyone" on public.drops;
create policy "drops are readable by everyone"
  on public.drops
  for select
  to anon, authenticated
  using (true);

-- Public read (catalog may list drops).
grant select on public.drops to anon, authenticated;

-- Writes go through the service role only (owner desk).
revoke insert, update, delete on public.drops from anon, authenticated;

insert into public.drops (name)
values ('MXT First Edition')
on conflict (name) do nothing;

-- ===========================================================================
-- MXT store — migration 9
--
-- Two things, both caused by the same mistake: the first RLS pass assumed
-- "authenticated = the owner", which was true when nobody else had an account.
-- Customers now need an account to use the bag, so that assumption is a hole.
--
--   1. A real owner list, and policies that only let the owner write.
--   2. orders.user_id, so an order belongs to the account that placed it.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Who runs the shop
-- ---------------------------------------------------------------------------
create table if not exists public.owners (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

comment on table public.owners is
  'Accounts that may run the shop. Every other account is a customer.';

alter table public.owners enable row level security;

-- No browser policy at all: the shop's own key cannot read or write this list.
revoke all on public.owners from anon, authenticated;

-- Seed from the shop's own login. Change this line if the owner ever changes.
insert into public.owners (user_id)
select id from auth.users where lower(email) = lower('mxtbrand@gmail.com')
on conflict (user_id) do nothing;

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.owners where user_id = auth.uid());
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. An order belongs to the account that placed it
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists user_id uuid references auth.users (id) on delete set null;

create index if not exists orders_user_id_idx on public.orders (user_id, created_at desc);

comment on column public.orders.user_id is
  'The account that placed the order. Null for a guest checkout.';

-- ---------------------------------------------------------------------------
-- 3. Policies: the owner sees everything, a customer sees only their own
-- ---------------------------------------------------------------------------
drop policy if exists "orders_owner_all" on public.orders;
drop policy if exists "order_items_owner_all" on public.order_items;
drop policy if exists "products_owner_all" on public.products;
drop policy if exists "settings_owner_all" on public.settings;
drop policy if exists "email_signups_owner_read" on public.email_signups;

drop policy if exists "orders_owner_read" on public.orders;
create policy "orders_owner_read"
  on public.orders
  for select
  to authenticated
  using (public.is_owner());

drop policy if exists "orders_self_read" on public.orders;
create policy "orders_self_read"
  on public.orders
  for select
  to authenticated
  using (user_id is not null and user_id = auth.uid());

drop policy if exists "order_items_owner_read" on public.order_items;
create policy "order_items_owner_read"
  on public.order_items
  for select
  to authenticated
  using (public.is_owner());

drop policy if exists "order_items_self_read" on public.order_items;
create policy "order_items_self_read"
  on public.order_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.orders o
      where o.id = order_items.order_id
        and o.user_id is not null
        and o.user_id = auth.uid()
    )
  );

drop policy if exists "products_owner_read" on public.products;
create policy "products_owner_read"
  on public.products
  for select
  to authenticated
  using (public.is_owner());

drop policy if exists "settings_owner_read" on public.settings;
create policy "settings_owner_read"
  on public.settings
  for select
  to authenticated
  using (public.is_owner());

drop policy if exists "email_signups_owner_read" on public.email_signups;
create policy "email_signups_owner_read"
  on public.email_signups
  for select
  to authenticated
  using (public.is_owner());

-- ---------------------------------------------------------------------------
-- 4. Privileges: the browser cannot write any of this any more
--
-- Writes go through the Netlify functions with the service key, or through the
-- owner's own Supabase session (table editor / SQL editor). The publishable key
-- in the page is now strictly read-only, whatever an account does with it.
-- ---------------------------------------------------------------------------
revoke insert, update, delete on public.products      from authenticated;
revoke insert, update, delete on public.orders        from authenticated;
revoke insert, update, delete on public.order_items   from authenticated;
revoke insert, update, delete on public.settings      from authenticated;
revoke insert, update, delete on public.email_signups from authenticated;

-- New tables must opt in explicitly instead of inheriting customer writes.
alter default privileges in schema public
  revoke insert, update, delete on tables from authenticated;
-- ===========================================================================
-- MXT store — migration 10
-- Named drops: a product belongs to a named drop (collection/release), so
-- the owner can run more than one drop instead of only "MXT First Edition".
-- ===========================================================================

alter table public.products
  add column if not exists drop_name text not null default 'MXT First Edition';

-- backfill any existing rows (default already applied, but be explicit)
update public.products
  set drop_name = 'MXT First Edition'
  where drop_name is null or btrim(drop_name) = '';

create index if not exists products_drop_name_idx on public.products (drop_name);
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

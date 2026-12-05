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


-- ===========================================================================
-- MXT store — waitlist, tracking, reviews, early access, funnel events
-- ===========================================================================
-- Everything here is additive and safe to run twice.
--
--   notify_requests  "tell me when this is back" emails, one row per cap/email
--   reviews          owner-approved customer photos and words
--   drop_codes       early-access codes, never readable from the browser
--   drops.opens_at   when a drop goes public (null = already live)
--   orders           reminder_sent_at + tracking_ref for the rider
--   funnel_events    first-party view → bag → checkout → paid counts
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- 1. Waitlist
-- ---------------------------------------------------------------------------
create table if not exists public.notify_requests (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now(),
  unique (product_id, email)
);

comment on table public.notify_requests is
  'One row per "tell me when it is back". Never read or written from the browser.';

alter table public.notify_requests enable row level security;
revoke all on public.notify_requests from anon, authenticated;

create index if not exists notify_requests_product_idx
  on public.notify_requests (product_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. Reviews — only an owner-approved row is public
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  order_id uuid references public.orders (id) on delete set null,
  customer_name text not null,
  rating smallint not null default 5 check (rating between 1 and 5),
  body text not null,
  image_url text,
  is_approved boolean not null default false,
  created_at timestamptz not null default now(),
  unique (order_id, product_id)
);

alter table public.reviews enable row level security;

drop policy if exists "approved reviews are readable" on public.reviews;
create policy "approved reviews are readable"
  on public.reviews
  for select
  to anon, authenticated
  using (is_approved);

grant select on public.reviews to anon, authenticated;
revoke insert, update, delete on public.reviews from anon, authenticated;

create index if not exists reviews_product_idx
  on public.reviews (product_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Early access
-- ---------------------------------------------------------------------------
-- A code belongs to a drop. Codes live in their own table because `drops` is
-- public: putting the code there would publish it to anyone who asked.
create table if not exists public.drop_codes (
  drop_name text primary key,
  code text not null unique,
  created_at timestamptz not null default now()
);

alter table public.drop_codes enable row level security;
revoke all on public.drop_codes from anon, authenticated;

alter table public.drops
  add column if not exists opens_at timestamptz;

comment on column public.drops.opens_at is
  'When the drop becomes public. Null means it is already live.';

-- ---------------------------------------------------------------------------
-- 4. Orders: payment reminder + rider tracking
-- ---------------------------------------------------------------------------
alter table public.orders
  add column if not exists reminder_sent_at timestamptz;

alter table public.orders
  add column if not exists tracking_ref text;

alter table public.orders
  add column if not exists tracking_courier text;

create index if not exists orders_awaiting_idx
  on public.orders (created_at desc)
  where status = 'awaiting_payment';

-- ---------------------------------------------------------------------------
-- 5. Funnel events (first party, no third-party script)
-- ---------------------------------------------------------------------------
create table if not exists public.funnel_events (
  id bigserial primary key,
  name text not null,
  path text,
  product_slug text,
  drop_name text,
  session_id text,
  created_at timestamptz not null default now()
);

alter table public.funnel_events enable row level security;
revoke all on public.funnel_events from anon, authenticated;

create index if not exists funnel_events_name_idx
  on public.funnel_events (name, created_at desc);

-- PostgREST keeps its own schema cache; ask it to pick the new tables up now.
notify pgrst, 'reload schema';
-- ===========================================================================
-- MXT store — rate limiting (see migrations/20261205160000_rate_limits.sql)
-- ===========================================================================
create table if not exists public.rate_limits (
  bucket       text        not null,
  key          text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (bucket, key, window_start)
);

comment on table public.rate_limits is
  'Fixed-window request counters. Written only by consume_rate_limit().';

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
grant all privileges on public.rate_limits to service_role;

create index if not exists rate_limits_window_idx
  on public.rate_limits (window_start);

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1)
  );
  v_count integer;
begin
  if p_limit is null or p_limit < 1 then
    return true;
  end if;

  insert into public.rate_limits as rl (bucket, key, window_start, count)
  values (p_bucket, p_key, v_window, 1)
  on conflict (bucket, key, window_start)
    do update set count = rl.count + 1
  returning rl.count into v_count;

  return v_count <= p_limit;
end;
$$;

comment on function public.consume_rate_limit(text, text, integer, integer) is
  'Counts one request in a fixed window and says whether it is still allowed.';

revoke all on function public.consume_rate_limit(text, text, integer, integer) from public;
revoke all on function public.consume_rate_limit(text, text, integer, integer) from anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer) to service_role;

notify pgrst, 'reload schema';

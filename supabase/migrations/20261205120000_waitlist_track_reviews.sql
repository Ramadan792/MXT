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

-- PostgREST keeps its own schema cache; ask it to pick the new tables up now
-- instead of answering "Could not find the table" until the next restart.
notify pgrst, 'reload schema';

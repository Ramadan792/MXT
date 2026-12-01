-- ===========================================================================
-- MXT store — Stage 1 foundation
-- Migration 2 of 4: tables
-- ===========================================================================
-- Money rule: every *_ngn column is an INTEGER number of whole naira.
-- ₦15,000 is stored as 15000. No floats, no decimals, no kobo.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
create table public.products (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  name        text not null,
  price_ngn   integer not null check (price_ngn >= 0),
  stock       integer not null default 0 check (stock >= 0),
  drop_type   public.drop_type not null default 'limited',
  is_active   boolean not null default true,
  images      text[] not null default '{}',
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.products is 'Caps for sale. Public read for active rows only.';
comment on column public.products.price_ngn is 'Whole naira (15000 = ₦15,000).';
comment on column public.products.images is 'Array of public image URLs, first one is the primary shot.';
comment on column public.products.is_active is 'false hides the product from the storefront.';

create index products_active_sort_idx
  on public.products (is_active, sort_order);

create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- orders
-- ---------------------------------------------------------------------------
create table public.orders (
  id                     uuid primary key default gen_random_uuid(),

  -- MXT-1042. The default pulls the next value from the sequence, so two
  -- simultaneous checkouts still get different numbers.
  order_number           text not null unique
                           default ('MXT-' || lpad(nextval('public.order_number_seq')::text, 4, '0')),

  status                 public.order_status not null default 'awaiting_payment',

  customer_name          text not null,
  customer_phone         text not null,
  customer_email         text,

  delivery_method        public.delivery_method not null,
  delivery_state         text,
  delivery_address       text,
  delivery_fee_ngn       integer not null default 0 check (delivery_fee_ngn >= 0),

  -- Totals are written by the server after it prices the cart itself.
  -- The browser never gets to tell the database what these are.
  subtotal_ngn           integer not null default 0 check (subtotal_ngn >= 0),
  total_ngn              integer not null default 0 check (total_ngn >= 0),

  -- Text + CHECK instead of an enum: adding 'paystack' later is a one-line
  -- migration, and the payment layer stays replaceable.
  payment_method         text not null default 'bank_transfer'
                           check (payment_method in ('bank_transfer', 'paystack')),

  paid_at                timestamptz,
  reservation_expires_at timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),

  -- Delivery orders must have somewhere to deliver to.
  constraint orders_delivery_details_check check (
    delivery_method <> 'delivery'
    or (delivery_state is not null and delivery_address is not null)
  ),

  -- The arithmetic must add up: subtotal + fee = total.
  constraint orders_totals_add_up_check check (
    total_ngn = subtotal_ngn + delivery_fee_ngn
  )
);

comment on table public.orders is 'Customer orders. Never readable with the anon key.';
comment on column public.orders.order_number is 'Human-facing reference, e.g. MXT-1042.';
comment on column public.orders.reservation_expires_at is
  'Stock is held until this moment; an unpaid order past it becomes expired.';
comment on column public.orders.payment_method is
  'bank_transfer at launch; paystack when it is added.';

create index orders_status_idx on public.orders (status);
create index orders_created_at_idx on public.orders (created_at desc);
create index orders_reservation_expires_at_idx
  on public.orders (reservation_expires_at)
  where status = 'awaiting_payment';

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- order_items
-- unit_price_ngn is a snapshot: if the cap's price changes tomorrow, old
-- orders keep the price the customer actually paid.
-- ---------------------------------------------------------------------------
create table public.order_items (
  id             uuid primary key default gen_random_uuid(),
  order_id       uuid not null references public.orders (id) on delete cascade,
  product_id     uuid not null references public.products (id) on delete restrict,
  quantity       integer not null check (quantity > 0),
  unit_price_ngn integer not null check (unit_price_ngn >= 0),
  created_at     timestamptz not null default now()
);

comment on table public.order_items is 'Line items. unit_price_ngn is the price at purchase time.';

create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_product_id_idx on public.order_items (product_id);

-- ---------------------------------------------------------------------------
-- settings
-- Key/value store for shop-wide config (bank details, fees, drop name).
-- is_public = true  → the browser may read it.
-- is_public = false → server-side only (e.g. the pickup address).
-- ---------------------------------------------------------------------------
create table public.settings (
  key        text primary key,
  value      text not null,
  is_public  boolean not null default false,
  updated_at timestamptz not null default now()
);

comment on table public.settings is 'Shop configuration. Only is_public rows reach the browser.';
comment on column public.settings.value is 'Stored as text; cast in the server function (e.g. 3000::int).';

create trigger settings_set_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- email_signups
-- The email is the primary key, so the same address cannot be collected twice.
-- ---------------------------------------------------------------------------
create table public.email_signups (
  email      text primary key check (position('@' in email) > 1),
  created_at timestamptz not null default now()
);

comment on table public.email_signups is 'Drop-list emails. Server-side only.';

create index email_signups_created_at_idx on public.email_signups (created_at desc);

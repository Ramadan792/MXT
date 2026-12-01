-- ===========================================================================
-- MXT store — Stage 1 foundation
-- Migration 3 of 4: Row Level Security
-- ===========================================================================
-- How RLS works in one paragraph: the browser holds the anon key, so anyone
-- can copy it out of the page source. RLS is the actual lock. Once RLS is
-- enabled on a table, every request that arrives with the anon key is denied
-- unless a policy grants it. Policies are permissive (any matching policy
-- allows the row) and are matched on the requester's role:
--   anon          → the browser holding the public key
--   authenticated → a signed-in user (in this project, the owner)
--   service_role  → Netlify Functions; it BYPASSES RLS entirely, which is
--                   why the service key must live only on the server.
-- ===========================================================================

alter table public.products      enable row level security;
alter table public.orders        enable row level security;
alter table public.order_items   enable row level security;
alter table public.settings      enable row level security;
alter table public.email_signups enable row level security;

-- Default state after ENABLE: no policy, therefore no access. We now open
-- only the doors that need to be open.

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
-- Anyone (signed in or not) may read ACTIVE products. Inactive or hidden
-- rows stay invisible to the browser.
create policy "products_public_read_active"
  on public.products
  for select
  to anon, authenticated
  using (is_active = true);

-- The owner (any authenticated user in this single-owner project) can do
-- everything: create, edit, deactivate, restock.
create policy "products_owner_all"
  on public.products
  for all
  to authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- settings
-- ---------------------------------------------------------------------------
-- The browser may read only rows explicitly marked public. That is what
-- keeps pickup_address server-side until an order is paid.
create policy "settings_public_read_public"
  on public.settings
  for select
  to anon, authenticated
  using (is_public = true);

-- The owner sees and edits every setting, public or not.
create policy "settings_owner_all"
  on public.settings
  for all
  to authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- orders — no anon policy at all. The public key cannot read or write orders,
-- even if it guesses an order id. All order access comes from Netlify
-- Functions using the service role, or from the signed-in owner.
-- ---------------------------------------------------------------------------
create policy "orders_owner_all"
  on public.orders
  for all
  to authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- order_items — same story: never public, owner and service role only.
-- ---------------------------------------------------------------------------
create policy "order_items_owner_all"
  on public.order_items
  for all
  to authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- email_signups — the owner can read the list. Nobody can read it with the
-- anon key, and there is deliberately no anon INSERT policy: signups go
-- through a server function so we can validate and rate-limit them.
-- ---------------------------------------------------------------------------
create policy "email_signups_owner_read"
  on public.email_signups
  for select
  to authenticated
  using (true);

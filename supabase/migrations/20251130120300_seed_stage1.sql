-- ===========================================================================
-- MXT store — Stage 1 foundation
-- Migration 4 of 4: seed data for the first drop
-- ===========================================================================
-- Safe to run more than once: ON CONFLICT DO NOTHING means existing rows are
-- left alone, so this will never overwrite an edit you made in the dashboard.
-- Product names are deliberate placeholders — correct them in
-- Table Editor → products.
-- ===========================================================================

insert into public.products (slug, name, price_ngn, stock, drop_type, is_active, images, sort_order)
values
  (
    'mxt-first-edition-black',
    'Black rhinestone (placeholder name)',
    15000,
    5,
    'limited',
    true,
    array['https://placehold.co/1000x1250/0B0B0C/F2F2F0/png?text=BLACK'],
    1
  ),
  (
    'mxt-first-edition-red',
    'Red (placeholder name)',
    15000,
    5,
    'limited',
    true,
    array['https://placehold.co/1000x1250/D6141E/F2F2F0/png?text=RED'],
    2
  ),
  (
    'mxt-first-edition-camo',
    'Camo black embroidery (placeholder name)',
    15000,
    1,
    'limited',
    true,
    array['https://placehold.co/1000x1250/2B2F22/F2F2F0/png?text=CAMO'],
    3
  )
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------------
-- settings
-- is_public = true  → readable by the browser (fees, bank details, contact).
-- is_public = false → server-side only; pickup_address is the one exception
--                     the brief calls out: it is revealed only on paid orders.
-- Values are text — a server function casts fees/minutes to integers.
-- ---------------------------------------------------------------------------
insert into public.settings (key, value, is_public)
values
  ('delivery_fee_local',     '3000',                                            true),
  ('delivery_fee_other',     '6000',                                            true),
  ('reservation_minutes',    '30',                                              true),
  ('bank_name',              'Sterling Bank',                                   true),
  ('bank_account_number',    '0139727644',                                      true),
  ('bank_account_name',      'TBD',                                             true),
  ('whatsapp',               '08131950141',                                     true),
  ('owner_email',            'mxtbrand@gmail.com',                              true),
  ('drop_name',              'MXT First Edition',                               true),
  ('pickup_address',         'Old Savannah Bank Building, Quarry Road, Abeokuta', false)
on conflict (key) do nothing;

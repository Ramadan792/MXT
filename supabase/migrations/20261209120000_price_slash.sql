-- ===========================================================================
-- MXT store — price slash (compare-at price)
-- ===========================================================================

alter table public.products
  add column if not exists compare_at_price_ngn integer
    check (compare_at_price_ngn is null or compare_at_price_ngn >= 0);

comment on column public.products.compare_at_price_ngn is
  'Original price shown struck through when a cap is on a price slash. Null = no slash.';

-- The MXT First Edition drop is on a price slash until the end of January.
update public.products
set price_ngn = 15000, compare_at_price_ngn = 18000
where slug in ('mxt-first-edition-black', 'mxt-first-edition-red');

update public.products
set price_ngn = 18000, compare_at_price_ngn = 20000
where slug = 'mxt-first-edition-camo';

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

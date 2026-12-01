-- ===========================================================================
-- MXT store — Stage 1 foundation
-- Migration 5 of 5: table privileges (GRANTs)
-- ===========================================================================
-- Why this exists: Row Level Security decides WHICH ROWS a role may touch.
-- A GRANT decides WHETHER the role may touch the table at all. Both are
-- needed. Creating a table does not automatically grant anything to the
-- anon / authenticated / service_role roles PostgREST switches into, so
-- without this file the API answers:
--   {"code":"42501","message":"permission denied for table products"}
-- even though the RLS policies are perfectly correct.
--
-- Nothing here weakens RLS: a GRANT never overrides a policy. anon still
-- sees only active products and public settings, because that is what the
-- policies in migration 3 allow.
-- ===========================================================================

-- PostgREST needs to be able to look inside the schema at all.
grant usage on schema public to anon, authenticated, service_role;

-- ---- anon: the browser holding the publishable key ------------------------
-- Read-only, and only on the two tables the storefront is allowed to see.
-- No INSERT/UPDATE/DELETE anywhere: orders and signups are written by
-- Netlify Functions with the service role.
grant select on public.products to anon;
grant select on public.settings to anon;

-- ---- authenticated: the signed-in owner ----------------------------------
-- The policies restrict rows; these grants allow the operations.
grant select on public.products to authenticated;
grant select on public.settings to authenticated;
grant select, insert, update, delete on public.products      to authenticated;
grant select, insert, update, delete on public.orders        to authenticated;
grant select, insert, update, delete on public.order_items   to authenticated;
grant select, insert, update, delete on public.settings      to authenticated;
grant select, insert, update, delete on public.email_signups to authenticated;

-- The order-number default calls nextval() on the sequence. Without USAGE
-- the insert fails with "permission denied for sequence order_number_seq".
grant usage, select on sequence public.order_number_seq to authenticated;

-- ---- service_role: Netlify Functions ------------------------------------
-- Bypasses RLS, but still needs the privileges.
grant all privileges
  on public.products, public.orders, public.order_items,
     public.settings, public.email_signups
  to service_role;
grant usage, select on sequence public.order_number_seq to service_role;

-- ---- future tables ------------------------------------------------------
-- Stage 2 adds more tables. These defaults mean a new table created by the
-- migration role is reachable immediately, instead of failing the same way.
-- Note: anon is deliberately NOT included — new tables must opt into public
-- reads with their own policy and their own GRANT.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;

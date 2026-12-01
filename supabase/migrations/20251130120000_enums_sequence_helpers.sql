-- ===========================================================================
-- MXT store — Stage 1 foundation
-- Migration 1 of 4: enum types, the order-number sequence, updated_at helper
-- ===========================================================================
-- How migrations work: Supabase runs these files in filename order, once
-- each, and records which ones have run. Never edit a migration that has
-- already been applied to a database — add a new one instead.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Enum types: Postgres rejects any value outside the list, so a typo like
-- 'paid ' or 'Pok' cannot get into the database.
-- ---------------------------------------------------------------------------

-- 'limited'     = a fixed number of caps; stock never comes back
-- 'restockable' = the style will be restocked
create type public.drop_type as enum ('limited', 'restockable');

-- Every stage an order can be in.
create type public.order_status as enum (
  'awaiting_payment',
  'paid',
  'packed',
  'out_for_delivery',
  'ready_for_pickup',
  'delivered',
  'cancelled',
  'expired',
  'refunded'
);

-- Pickup orders carry no address; delivery orders must carry one.
create type public.delivery_method as enum ('delivery', 'pickup');

-- ---------------------------------------------------------------------------
-- Order numbers: MXT-1042, MXT-1043, ...
-- A sequence is a counter Postgres increments safely, even if two customers
-- order at the same instant. Starting at 1042 so the very first order looks
-- like the example in the brief.
-- ---------------------------------------------------------------------------
create sequence public.order_number_seq
  as bigint
  start with 1042
  increment by 1
  no maxvalue
  cache 1;

comment on sequence public.order_number_seq is
  'Counter behind orders.order_number (MXT-1042, MXT-1043, ...)';

-- ---------------------------------------------------------------------------
-- updated_at helper: a trigger calls this before every UPDATE so the column
-- always reflects the last change without the app having to remember.
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

comment on function public.set_updated_at() is
  'Trigger function: stamps updated_at with now() on every UPDATE.';

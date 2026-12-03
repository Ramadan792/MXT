-- ===========================================================================
-- MXT store — stock comes off the shelf when the money lands
-- Migration 8: flagging a paid order that ran out of stock in the meantime
-- ===========================================================================
-- Checkout no longer decrements `products.stock` while an order waits to be
-- paid; lib/confirm.ts does it the moment the payment is confirmed. That
-- leaves one rare case: two people pay for the last cap. The second payment is
-- real money, so the order stays paid, and this column marks it so it is not
-- packed short.
-- ===========================================================================

alter table public.orders
  add column if not exists stock_shortfall_at timestamptz;

comment on column public.orders.stock_shortfall_at is
  'When a paid order could not take its stock because the cap sold out first. Null = stock taken.';

comment on column public.orders.reservation_expires_at is
  'How long the customer has to pay. Stock is not held while waiting; it is taken when the payment is confirmed.';

-- ===========================================================================
-- MXT store — payments
-- Migration 7: what Paystack told us about the money
-- ===========================================================================
-- Card payments and Paystack's "Pay with Transfer" both create a transaction
-- with a reference we choose. We store that reference and the temporary
-- account number Paystack issued for it, so the confirmation page and the
-- webhook can both find the order again after a reload or a redirect.
--
-- Nothing here is public: orders are server-only, and RLS stays as it was.
-- ===========================================================================

alter table public.orders
  -- The reference we send to Paystack. Unique, so a webhook can never attach
  -- one payment to two orders.
  add column if not exists payment_reference text,
  -- card | transfer | manual
  add column if not exists payment_channel text,
  -- The temporary account Paystack issued for this order (transfer only).
  add column if not exists payment_bank_name text,
  add column if not exists payment_account_number text,
  add column if not exists payment_account_name text,
  add column if not exists payment_expires_at timestamptz,
  -- Set once the confirmation email actually left the building, so a webhook
  -- that is delivered twice does not send it twice.
  add column if not exists confirmation_email_sent_at timestamptz;

create unique index if not exists orders_payment_reference_key
  on public.orders (payment_reference)
  where payment_reference is not null;

comment on column public.orders.payment_reference is
  'Reference sent to Paystack (MXT-<uuid>). Webhooks look orders up by it.';
comment on column public.orders.payment_channel is
  'card | transfer | manual. manual = the old fixed bank details, no auto-confirmation.';
comment on column public.orders.confirmation_email_sent_at is
  'When the delivery-details email was accepted by the mail provider. Null = not sent.';

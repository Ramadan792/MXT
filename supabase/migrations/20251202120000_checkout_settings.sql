-- ===========================================================================
-- MXT store — checkout
-- Migration 6: which states count as local delivery
-- ===========================================================================
-- Checkout charges delivery_fee_local for the states in this list and
-- delivery_fee_other for everywhere else. Edit the value in
-- Table Editor → settings to change the list; the checkout function also
-- falls back to "Lagos, Ogun" if the row is missing, so orders can still be
-- placed before this migration is run.
--
-- Still to fill in by hand: bank_account_name is seeded as 'TBD'. Replace it
-- with the real account name, or the payment screen will ask the customer to
-- confirm it on WhatsApp.
-- ===========================================================================

insert into public.settings (key, value, is_public)
values ('local_states', 'Lagos, Ogun', true)
on conflict (key) do nothing;

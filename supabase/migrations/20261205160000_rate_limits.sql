-- ===========================================================================
-- MXT store — rate limiting
-- ===========================================================================
-- Every public POST on the site (waitlist, reviews, tracking, early access,
-- drop list, funnel) was open to anyone with curl. Fixed-window counters keep
-- that honest without a third-party service:
--
--   consume_rate_limit(bucket, key, limit, window_seconds) → boolean
--
-- One statement, so two parallel requests cannot both read "4 of 5" and both
-- write "5". The key is a hash of the caller's IP (never the IP itself).
--
-- Safe to run twice.
-- ===========================================================================

create table if not exists public.rate_limits (
  bucket       text        not null,
  key          text        not null,
  window_start timestamptz not null,
  count        integer     not null default 0,
  primary key (bucket, key, window_start)
);

comment on table public.rate_limits is
  'Fixed-window request counters. Written only by consume_rate_limit().';

alter table public.rate_limits enable row level security;
revoke all on public.rate_limits from anon, authenticated;
grant all privileges on public.rate_limits to service_role;

create index if not exists rate_limits_window_idx
  on public.rate_limits (window_start);

create or replace function public.consume_rate_limit(
  p_bucket text,
  p_key text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_window timestamptz := to_timestamp(
    floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1)
  );
  v_count integer;
begin
  if p_limit is null or p_limit < 1 then
    return true;
  end if;

  insert into public.rate_limits as rl (bucket, key, window_start, count)
  values (p_bucket, p_key, v_window, 1)
  on conflict (bucket, key, window_start)
    do update set count = rl.count + 1
  returning rl.count into v_count;

  return v_count <= p_limit;
end;
$$;

comment on function public.consume_rate_limit(text, text, integer, integer) is
  'Counts one request in a fixed window and says whether it is still allowed.';

-- Only the server may consume; the browser must not be able to reset a counter
-- (inserting rows directly) nor spend someone else''s budget.
revoke all on function public.consume_rate_limit(text, text, integer, integer) from public;
revoke all on function public.consume_rate_limit(text, text, integer, integer) from anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer) to service_role;

notify pgrst, 'reload schema';

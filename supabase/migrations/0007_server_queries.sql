-- Let the pages ask the database for exactly what they show, instead of loading thousands of rows and
-- filtering in the browser. Everything is SECURITY INVOKER: row-level security (admins only) still applies.
-- Days are bucketed in the admin's own time zone (passed in as p_tz, e.g. 'Asia/Jakarta').

-- Cash with its running balance over every entry, and within its account from the account's opening moment.
create or replace view public.cash_ledger with (security_invoker = true) as
select c.*,
  sum(case when c.type = 'IN' then c.amount else -c.amount end) over (order by c.created_at, c.id) as balance,
  case when a.id is not null and c.created_at >= a.opening_at then
    a.opening_balance + sum(case when c.type = 'IN' then c.amount else -c.amount end)
      over (partition by c.account_id, (c.created_at >= a.opening_at) order by c.created_at, c.id)
  end as acc_balance
from public.cash_transactions c
left join public.bank_accounts a on a.id = c.account_id;

-- One row per day that has entries matching the filters, newest first: entries, money in and out.
-- Moving money between own accounts is left out of the sums unless one account is being looked at.
create or replace function public.cash_days(p_from timestamptz, p_to timestamptz, p_source text, p_account bigint, p_untagged boolean, p_tz text)
returns table (day date, n bigint, money_in bigint, money_out bigint)
language sql stable set search_path = public as $$
  with f as (
    select c.* from public.cash_transactions c
    where (p_from is null or c.created_at >= p_from) and (p_to is null or c.created_at < p_to)
      and (p_source is null or c.source = p_source)
      and (p_account is null or c.account_id = p_account)
      and (not coalesce(p_untagged, false) or (c.account_id is null and c.created_at >= (select min(opening_at) from public.bank_accounts)))
  )
  select (f.created_at at time zone p_tz)::date as day, count(*),
    coalesce(sum(f.amount) filter (where f.type = 'IN' and (p_account is not null or f.source <> 'Pindah Dana')), 0)::bigint,
    coalesce(sum(f.amount) filter (where f.type = 'OUT' and (p_account is not null or f.source <> 'Pindah Dana')), 0)::bigint
  from f group by 1 order by 1 desc;
$$;

-- Each active account on one day: balance at the start, money in, money out (for "Tutup hari").
create or replace function public.account_day(p_day date, p_tz text)
returns table (account_id bigint, start_balance bigint, money_in bigint, money_out bigint)
language sql stable set search_path = public as $$
  with b as (select (p_day::timestamp at time zone p_tz) as s, ((p_day + 1)::timestamp at time zone p_tz) as e)
  select a.id,
    (a.opening_balance + coalesce(sum(case when c.type = 'IN' then c.amount else -c.amount end) filter (where c.created_at < b.s), 0))::bigint,
    coalesce(sum(c.amount) filter (where c.type = 'IN' and c.created_at >= b.s and c.created_at < b.e), 0)::bigint,
    coalesce(sum(c.amount) filter (where c.type = 'OUT' and c.created_at >= b.s and c.created_at < b.e), 0)::bigint
  from public.bank_accounts a cross join b
  left join public.cash_transactions c on c.account_id = a.id and c.created_at >= a.opening_at and c.created_at < b.e
  group by a.id, a.opening_balance;
$$;

-- Orders per status with their total value (the Pesanan filter chips and the waiting-payment bar).
create or replace view public.order_counts with (security_invoker = true) as
select status, count(*)::bigint as n, coalesce(sum(total), 0)::bigint as total from public.orders group by status;

-- Paid orders with no supplier purchase recorded yet (Pembelian page).
create or replace view public.orders_without_purchase with (security_invoker = true) as
select o.id, o.code, o.customer_name, o.total, o.status, o.created_at, o.source, o.sourcing_deadline from public.orders o
where o.status in ('DIBAYAR', 'SOURCING', 'DIBELI', 'TIBA_DI_KANTOR', 'DIKIRIM', 'SELESAI')
  and not exists (select 1 from public.purchases p where p.order_id = o.id);

revoke execute on function public.cash_days(timestamptz, timestamptz, text, bigint, boolean, text) from public, anon;
revoke execute on function public.account_day(date, text) from public, anon;
grant execute on function public.cash_days(timestamptz, timestamptz, text, bigint, boolean, text) to authenticated;
grant execute on function public.account_day(date, text) to authenticated;
create index if not exists orders_status_created_idx on public.orders (status, created_at desc);
create index if not exists orders_paid_idx on public.orders (paid_at);
create index if not exists purchases_created_idx on public.purchases (created_at desc);

-- Performance: missing indexes, RLS that evaluates is_admin() once per query, and two read helpers
-- so pages fetch summaries instead of whole order trees.

create index if not exists orders_paid_idx on public.orders (paid_at desc) where paid_at is not null;
create index if not exists shipments_order_idx on public.shipments (order_id);
create index if not exists cash_order_idx on public.cash_transactions (order_id);
create index if not exists purchases_item_idx on public.purchases (order_item_id);

-- (select is_admin()) is an initplan: Postgres runs it once per statement, not once per row.
do $$ declare t text;
begin
  foreach t in array array['profiles','settings','orders','order_items','order_events','purchases','shipments'] loop
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all using ((select public.is_admin())) with check ((select public.is_admin()))', t);
  end loop;
end $$;
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for select using (id = (select auth.uid()));
drop policy if exists cash_read on public.cash_transactions;
drop policy if exists cash_insert on public.cash_transactions;
create policy cash_read on public.cash_transactions for select using ((select public.is_admin()));
create policy cash_insert on public.cash_transactions for insert with check ((select public.is_admin()) and source = 'Manual');
drop policy if exists audit_read on public.audit_logs;
drop policy if exists audit_insert on public.audit_logs;
create policy audit_read on public.audit_logs for select using ((select public.is_admin()));
create policy audit_insert on public.audit_logs for insert with check ((select public.is_admin()));
drop policy if exists proofs_admin on storage.objects;
create policy proofs_admin on storage.objects for all
  using (bucket_id = 'proofs' and (select public.is_admin()))
  with check (bucket_id = 'proofs' and (select public.is_admin()));

-- Cash balance over every entry (the Dashboard and Buku Kas header), computed in the database.
-- security invoker: RLS still decides what the caller may sum.
create or replace function public.cash_balance() returns bigint
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(case when type = 'IN' then amount else -amount end), 0)::bigint from public.cash_transactions;
$$;
revoke execute on function public.cash_balance() from public, anon;
grant execute on function public.cash_balance() to authenticated;

-- One row per paid order for the tax book (PJK-2): real ujroh when purchases exist, else the tariff ujroh.
create or replace view public.tax_rows with (security_invoker = true) as
select o.id, o.code, o.customer_name, o.customer_phone, o.total,
       coalesce(o.paid_at, o.created_at) as at,
       case when p.n > 0 then o.total - p.spent else coalesce(i.ujroh, 0) end as ujroh,
       case when p.n > 0 then 'riil' else 'tarif' end as basis,
       o.payment_proof is not null as tf_in,
       coalesce(p.with_proof, false) as tf_out
from public.orders o
left join lateral (select sum(ujroh * qty) as ujroh from public.order_items where order_id = o.id) i on true
left join lateral (select count(*) as n, coalesce(sum(amount), 0) as spent, bool_or(proof is not null) as with_proof
                   from public.purchases where order_id = o.id) p on true
where o.status in ('DIBAYAR','SOURCING','DIBELI','TIBA_DI_KANTOR','DIKIRIM','SELESAI');
revoke all on public.tax_rows from anon;
grant select on public.tax_rows to authenticated;

-- profiles: one SELECT policy (own row or admin) instead of two permissive ones.
drop policy if exists admin_all on public.profiles;
drop policy if exists own_profile on public.profiles;
create policy profiles_read on public.profiles for select using (id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_insert on public.profiles for insert with check ((select public.is_admin()));
create policy profiles_update on public.profiles for update using ((select public.is_admin())) with check ((select public.is_admin()));
create policy profiles_delete on public.profiles for delete using ((select public.is_admin()));

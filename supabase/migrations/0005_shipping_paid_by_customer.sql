-- Shipping is now paid by the customer, straight to the courier (both legs). Lantak still records courier,
-- tracking number and cost for reference, but no cash leaves the business and the cost no longer lowers laba.
-- Shipments recorded before this change were paid by the business and already have their cash-out entries:
-- they are marked 'toko' so past laba and the cash book stay exactly as they were.

alter table public.shipments add column if not exists paid_by text not null default 'pelanggan'
  check (paid_by in ('toko', 'pelanggan'));
update public.shipments set paid_by = 'toko' where cost > 0;

create or replace function public.on_shipment_cost() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  -- Only shipping the business pays itself becomes a cash-out entry.
  if new.paid_by = 'toko' and new.cost > 0 and (tg_op = 'INSERT' or coalesce(old.cost, 0) = 0) then
    select code into c from public.orders where id = new.order_id;
    insert into public.cash_transactions (type, source, amount, description, order_id, created_at, account_id)
    values ('OUT', 'Ongkir', new.cost, 'Ongkir Leg ' || new.leg || ' · ' || c, new.order_id, new.created_at, new.account_id);
  end if;
  return new;
end $$;
revoke execute on function public.on_shipment_cost() from public, anon, authenticated;

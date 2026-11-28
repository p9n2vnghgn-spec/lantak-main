-- Bank accounts: every cash entry can say which account the money moved through.
-- Additive only: existing entries keep account_id null ("belum ditandai") and stay in the ledger.

-- ---------- accounts ----------
create table if not exists public.bank_accounts (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 40),     -- e.g. "BCA"
  last4 text check (last4 is null or last4 ~ '^[0-9]{4}$'),           -- never the full number
  holder text,
  opening_balance bigint not null default 0,                          -- balance in m-banking at opening_at
  opening_at timestamptz not null default now(),                      -- entries before this do not count
  active boolean not null default true,                               -- deactivate, never delete
  sort int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.bank_accounts enable row level security;
drop policy if exists acc_read on public.bank_accounts;
drop policy if exists acc_insert on public.bank_accounts;
drop policy if exists acc_update on public.bank_accounts;
create policy acc_read on public.bank_accounts for select using ((select public.is_admin()));
create policy acc_insert on public.bank_accounts for insert with check ((select public.is_admin()));
create policy acc_update on public.bank_accounts for update using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- cash entries ----------
alter table public.cash_transactions add column if not exists account_id bigint references public.bank_accounts(id);
alter table public.cash_transactions add column if not exists transfer_id uuid; -- pairs the two legs of a Pindah Dana
create index if not exists cash_account_idx on public.cash_transactions (account_id, created_at);
alter table public.cash_transactions drop constraint if exists cash_transactions_source_check;
alter table public.cash_transactions add constraint cash_transactions_source_check
  check (source in ('Pembayaran Pesanan', 'Pembelian Supplier', 'Ongkir', 'Manual', 'Pindah Dana', 'Biaya Bank'));
drop policy if exists cash_insert on public.cash_transactions;
create policy cash_insert on public.cash_transactions for insert
  with check ((select public.is_admin()) and source in ('Manual', 'Pindah Dana', 'Biaya Bank'));

-- One payment can arrive through several accounts (and one supplier payment can leave from several):
-- [{"account_id": 1, "amount": 20000000}, {"account_id": 2, "amount": 19198000}]
alter table public.orders add column if not exists pay_split jsonb;
alter table public.purchases add column if not exists pay_split jsonb;
alter table public.shipments add column if not exists account_id bigint references public.bank_accounts(id);

-- Tagging an older entry with its account is the one change allowed on a cash entry: only while untagged.
create or replace function public.set_cash_account(p_id bigint, p_account bigint) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Akses ditolak'; end if;
  update public.cash_transactions set account_id = p_account where id = p_id and account_id is null;
  return found;
end $$;
revoke execute on function public.set_cash_account(bigint, bigint) from public, anon;
grant execute on function public.set_cash_account(bigint, bigint) to authenticated;

-- Balance per account: opening balance plus every tagged entry from the opening moment on.
create or replace function public.account_balances() returns table (account_id bigint, balance bigint)
language sql stable set search_path = public as $$
  select a.id, (a.opening_balance + coalesce(sum(case when c.type = 'IN' then c.amount else -c.amount end), 0))::bigint
  from public.bank_accounts a
  left join public.cash_transactions c on c.account_id = a.id and c.created_at >= a.opening_at
  group by a.id;
$$;
revoke execute on function public.account_balances() from public, anon;
grant execute on function public.account_balances() to authenticated;

-- ---------- triggers: write one cash entry per account leg ----------
create or replace function public.on_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.order_events (order_id, status, actor) values (new.id, new.status, coalesce(auth.jwt()->>'email', 'sistem'));
    if new.status = 'DIBAYAR' and old.status = 'MENUNGGU_PEMBAYARAN' then
      n := case when jsonb_typeof(new.pay_split) = 'array' then jsonb_array_length(new.pay_split) else 0 end;
      if n > 0 then
        if (select sum((l->>'amount')::bigint) from jsonb_array_elements(new.pay_split) l) <> new.total then
          raise exception 'Jumlah per rekening harus sama dengan total pesanan.';
        end if;
        insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at, account_id)
        select 'IN', 'Pembayaran Pesanan', (t.l->>'amount')::bigint,
          'Pembayaran ' || new.code || case when n > 1 then ' · bagian ' || t.ord || ' dari ' || n else '' end,
          new.id, new.verified_by, coalesce(new.paid_at, now()), (t.l->>'account_id')::bigint
        from jsonb_array_elements(new.pay_split) with ordinality as t(l, ord);
      else
        insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at)
        values ('IN', 'Pembayaran Pesanan', new.total, 'Pembayaran ' || new.code, new.id, new.verified_by, coalesce(new.paid_at, now()));
      end if;
    end if;
  end if;
  return new;
end $$;

create or replace function public.on_purchase_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text; n int;
begin
  select code into c from public.orders where id = new.order_id;
  n := case when jsonb_typeof(new.pay_split) = 'array' then jsonb_array_length(new.pay_split) else 0 end;
  if n > 0 then
    if (select sum((l->>'amount')::bigint) from jsonb_array_elements(new.pay_split) l) <> new.amount then
      raise exception 'Jumlah per rekening harus sama dengan nominal pembelian.';
    end if;
    insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at, account_id)
    select 'OUT', 'Pembelian Supplier', (t.l->>'amount')::bigint,
      'Beli ke ' || new.supplier || ' · ' || c || case when n > 1 then ' · bagian ' || t.ord || ' dari ' || n else '' end,
      new.order_id, new.created_by, new.created_at, (t.l->>'account_id')::bigint
    from jsonb_array_elements(new.pay_split) with ordinality as t(l, ord);
  else
    insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at)
    values ('OUT', 'Pembelian Supplier', new.amount, 'Beli ke ' || new.supplier || ' · ' || c, new.order_id, new.created_by, new.created_at);
  end if;
  return new;
end $$;

create or replace function public.on_shipment_cost() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.cost > 0 and (tg_op = 'INSERT' or coalesce(old.cost, 0) = 0) then
    select code into c from public.orders where id = new.order_id;
    insert into public.cash_transactions (type, source, amount, description, order_id, created_at, account_id)
    values ('OUT', 'Ongkir', new.cost, 'Ongkir Leg ' || new.leg || ' · ' || c, new.order_id, new.created_at, new.account_id);
  end if;
  return new;
end $$;
revoke execute on function public.on_order_status(), public.on_purchase_insert(), public.on_shipment_cost() from public, anon, authenticated;

-- ---------- end-of-day closing per account ----------
create table if not exists public.cash_closings (
  id bigint generated always as identity primary key,
  day date not null,
  account_id bigint not null references public.bank_accounts(id),
  system_balance bigint not null,   -- what Lantak says at the end of that day
  bank_balance bigint not null,     -- what m-banking showed
  note text,
  closed_by text,
  closed_at timestamptz not null default now(),
  unique (day, account_id)
);
alter table public.cash_closings enable row level security;
drop policy if exists closing_read on public.cash_closings;
drop policy if exists closing_insert on public.cash_closings;
create policy closing_read on public.cash_closings for select using ((select public.is_admin()));
create policy closing_insert on public.cash_closings for insert with check ((select public.is_admin()));

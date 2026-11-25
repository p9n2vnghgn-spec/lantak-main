-- Lantak admin: initial schema (admin-only; no customer side)
-- Run once in the Supabase SQL Editor, or with `supabase db push`.

create extension if not exists pgcrypto;

-- ---------- roles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  role text not null default 'staff' check (role in ('admin','staff')),
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

-- new auth users get a profile row (role 'staff' until granted admin)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- settings ----------
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  brand_name text not null default 'Lantak',
  admin_whatsapp text,
  sourcing_deadline_hours int not null default 24 check (sourcing_deadline_hours >= 1),
  buyback_spread_per_gram int not null default 42000,
  sender_name text default 'Admin Toko',
  sender_phone text,
  sender_postal text,
  sender_address text
);
insert into public.settings (id) values (1) on conflict do nothing;

-- ---------- orders ----------
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  code text unique,
  source text not null default 'manual' check (source in ('manual','wa')),
  tx_type text not null default 'TITIP_BELI' check (tx_type in ('TITIP_BELI','TITIP_JUAL')),
  status text not null default 'MENUNGGU_PEMBAYARAN' check (status in
    ('MENUNGGU_PEMBAYARAN','DIBAYAR','SOURCING','DIBELI','TIBA_DI_KANTOR','DIKIRIM','SELESAI','DIBATALKAN')),
  customer_name text not null,
  customer_phone text not null,
  customer_address text not null default '-',
  customer_note text,
  customer_postal text,
  total bigint not null default 0,
  paid_at timestamptz,
  verified_by text,
  payment_proof text,
  cancel_reason text,
  sourcing_deadline timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists orders_created_idx on public.orders (created_at desc);
create index if not exists orders_status_idx on public.orders (status);

create table if not exists public.order_items (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  name text not null,
  gram numeric not null check (gram > 0),
  qty int not null check (qty > 0),
  unit_price bigint not null,
  ujroh bigint not null default 0,
  gold_type text not null default 'ANYAR' check (gold_type in ('ANYAR','RANDOM')),
  needs_sourcing boolean not null default false
);
create index if not exists order_items_order_idx on public.order_items (order_id);

create table if not exists public.order_events (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  status text not null,
  actor text,
  created_at timestamptz not null default now()
);
create index if not exists order_events_order_idx on public.order_events (order_id, created_at);

create table if not exists public.purchases (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  order_item_id bigint references public.order_items(id) on delete set null,
  supplier text not null,
  amount bigint not null check (amount >= 0),
  proof text,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists purchases_order_idx on public.purchases (order_id);

create table if not exists public.shipments (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id) on delete cascade,
  leg int not null check (leg in (1,2)),
  courier text,
  tracking text,
  cost bigint not null default 0,
  proof text,
  created_at timestamptz not null default now(),
  unique (order_id, leg)
);

create table if not exists public.cash_transactions (
  id bigint generated always as identity primary key,
  type text not null check (type in ('IN','OUT')),
  source text not null check (source in ('Pembayaran Pesanan','Pembelian Supplier','Ongkir','Manual')),
  amount bigint not null check (amount > 0),
  description text not null,
  order_id bigint references public.orders(id) on delete set null,
  created_by text,
  created_at timestamptz not null default now()
);
create index if not exists cash_created_idx on public.cash_transactions (created_at desc);

create table if not exists public.audit_logs (
  id bigint generated always as identity primary key,
  actor text,
  action text not null,
  description text,
  created_at timestamptz not null default now()
);

-- ---------- triggers ----------
-- order code EMS-YYMMDD-XXXX
create or replace function public.set_order_code() returns trigger language plpgsql as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; s text := ''; i int;
begin
  if new.code is null then
    for i in 1..4 loop s := s || substr(chars, 1 + floor(random()*length(chars))::int, 1); end loop;
    new.code := 'EMS-' || to_char(new.created_at at time zone 'Asia/Jakarta', 'YYMMDD') || '-' || s;
  end if;
  return new;
end $$;
drop trigger if exists orders_code on public.orders;
create trigger orders_code before insert on public.orders for each row execute function public.set_order_code();

-- status history + paid cash entry (on status change only; seed data writes its own history)
create or replace function public.on_order_status() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    insert into public.order_events (order_id, status, actor) values (new.id, new.status, coalesce(auth.jwt()->>'email', 'sistem'));
    if new.status = 'DIBAYAR' and old.status = 'MENUNGGU_PEMBAYARAN' then
      insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at)
      values ('IN', 'Pembayaran Pesanan', new.total, 'Pembayaran ' || new.code, new.id, new.verified_by, coalesce(new.paid_at, now()));
    end if;
  end if;
  return new;
end $$;
drop trigger if exists orders_status on public.orders;
create trigger orders_status before update on public.orders for each row execute function public.on_order_status();

-- supplier purchase -> cash out
create or replace function public.on_purchase_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  select code into c from public.orders where id = new.order_id;
  insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at)
  values ('OUT', 'Pembelian Supplier', new.amount, 'Beli ke ' || new.supplier || ' · ' || c, new.order_id, new.created_by, new.created_at);
  return new;
end $$;
drop trigger if exists purchases_cash on public.purchases;
create trigger purchases_cash after insert on public.purchases for each row execute function public.on_purchase_insert();

-- shipping cost > 0 (new, or changed from 0) -> cash out
create or replace function public.on_shipment_cost() returns trigger
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if new.cost > 0 and (tg_op = 'INSERT' or coalesce(old.cost, 0) = 0) then
    select code into c from public.orders where id = new.order_id;
    insert into public.cash_transactions (type, source, amount, description, order_id, created_at)
    values ('OUT', 'Ongkir', new.cost, 'Ongkir Leg ' || new.leg || ' · ' || c, new.order_id, new.created_at);
  end if;
  return new;
end $$;
drop trigger if exists shipments_cash on public.shipments;
create trigger shipments_cash after insert or update on public.shipments for each row execute function public.on_shipment_cost();

-- ---------- row level security: admins only ----------
do $$ declare t text;
begin
  foreach t in array array['profiles','settings','orders','order_items','order_events','purchases','shipments','cash_transactions','audit_logs'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists admin_all on public.%I', t);
    execute format('create policy admin_all on public.%I for all using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
-- every signed-in user may read their own profile (to learn their role)
drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles for select using (id = auth.uid());
-- cash entries and audit logs cannot be edited or deleted from the app
drop policy if exists admin_all on public.cash_transactions;
create policy cash_read on public.cash_transactions for select using (public.is_admin());
create policy cash_insert on public.cash_transactions for insert with check (public.is_admin() and source = 'Manual');
drop policy if exists admin_all on public.audit_logs;
create policy audit_read on public.audit_logs for select using (public.is_admin());
create policy audit_insert on public.audit_logs for insert with check (public.is_admin());

-- ---------- storage: private bucket for transfer and shipping proofs ----------
insert into storage.buckets (id, name, public) values ('proofs', 'proofs', false) on conflict do nothing;
drop policy if exists proofs_admin on storage.objects;
create policy proofs_admin on storage.objects for all
  using (bucket_id = 'proofs' and public.is_admin())
  with check (bucket_id = 'proofs' and public.is_admin());

-- After your first login, make yourself admin (replace the email):
-- update public.profiles set role = 'admin' where email = 'you@example.com';

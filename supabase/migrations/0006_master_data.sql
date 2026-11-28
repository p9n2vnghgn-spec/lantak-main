-- Master data: products (jenis emas), suppliers and customers, so a manual order fills itself in.
-- Orders keep their own copy of the customer's details (an invoice must not change when a customer moves);
-- customer_id and supplier_id only link them. Filled once from the data already in the orders.

create table if not exists public.products (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  gram numeric not null check (gram > 0),
  gold_type text not null default 'ANYAR' check (gold_type in ('ANYAR', 'RANDOM')),
  last_price bigint check (last_price is null or last_price > 0),   -- last selling price per piece, a starting point only
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists products_name_uq on public.products (lower(trim(name)));

create table if not exists public.suppliers (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 80),
  phone text,
  note text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists suppliers_name_uq on public.suppliers (lower(trim(name)));

create table if not exists public.customers (
  id bigint generated always as identity primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text,
  address text,
  postal text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists customers_phone_uq on public.customers (phone) where phone is not null;
create index if not exists customers_name_idx on public.customers (lower(trim(name)));

alter table public.orders add column if not exists customer_id bigint references public.customers(id);
alter table public.purchases add column if not exists supplier_id bigint references public.suppliers(id);
create index if not exists orders_customer_idx on public.orders (customer_id);
create index if not exists purchases_supplier_idx on public.purchases (supplier_id);

-- Admins read, add and edit. Nothing is deleted: products and suppliers are deactivated instead.
do $$ declare t text;
begin
  foreach t in array array['products', 'suppliers', 'customers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for select using ((select public.is_admin()))', t || '_read', t);
    execute format('create policy %I on public.%I for insert with check ((select public.is_admin()))', t || '_insert', t);
    execute format('create policy %I on public.%I for update using ((select public.is_admin())) with check ((select public.is_admin()))', t || '_update', t);
  end loop;
end $$;

-- ---------- fill from existing orders ----------
insert into public.suppliers (name)
select distinct on (lower(trim(supplier))) trim(supplier) from public.purchases
order by lower(trim(supplier)), created_at desc
on conflict do nothing;
update public.purchases p set supplier_id = s.id from public.suppliers s
where p.supplier_id is null and lower(trim(p.supplier)) = lower(trim(s.name));

insert into public.products (name, gram, gold_type, last_price)
select distinct on (lower(trim(name))) trim(name), gram, gold_type, unit_price from public.order_items
order by lower(trim(name)), id desc
on conflict do nothing;

-- One customer per name, with the details of their latest order.
insert into public.customers (name, phone, address, postal, note)
select distinct on (lower(trim(customer_name))) trim(customer_name), nullif(customer_phone, ''), nullif(customer_address, '-'), customer_postal, customer_note
from public.orders
order by lower(trim(customer_name)), created_at desc
on conflict do nothing;
update public.orders o set customer_id = c.id from public.customers c
where o.customer_id is null and lower(trim(o.customer_name)) = lower(trim(c.name));

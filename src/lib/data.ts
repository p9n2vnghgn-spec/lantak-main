import 'server-only';
import { connection } from 'next/server';
import { supabaseServer, supabaseConfigured } from './supabase/server';
import { sampleData, sampleAccounts } from './sample';
import { deriveCash, sortCash, slim, taxRow, orderMargin, PAID, DASH_WINDOW_DAYS, type Order, type CashEntry, type Status, type CashSource, type DashData, type SlimOrder, type TaxRow, type Shop, type Account, type SplitLeg, type Closing, type Product, type Supplier, type CustomerRec, type PurchaseRow, DEFAULT_SHOP, accountBalances, norm } from './domain';

// Reads go through here. With Supabase keys set, data comes from Postgres under the admin's
// session (RLS). Without keys the app runs in demo mode on deterministic sample data.

let demo: { orders: Order[]; cash: CashEntry[]; accounts: Account[] } | null = null;
function demoData() {
  if (!demo) { const s = sampleData(); demo = { orders: s.orders, cash: deriveCash(s.orders, s.manualCash), accounts: sampleAccounts() }; }
  return demo;
}
export const isDemo = () => !supabaseConfigured();

const ts = (v: string | null) => (v ? new Date(v).getTime() : null);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapSplit = (v: any): SplitLeg[] => Array.isArray(v) ? v.map(l => ({ accountId: String(l.account_id), amount: Number(l.amount) })) : [];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapOrder(r: any): Order {
  return {
    id: String(r.id), code: r.code, source: r.source, txType: r.tx_type, status: r.status as Status,
    createdAt: new Date(r.created_at).getTime(), total: Number(r.total),
    customer: { name: r.customer_name, phone: r.customer_phone, address: r.customer_address ?? '-', note: r.customer_note ?? '', postal: r.customer_postal ?? '' },
    paidAt: ts(r.paid_at), verifiedBy: r.verified_by, proof: r.payment_proof, cancelReason: r.cancel_reason, sourcingDeadline: ts(r.sourcing_deadline),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (r.order_items ?? []).map((i: any) => ({ id: String(i.id), name: i.name, gram: Number(i.gram), qty: i.qty, price: Number(i.unit_price), ujroh: Number(i.ujroh), goldType: i.gold_type, needsSourcing: i.needs_sourcing })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    events: (r.order_events ?? []).map((e: any) => ({ status: e.status, at: new Date(e.created_at).getTime(), by: e.actor ?? '' })).sort((a: { at: number }, b: { at: number }) => a.at - b.at),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    purchases: (r.purchases ?? []).map((p: any) => ({ id: String(p.id), supplier: p.supplier, itemId: p.order_item_id ? String(p.order_item_id) : null, at: new Date(p.created_at).getTime(), amount: Number(p.amount), proof: p.proof, split: mapSplit(p.pay_split) })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    shipments: (r.shipments ?? []).map((s: any) => ({ leg: s.leg, at: new Date(s.created_at).getTime(), cost: Number(s.cost), account: s.account_id ? String(s.account_id) : null, byCustomer: s.paid_by !== 'toko' })),
    paySplit: mapSplit(r.pay_split),
  };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapCash = (c: any): CashEntry => ({ id: String(c.id), type: c.type, source: c.source as CashSource, amount: Number(c.amount), at: new Date(c.created_at).getTime(), desc: c.description, ref: c.order_id ? String(c.order_id) : null, by: c.created_by,
  account: c.account_id ? String(c.account_id) : null, transfer: c.transfer_id ?? null });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapSlim = (r: any): SlimOrder => ({ id: String(r.id), code: r.code, name: r.customer_name, total: Number(r.total), status: r.status, createdAt: new Date(r.created_at).getTime(), source: r.source, sourcingDeadline: ts(r.sourcing_deadline) });
const SLIM_SELECT = 'id, code, customer_name, total, status, created_at, source, sourcing_deadline';
const ORDER_SELECT = '*, order_items(*), order_events(*), purchases(*), shipments(*)';

/** Newest orders first. Supabase caps a single request at 1000 rows by default; larger reads page through. */
export async function loadOrders(limit = 5000): Promise<Order[]> {
  if (isDemo()) return demoData().orders.slice(0, limit);
  const sb = await supabaseServer();
  const out: Order[] = [];
  for (let from = 0; from < limit; from += 1000) {
    const { data, error } = await sb.from('orders').select(ORDER_SELECT).order('created_at', { ascending: false }).range(from, Math.min(from + 999, limit - 1));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map(mapOrder));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadOrder(id: string): Promise<Order | null> {
  if (isDemo()) return demoData().orders.find(o => o.id === id) ?? null;
  const sb = await supabaseServer();
  const { data, error } = await sb.from('orders').select(ORDER_SELECT).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapOrder(data) : null;
}

export async function loadCash(limit = 5000): Promise<CashEntry[]> {
  if (isDemo()) return demoData().cash.slice(0, limit);
  const sb = await supabaseServer();
  const out: CashEntry[] = [];
  for (let from = 0; from < limit; from += 1000) {
    const { data, error } = await sb.from('cash_transactions').select('*').order('created_at', { ascending: false }).range(from, Math.min(from + 999, limit - 1));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map(mapCash));
    if (!data || data.length < 1000) break;
  }
  return sortCash(out);
}

/** Who is signed in, and whether they are an admin (PRD: role checked on the server, not only hidden in the UI). */
export async function currentAdmin(): Promise<{ email: string; isAdmin: boolean } | null> {
  if (isDemo()) return { email: 'admin@lantak.id (demo)', isAdmin: true };
  const sb = await supabaseServer();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return null;
  const { data } = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle();
  return { email: user.email ?? '', isAdmin: data?.role === 'admin' };
}

/** Orders waiting for payment, counted in the database (nothing else is fetched). */
export async function countWaiting(): Promise<number> {
  if (isDemo()) return demoData().orders.filter(o => o.status === 'MENUNGGU_PEMBAYARAN').length;
  const sb = await supabaseServer();
  const { count, error } = await sb.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'MENUNGGU_PEMBAYARAN');
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Everything the Dashboard draws, as slim rows. Day and month bucketing stays in the browser (NFR-14),
 *  so cash and margins cover a window wide enough for this month and the last in any time zone. */
export async function loadDashboard(): Promise<DashData> {
  await connection(); // the window below depends on the request time, never the build time
  const since = Date.now() - DASH_WINDOW_DAYS * 864e5;
  if (isDemo()) {
    const { orders, cash } = demoData();
    const keep = new Map(orders.slice(0, 100).map(o => [o.id, o]));
    orders.filter(o => o.status === 'MENUNGGU_PEMBAYARAN' || o.status === 'SOURCING').forEach(o => keep.set(o.id, o));
    return {
      orders: [...keep.values()].map(slim).sort((a, b) => b.createdAt - a.createdAt),
      margins: orders.filter(o => ['DIKIRIM', 'SELESAI'].includes(o.status) && o.paidAt && o.paidAt >= since).map(o => ({ paidAt: o.paidAt!, margin: orderMargin(o) })),
      cash: cash.filter(c => c.at >= since),
      saldo: cash.reduce((s, c) => s + (c.type === 'IN' ? c.amount : -c.amount), 0),
      balances: accountBalances(demoData().accounts, cash),
    };
  }
  const sb = await supabaseServer();
  const iso = new Date(since).toISOString();
  const [recent, open, done, cash, bal, balances] = await Promise.all([
    sb.from('orders').select(SLIM_SELECT).order('created_at', { ascending: false }).limit(100),
    sb.from('orders').select(SLIM_SELECT).in('status', ['MENUNGGU_PEMBAYARAN', 'SOURCING']).limit(500),
    sb.from('orders').select('total, paid_at, purchases(amount), shipments(cost, paid_by)').in('status', ['DIKIRIM', 'SELESAI']).gte('paid_at', iso).limit(5000),
    sb.from('cash_transactions').select('*').gte('created_at', iso).order('created_at', { ascending: false }).limit(5000),
    sb.rpc('cash_balance'),
    loadAccountBalances(),
  ]);
  for (const r of [recent, open, done, cash, bal]) if (r.error) throw new Error(r.error.message);
  const keep = new Map<string, SlimOrder>();
  [...(recent.data ?? []), ...(open.data ?? [])].map(mapSlim).forEach(o => keep.set(o.id, o));
  return {
    orders: [...keep.values()].sort((a, b) => b.createdAt - a.createdAt),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    margins: (done.data ?? []).map((o: any) => ({ paidAt: new Date(o.paid_at).getTime(),
      margin: Number(o.total) - o.purchases.reduce((s: number, p: { amount: number }) => s + Number(p.amount), 0) - o.shipments.reduce((s: number, x: { cost: number; paid_by: string }) => s + (x.paid_by === 'toko' ? Number(x.cost) : 0), 0) })),
    cash: sortCash((cash.data ?? []).map(mapCash)),
    saldo: Number(bal.data ?? 0),
    balances,
  };
}

/** The tax book: one slim row per paid order, from the tax_rows view. */
export async function loadTaxRows(): Promise<TaxRow[]> {
  if (isDemo()) return demoData().orders.filter(o => PAID.includes(o.status)).map(taxRow);
  const sb = await supabaseServer();
  const out: TaxRow[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await sb.from('tax_rows').select('*').order('at', { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map(r => ({ id: String(r.id), code: r.code, name: r.customer_name, phone: r.customer_phone, at: new Date(r.at).getTime(),
      nilai: Number(r.total), ujroh: Number(r.ujroh), basis: r.basis, tfIn: r.tf_in, tfOut: r.tf_out })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Shop letterhead for invoices, from the single settings row. */
export async function loadShop(): Promise<Shop> {
  if (isDemo()) return { ...DEFAULT_SHOP, whatsapp: '6281200001111', senderAddress: 'Jl. Contoh No. 1, Jakarta', senderPostal: '10110' };
  const sb = await supabaseServer();
  const { data } = await sb.from('settings').select('brand_name, admin_whatsapp, sender_name, sender_phone, sender_address, sender_postal, sourcing_deadline_hours, buyback_spread_per_gram').eq('id', 1).maybeSingle();
  if (!data) return DEFAULT_SHOP;
  return { brand: data.brand_name || 'Lantak', whatsapp: data.admin_whatsapp ?? '', senderName: data.sender_name ?? '', senderPhone: data.sender_phone ?? '',
    senderAddress: data.sender_address ?? '', senderPostal: data.sender_postal ?? '',
    deadlineHours: data.sourcing_deadline_hours ?? 24, buybackSpread: data.buyback_spread_per_gram ?? 42000 };
}

// ---------- bank accounts ----------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const mapAccount = (a: any): Account => ({ id: String(a.id), name: a.name, last4: a.last4, holder: a.holder, opening: Number(a.opening_balance),
  openingAt: new Date(a.opening_at).getTime(), active: a.active, sort: a.sort });

/** Every account, active first, in the admin's order. */
export async function loadAccounts(): Promise<Account[]> {
  if (isDemo()) return demoData().accounts;
  const sb = await supabaseServer();
  const { data, error } = await sb.from('bank_accounts').select('*').order('active', { ascending: false }).order('sort').order('id');
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapAccount);
}

/** Balance per account, computed in the database over every entry (not just the loaded window). */
export async function loadAccountBalances(): Promise<Record<string, number>> {
  if (isDemo()) { const d = demoData(); return accountBalances(d.accounts, d.cash); }
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('account_balances');
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map((r: { account_id: number; balance: number }) => [String(r.account_id), Number(r.balance)]));
}

/** End-of-day closings, newest first. */
export async function loadClosings(limit = 400): Promise<Closing[]> {
  if (isDemo()) return [];
  const sb = await supabaseServer();
  const { data, error } = await sb.from('cash_closings').select('*').order('day', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map(c => ({ day: c.day, accountId: String(c.account_id), system: Number(c.system_balance), bank: Number(c.bank_balance), note: c.note, by: c.closed_by, at: new Date(c.closed_at).getTime() }));
}

// ---------- master data ----------
/** Products (jenis emas), active first. Demo: built from the sample orders. */
export async function loadProducts(): Promise<Product[]> {
  if (isDemo()) {
    const m = new Map<string, Product>();
    demoData().orders.forEach(o => o.items.forEach(i => { if (!m.has(norm(i.name))) m.set(norm(i.name), { id: String(m.size + 1), name: i.name, gram: i.gram, goldType: i.goldType, lastPrice: i.price, active: true }); }));
    return [...m.values()].sort((a, b) => a.gram - b.gram || a.name.localeCompare(b.name));
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.from('products').select('*').order('active', { ascending: false }).order('gram').order('name');
  if (error) throw new Error(error.message);
  return (data ?? []).map(p => ({ id: String(p.id), name: p.name, gram: Number(p.gram), goldType: p.gold_type, lastPrice: p.last_price === null ? null : Number(p.last_price), active: p.active }));
}

export async function loadSuppliers(): Promise<Supplier[]> {
  if (isDemo()) {
    const names = [...new Set(demoData().orders.flatMap(o => o.purchases.map(p => p.supplier)))].sort();
    return names.map((name, i) => ({ id: String(i + 1), name, phone: null, note: null, active: true }));
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.from('suppliers').select('*').order('active', { ascending: false }).order('name');
  if (error) throw new Error(error.message);
  return (data ?? []).map(s => ({ id: String(s.id), name: s.name, phone: s.phone, note: s.note, active: s.active }));
}

/** Customers with how many orders they made and when they last ordered. */
export async function loadCustomers(): Promise<CustomerRec[]> {
  if (isDemo()) {
    const m = new Map<string, CustomerRec>();
    for (const o of demoData().orders) { // newest first: the first order seen holds the latest details
      const k = norm(o.customer.name), c = m.get(k);
      if (c) { c.orders++; continue; }
      m.set(k, { id: String(m.size + 1), name: o.customer.name, phone: o.customer.phone, address: o.customer.address, postal: o.customer.postal || null, note: o.customer.note || null, orders: 1, lastAt: o.createdAt });
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  const sb = await supabaseServer();
  const [cs, os] = await Promise.all([
    sb.from('customers').select('*').order('name').limit(10000),
    sb.from('orders').select('customer_id, created_at').not('customer_id', 'is', null).order('created_at', { ascending: false }).limit(20000),
  ]);
  if (cs.error) throw new Error(cs.error.message);
  if (os.error) throw new Error(os.error.message);
  const stat = new Map<string, { n: number; last: number }>();
  for (const o of os.data ?? []) { const k = String(o.customer_id), s = stat.get(k); if (s) s.n++; else stat.set(k, { n: 1, last: new Date(o.created_at).getTime() }); }
  return (cs.data ?? []).map(c => ({ id: String(c.id), name: c.name, phone: c.phone, address: c.address, postal: c.postal, note: c.note, orders: stat.get(String(c.id))?.n ?? 0, lastAt: stat.get(String(c.id))?.last ?? null }));
}

/** Every supplier purchase with its order, newest first. */
export async function loadPurchases(limit = 5000): Promise<PurchaseRow[]> {
  if (isDemo()) return demoData().orders.flatMap(o => o.purchases.map(p => ({ ...p, orderId: o.id, code: o.code, customer: o.customer.name, status: o.status, orderTotal: o.total }))).sort((a, b) => b.at - a.at).slice(0, limit);
  const sb = await supabaseServer();
  const out: PurchaseRow[] = [];
  for (let from = 0; from < limit; from += 1000) {
    const { data, error } = await sb.from('purchases').select('*, orders(id, code, customer_name, status, total)').order('created_at', { ascending: false }).range(from, Math.min(from + 999, limit - 1));
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    out.push(...(data ?? []).map((p: any) => ({ id: String(p.id), supplier: p.supplier, itemId: p.order_item_id ? String(p.order_item_id) : null, at: new Date(p.created_at).getTime(),
      amount: Number(p.amount), proof: p.proof, split: mapSplit(p.pay_split), orderId: String(p.orders?.id ?? p.order_id), code: p.orders?.code ?? '', customer: p.orders?.customer_name ?? '',
      status: p.orders?.status, orderTotal: Number(p.orders?.total ?? 0) })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

import 'server-only';
import { connection } from 'next/server';
import { cache } from 'react';
import { supabaseServer, supabaseConfigured } from './supabase/server';
import { sampleData, sampleAccounts } from './sample';
import { deriveCash, sortCash, slim, taxRow, orderMargin, PAID, DASH_WINDOW_DAYS, type Order, type CashEntry, type Status, type CashSource, type DashData, type SlimOrder, type TaxRow, type Shop, type Account, type SplitLeg, type Closing, type AppErrorRow, type Product, type Supplier, type CustomerRec, type PurchaseRow, DEFAULT_SHOP, accountBalances, norm } from './domain';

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

/** Who is signed in, and whether they are an admin (PRD: role checked on the server, not only hidden in the UI).
 *  The session token is verified here with getClaims() (its signature is checked against the project's keys,
 *  without a call to the Auth server); the admin role always comes from the database. cache() makes the
 *  layout, the page and server actions of one request share a single check. */
export const currentAdmin = cache(async (): Promise<{ email: string; isAdmin: boolean } | null> => {
  if (isDemo()) return { email: 'admin@lantak.id (demo)', isAdmin: true };
  const sb = await supabaseServer();
  const { data, error } = await sb.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  const { data: p } = await sb.from('profiles').select('role').eq('id', claims.sub).maybeSingle();
  return { email: typeof claims.email === 'string' ? claims.email : '', isAdmin: p?.role === 'admin' };
});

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

/** The newest errors from the live app (Pengaturan, Catatan error). */
export async function loadErrors(limit = 30): Promise<AppErrorRow[]> {
  if (isDemo()) return [];
  const sb = await supabaseServer();
  const { data, error } = await sb.from('app_errors').select('*').order('at', { ascending: false }).limit(limit);
  if (error) return []; // the table is new: a page must not fail because of it
  return (data ?? []).map(e => ({ id: String(e.id), at: new Date(e.at).getTime(), kind: e.kind, place: e.place, message: e.message, stack: e.stack, digest: e.digest, path: e.path, actor: e.actor }));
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

// ---------- server-side queries: pages ask for exactly what they show ----------
export const BIZ_TZ = 'Asia/Jakarta';
/** The first moment of this month in the business's time zone (WIB, no daylight saving). */
/** Midnight (WIB) of the day n days before today. */
export const bizDaysAgo = (n: number) => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: BIZ_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(Date.now() - n * 864e5) + 'T00:00:00+07:00');
export const bizMonthStart = () => Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: BIZ_TZ, year: 'numeric', month: '2-digit' }).format(Date.now()) + '-01T00:00:00+07:00');
const TZ_OK = /^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+){0,2}$/;
const tzOf = (tz: string | undefined) => (tz && TZ_OK.test(tz) ? tz : BIZ_TZ);
/** "2026-11-28" in a time zone, for an instant. */
const dayIn = (t: number, tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
/** Characters PostgREST's or= filter treats as syntax are dropped from a search term. */
const term = (q: string) => q.replace(/[,()*%\\:]/g, ' ').trim().slice(0, 60);

export type OrderQuery = { status: Status | 'SEMUA'; q: string; offset: number; limit: number };
export type OrderPage = { rows: SlimOrder[]; total: number };
export type StatusCounts = Partial<Record<Status, { n: number; total: number }>>;

export async function queryOrders(f: OrderQuery): Promise<OrderPage> {
  const limit = Math.min(Math.max(f.limit, 1), 200), offset = Math.max(f.offset, 0), t = term(f.q);
  if (isDemo()) {
    const lt = t.toLowerCase();
    const all = demoData().orders.filter(o => (f.status === 'SEMUA' || o.status === f.status) && (!lt || o.code.toLowerCase().includes(lt) || o.customer.name.toLowerCase().includes(lt) || o.customer.phone.includes(lt)));
    return { rows: all.slice(offset, offset + limit).map(slim), total: all.length };
  }
  const sb = await supabaseServer();
  let qb = sb.from('orders').select(SLIM_SELECT, { count: 'exact' }).order('created_at', { ascending: false }).range(offset, offset + limit - 1);
  if (f.status !== 'SEMUA') qb = qb.eq('status', f.status);
  if (t) qb = qb.or(`code.ilike.*${t}*,customer_name.ilike.*${t}*,customer_phone.ilike.*${t}*`);
  const { data, error, count } = await qb;
  if (error) throw new Error(error.message);
  return { rows: (data ?? []).map(mapSlim), total: count ?? 0 };
}

export async function orderCounts(): Promise<StatusCounts> {
  if (isDemo()) {
    const c: StatusCounts = {};
    demoData().orders.forEach(o => { const v = c[o.status] ?? { n: 0, total: 0 }; v.n++; v.total += o.total; c[o.status] = v; });
    return c;
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.from('order_counts').select('*');
  if (error) throw new Error(error.message);
  return Object.fromEntries((data ?? []).map(r => [r.status, { n: Number(r.n), total: Number(r.total) }]));
}

/** Full orders paid since a moment (bulk invoices for today). */
export async function ordersPaidSince(since: number): Promise<Order[]> {
  if (isDemo()) return demoData().orders.filter(o => o.paidAt && o.paidAt >= since && PAID.includes(o.status));
  const sb = await supabaseServer();
  const { data, error } = await sb.from('orders').select(ORDER_SELECT).gte('paid_at', new Date(since).toISOString()).in('status', PAID).order('paid_at').limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapOrder);
}

/** Full orders created in [from, to), paid and not cancelled (Laporan Laba). */
export async function ordersCreatedBetween(from: number, to: number): Promise<Order[]> {
  if (isDemo()) return demoData().orders.filter(o => o.createdAt >= from && o.createdAt < to);
  const sb = await supabaseServer();
  const out: Order[] = [];
  for (let off = 0; off < 5000; off += 1000) {
    const { data, error } = await sb.from('orders').select(ORDER_SELECT).gte('created_at', new Date(from).toISOString()).lt('created_at', new Date(to).toISOString())
      .order('created_at', { ascending: false }).range(off, off + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map(mapOrder));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// ----- cash -----
export type CashFilter = { from: number | null; to: number | null; source: CashSource | null; account: string | null; untagged: boolean; tz?: string };
export type CashDay = { day: string; n: number; in: number; out: number };
export type LedgerRow = CashEntry & { balance: number; accBalance: number | null };

function demoLedger(): LedgerRow[] {
  const { cash, accounts } = demoData();
  let bal = 0; const acc = new Map(accounts.map(a => [a.id, a.opening])), byId = new Map(accounts.map(a => [a.id, a]));
  const out: LedgerRow[] = [];
  for (let i = cash.length - 1; i >= 0; i--) {
    const c = cash[i], d = c.type === 'IN' ? c.amount : -c.amount; bal += d;
    const a = c.account ? byId.get(c.account) : undefined; let ab: number | null = null;
    if (a && c.at >= a.openingAt) { ab = acc.get(a.id)! + d; acc.set(a.id, ab); }
    out.push({ ...c, balance: bal, accBalance: ab });
  }
  return out.reverse();
}
const demoMatch = (f: CashFilter) => {
  const open = Math.min(...demoData().accounts.map(a => a.openingAt));
  return (c: CashEntry) => (f.from === null || c.at >= f.from) && (f.to === null || c.at < f.to) && (!f.source || c.source === f.source)
    && (!f.account || c.account === f.account) && (!f.untagged || (!c.account && c.at >= open));
};

export async function cashDays(f: CashFilter): Promise<CashDay[]> {
  const tz = tzOf(f.tz);
  if (isDemo()) {
    const m = new Map<string, CashDay>(), ok = demoMatch(f);
    for (const c of demoData().cash) if (ok(c)) {
      const k = dayIn(c.at, tz), v = m.get(k) ?? { day: k, n: 0, in: 0, out: 0 }; v.n++;
      if (f.account || c.source !== 'Pindah Dana') v[c.type === 'IN' ? 'in' : 'out'] += c.amount;
      m.set(k, v);
    }
    return [...m.values()].sort((a, b) => b.day.localeCompare(a.day));
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('cash_days', { p_from: f.from === null ? null : new Date(f.from).toISOString(), p_to: f.to === null ? null : new Date(f.to).toISOString(),
    p_source: f.source, p_account: f.account ? Number(f.account) : null, p_untagged: f.untagged, p_tz: tz });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: { day: string; n: number; money_in: number; money_out: number }) => ({ day: r.day, n: Number(r.n), in: Number(r.money_in), out: Number(r.money_out) }));
}

/** Entries matching the filter from `since` (an instant: the start of the oldest day shown) on, newest first, with balances. */
export async function cashRows(f: CashFilter, since: number | null, limit = 5000): Promise<LedgerRow[]> {
  if (isDemo()) { const ok = demoMatch(f); return demoLedger().filter(c => ok(c) && (since === null || c.at >= since)).slice(0, limit); }
  const sb = await supabaseServer();
  let qb = sb.from('cash_ledger').select('*').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
  const lo = Math.max(f.from ?? -Infinity, since ?? -Infinity);
  if (lo > -Infinity) qb = qb.gte('created_at', new Date(lo).toISOString());
  if (f.to !== null) qb = qb.lt('created_at', new Date(f.to).toISOString());
  if (f.source) qb = qb.eq('source', f.source);
  if (f.account) qb = qb.eq('account_id', Number(f.account));
  if (f.untagged) {
    const { data: a } = await sb.from('bank_accounts').select('opening_at').order('opening_at').limit(1);
    qb = qb.is('account_id', null);
    if (a?.[0]) qb = qb.gte('created_at', a[0].opening_at);
  }
  const { data, error } = await qb;
  if (error) throw new Error(error.message);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((c: any) => ({ ...mapCash(c), balance: Number(c.balance), accBalance: c.acc_balance === null ? null : Number(c.acc_balance) }));
}

export async function cashSaldo(): Promise<number> {
  if (isDemo()) return demoData().cash.reduce((s, c) => s + (c.type === 'IN' ? c.amount : -c.amount), 0);
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('cash_balance');
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

/** Entries made since accounts began that still have no account. */
export async function untaggedCount(): Promise<number> {
  if (isDemo()) { const open = Math.min(...demoData().accounts.map(a => a.openingAt)); return demoData().cash.filter(c => !c.account && c.at >= open).length; }
  const sb = await supabaseServer();
  const { data: a } = await sb.from('bank_accounts').select('opening_at').order('opening_at').limit(1);
  if (!a?.[0]) return 0;
  const { count } = await sb.from('cash_transactions').select('id', { count: 'exact', head: true }).is('account_id', null).gte('created_at', a[0].opening_at);
  return count ?? 0;
}

export type AccountDay = { accountId: string; start: number; in: number; out: number };
export async function accountDay(day: string, tzIn?: string): Promise<AccountDay[]> {
  const tz = tzOf(tzIn);
  if (isDemo()) {
    const { cash, accounts } = demoData();
    return accounts.map(a => {
      let start = a.opening, i = 0, o = 0;
      for (const c of cash) { if (c.account !== a.id || c.at < a.openingAt) continue; const d = dayIn(c.at, tz);
        if (d < day) start += c.type === 'IN' ? c.amount : -c.amount; else if (d === day) { if (c.type === 'IN') i += c.amount; else o += c.amount; } }
      return { accountId: a.id, start, in: i, out: o };
    });
  }
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('account_day', { p_day: day, p_tz: tz });
  if (error) throw new Error(error.message);
  return (data ?? []).map((r: { account_id: number; start_balance: number; money_in: number; money_out: number }) => ({ accountId: String(r.account_id), start: Number(r.start_balance), in: Number(r.money_in), out: Number(r.money_out) }));
}

// ----- purchases -----
export async function purchasesBetween(from: number | null, limit = 5000): Promise<PurchaseRow[]> {
  if (isDemo()) return (await loadPurchases(limit)).filter(p => from === null || p.at >= from);
  const sb = await supabaseServer();
  const out: PurchaseRow[] = [];
  for (let off = 0; off < limit; off += 1000) {
    let qb = sb.from('purchases').select('*, orders(id, code, customer_name, status, total)').order('created_at', { ascending: false }).range(off, Math.min(off + 999, limit - 1));
    if (from !== null) qb = qb.gte('created_at', new Date(from).toISOString());
    const { data, error } = await qb;
    if (error) throw new Error(error.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    out.push(...(data ?? []).map((p: any) => ({ id: String(p.id), supplier: p.supplier, itemId: p.order_item_id ? String(p.order_item_id) : null, at: new Date(p.created_at).getTime(),
      amount: Number(p.amount), proof: p.proof, split: mapSplit(p.pay_split), orderId: String(p.orders?.id ?? p.order_id), code: p.orders?.code ?? '', customer: p.orders?.customer_name ?? '',
      status: p.orders?.status, orderTotal: Number(p.orders?.total ?? 0) })));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function ordersWithoutPurchase(limit = 200): Promise<SlimOrder[]> {
  if (isDemo()) return demoData().orders.filter(o => PAID.includes(o.status) && !o.purchases.length).slice(0, limit).map(slim);
  const sb = await supabaseServer();
  const { data, error } = await sb.from('orders_without_purchase').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map(mapSlim);
}

/** What the Laporan and Pembelian pages load first: the last 40 days, enough for every quick range
 *  (today, yesterday, 7 days, this month). Older ranges are fetched when asked for. */
export const RECENT_DAYS = 40;
export async function recentOrders(): Promise<{ orders: Order[]; since: number }> {
  await connection();
  const since = Date.now() - RECENT_DAYS * 864e5;
  return { orders: await ordersCreatedBetween(since, Date.now() + 864e5), since };
}
export async function recentPurchases(): Promise<{ purchases: PurchaseRow[]; since: number }> {
  await connection();
  const since = Date.now() - RECENT_DAYS * 864e5;
  return { purchases: await purchasesBetween(since), since };
}

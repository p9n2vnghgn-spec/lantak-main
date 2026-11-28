// Business rules shared by every page (PRD sections 3 and 6). Pure functions, no I/O.

export type Status =
  | 'MENUNGGU_PEMBAYARAN' | 'DIBAYAR' | 'SOURCING' | 'DIBELI'
  | 'TIBA_DI_KANTOR' | 'DIKIRIM' | 'SELESAI' | 'DIBATALKAN';
export type Tone = 'amber' | 'blue' | 'violet' | 'teal' | 'sky' | 'green' | 'red';
export type GoldType = 'ANYAR' | 'RANDOM';
export type TxType = 'TITIP_BELI' | 'TITIP_JUAL';
export type CashSource = 'Pembayaran Pesanan' | 'Pembelian Supplier' | 'Ongkir' | 'Manual' | 'Pindah Dana' | 'Biaya Bank';

/** A bank account (or "Tunai") the business moves money through. Balances count from openingAt on. */
export interface Account { id: string; name: string; last4: string | null; holder: string | null; opening: number; openingAt: number; active: boolean; sort: number }
/** One part of a payment that arrived through (or left from) several accounts. */
export type SplitLeg = { accountId: string; amount: number };
/** An error kept in app_errors (Pengaturan, Catatan error). */
export type AppErrorRow = { id: string; at: number; kind: 'server' | 'action' | 'client'; place: string | null; message: string; stack: string | null; digest: string | null; path: string | null; actor: string | null };
export type Closing = { day: string; accountId: string; system: number; bank: number; note: string | null; by: string | null; at: number };
// ---------- master data ----------
export type Product = { id: string; name: string; gram: number; goldType: GoldType; lastPrice: number | null; active: boolean };
export type Supplier = { id: string; name: string; phone: string | null; note: string | null; active: boolean };
export type CustomerRec = { id: string; name: string; phone: string | null; address: string | null; postal: string | null; note: string | null; orders: number; lastAt: number | null };
/** A purchase with the order it belongs to, for the Pembelian page. */
export type PurchaseRow = Purchase & { orderId: string; code: string; customer: string; status: Status; orderTotal: number };
/** Same name, ignoring case and extra spaces: how master data is matched. */
export const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export const accountLabel = (a: Pick<Account, 'name' | 'last4'>) => a.last4 ? `${a.name} ··${a.last4}` : a.name;
/** Moves between the business's own accounts: not income, not spending. */
export const isTransfer = (c: Pick<CashEntry, 'source'>) => c.source === 'Pindah Dana';

/** Balance per account from its opening balance and every tagged entry since its opening moment. */
export function accountBalances(accounts: Account[], cash: CashEntry[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of accounts) out[a.id] = a.opening;
  const byId = new Map(accounts.map(a => [a.id, a]));
  for (const c of cash) {
    const a = c.account ? byId.get(c.account) : undefined;
    if (a && c.at >= a.openingAt) out[a.id] += c.type === 'IN' ? c.amount : -c.amount;
  }
  return out;
}

export interface Item {
  id: string; name: string; gram: number; qty: number; price: number;
  ujroh: number; goldType: GoldType; needsSourcing: boolean;
}
export interface OrderEvent { status: Status; at: number; by: string }
export interface Purchase { id: string; supplier: string; itemId: string | null; at: number; amount: number; proof: string | null; split: SplitLeg[] }
/** byCustomer: the customer paid the courier directly (the rule since shipping moved to customers). Older shipments
 *  were paid by the business: those are cash out and lower laba. */
export interface Shipment { leg: 1 | 2; at: number; cost: number; account: string | null; byCustomer: boolean }
/** Shipping the business itself paid (only older orders): the part that counts as cost. */
export const shopShipping = (o: Pick<Order, 'shipments'>) => o.shipments.reduce((s, x) => s + (x.byCustomer ? 0 : x.cost), 0);
export interface Customer { name: string; phone: string; address: string; note: string; postal: string }
export interface Order {
  id: string; code: string; source: 'manual' | 'wa'; txType: TxType; status: Status;
  createdAt: number; customer: Customer; total: number;
  paidAt: number | null; verifiedBy: string | null; proof: string | null;
  cancelReason: string | null; sourcingDeadline: number | null;
  items: Item[]; events: OrderEvent[]; purchases: Purchase[]; shipments: Shipment[];
  paySplit: SplitLeg[]; // accounts the payment arrived through; empty for orders paid before accounts existed
}
export interface CashEntry {
  id: string; type: 'IN' | 'OUT'; source: CashSource; amount: number; at: number;
  desc: string; ref: string | null; by: string | null;
  account: string | null; // null: not tagged with an account (entries from before accounts existed)
  transfer: string | null; // shared by the two legs of a Pindah Dana
}

export const STATUS: Record<Status, { label: string; tone: Tone }> = {
  MENUNGGU_PEMBAYARAN: { label: 'Menunggu pembayaran', tone: 'amber' },
  DIBAYAR: { label: 'Dibayar', tone: 'blue' },
  SOURCING: { label: 'Sourcing', tone: 'violet' },
  DIBELI: { label: 'Dibeli', tone: 'teal' },
  TIBA_DI_KANTOR: { label: 'Tiba di kantor', tone: 'teal' },
  DIKIRIM: { label: 'Dikirim', tone: 'sky' },
  SELESAI: { label: 'Selesai', tone: 'green' },
  DIBATALKAN: { label: 'Dibatalkan', tone: 'red' },
};
export const STATUS_KEYS = Object.keys(STATUS) as Status[];
export const CHIP_LABEL: Partial<Record<Status, string>> = { MENUNGGU_PEMBAYARAN: 'Menunggu bayar', TIBA_DI_KANTOR: 'Tiba' };
export const PAID: Status[] = ['DIBAYAR', 'SOURCING', 'DIBELI', 'TIBA_DI_KANTOR', 'DIKIRIM', 'SELESAI'];
// Status colour answers one question: is the money in and the order moving? Red = not paid or stopped,
// green = paid and moving or done. (Tones stay distinct names so labels and pills can still differ.)
export const DOT: Record<Tone, string> = { amber: 'var(--c-D7261E)', red: 'var(--c-D7261E)', blue: 'var(--c-2E7D4F)', violet: 'var(--c-2E7D4F)', teal: 'var(--c-2E7D4F)', sky: 'var(--c-2E7D4F)', green: 'var(--c-2E7D4F)' };

/** Ujroh tariff per piece (PRD 6.1). Titip Jual has no tariff: entered manually. */
export function tariff(type: GoldType, gram: number, tx: TxType): number | null {
  if (tx === 'TITIP_JUAL') return null;
  if (type === 'RANDOM') return gram <= 10 ? 10000 : 1000 * gram;
  if (gram <= 5) return 5000;
  if (gram <= 10) return 15000;
  if (gram <= 25) return 25000;
  if (gram <= 50) return 50000;
  if (gram <= 100) return 100000;
  return 200000;
}

export const needsSourcing = (o: Order) => o.items.some(i => i.needsSourcing);
export function pathFor(o: Order): Status[] {
  if (o.source === 'wa') return ['MENUNGGU_PEMBAYARAN', 'DIBAYAR', 'SELESAI'];
  const p: Status[] = ['MENUNGGU_PEMBAYARAN', 'DIBAYAR'];
  if (needsSourcing(o)) p.push('SOURCING', 'DIBELI', 'TIBA_DI_KANTOR');
  p.push('DIKIRIM', 'SELESAI');
  return p;
}

export const orderMargin = (o: Order) =>
  o.total - o.purchases.reduce((s, p) => s + p.amount, 0) - shopShipping(o);

/** Real cost per item for the tax invoice (PSD-7): linked purchase, proportional allocation, or estimate. */
export function modalBreakdown(o: Order): Record<string, { modal: number; mode: 'riil' | 'dialokasikan' | 'estimasi' }> {
  const res: Record<string, { modal: number; mode: 'riil' | 'dialokasikan' | 'estimasi' }> = {};
  const items = o.items;
  const allocate = (targets: Item[], amount: number, mode: 'dialokasikan' | 'estimasi') => {
    const base = targets.reduce((s, i) => s + i.price * i.qty, 0);
    let left = amount;
    targets.forEach((it, idx) => {
      const v = idx === targets.length - 1 ? left : Math.round(amount * (it.price * it.qty) / base);
      left -= v; res[it.id] = { modal: v, mode };
    });
  };
  if (!o.purchases.length) { allocate(items, o.total - items.reduce((s, i) => s + i.ujroh * i.qty, 0), 'estimasi'); return res; }
  o.purchases.filter(p => p.itemId).forEach(p => {
    res[p.itemId!] = { modal: (res[p.itemId!]?.modal || 0) + p.amount, mode: 'riil' };
  });
  const rest = items.filter(i => !res[i.id]);
  const unl = o.purchases.filter(p => !p.itemId).reduce((s, p) => s + p.amount, 0);
  if (rest.length) {
    if (unl > 0) allocate(rest, unl, 'dialokasikan');
    else rest.forEach(it => { res[it.id] = { modal: (it.price - it.ujroh) * it.qty, mode: 'estimasi' }; });
  }
  return res;
}

/** PPh Final UMKM 0,5% above Rp500 jt cumulative ujroh per tax year (PRD 6.5). */
export const BEBAS = 500_000_000;
export interface RekapMonth { b: number; u: number; K: number; sisa: number; kena: number; pajak: number; crossed: boolean; status: string }
export function rekapPajak(monthly: number[], rp: (n: number) => string): RekapMonth[] {
  let K = 0;
  return monthly.map((u, b) => {
    const prev = K; K += u;
    const kena = Math.max(0, K - BEBAS) - Math.max(0, prev - BEBAS);
    const pajak = Math.round(0.005 * kena);
    return { b, u, K, sisa: BEBAS - K, kena, pajak, crossed: prev <= BEBAS && K > BEBAS, status: pajak ? rp(pajak) : 'Lapor Rp0' };
  });
}

/** Cash entries derived the way the database triggers create them (demo mode only). */
export function deriveCash(orders: Order[], manual: CashEntry[]): CashEntry[] {
  const c: CashEntry[] = [];
  orders.forEach(o => {
    const legs = (split: SplitLeg[], total: number) => split.length ? split : [{ accountId: '', amount: total }];
    if (o.paidAt) legs(o.paySplit, o.total).forEach((l, k, all) => c.push({ id: `in-${o.id}-${k}`, type: 'IN', source: 'Pembayaran Pesanan', amount: l.amount, at: o.paidAt!,
      desc: `Pembayaran ${o.code}${all.length > 1 ? ` · bagian ${k + 1} dari ${all.length}` : ''}`, ref: o.id, by: o.verifiedBy, account: l.accountId || null, transfer: null }));
    o.purchases.forEach(p => legs(p.split, p.amount).forEach((l, k, all) => c.push({ id: `p-${p.id}-${k}`, type: 'OUT', source: 'Pembelian Supplier', amount: l.amount, at: p.at || o.paidAt || o.createdAt,
      desc: `Beli ke ${p.supplier} · ${o.code}${all.length > 1 ? ` · bagian ${k + 1} dari ${all.length}` : ''}`, ref: o.id, by: null, account: l.accountId || null, transfer: null })));
    o.shipments.forEach(s => { if (s.cost > 0 && !s.byCustomer) c.push({ id: `s-${o.id}-${s.leg}`, type: 'OUT', source: 'Ongkir', amount: s.cost, at: s.at, desc: `Ongkir Leg ${s.leg} · ${o.code}`, ref: o.id, by: null, account: s.account, transfer: null }); });
  });
  manual.forEach(x => c.push(x));
  return sortCash(c).slice(0, 5000);
}
/** Newest first; at the same instant money in counts as happening first. */
export const sortCash = (c: CashEntry[]) =>
  c.sort((a, b) => (b.at - a.at) || (a.type === b.type ? 0 : a.type === 'IN' ? 1 : -1));

// ---------- slim read models: what list pages need, without whole order trees ----------
export type SlimOrder = { id: string; code: string; name: string; total: number; status: Status; createdAt: number; source: 'manual' | 'wa'; sourcingDeadline: number | null };
export type MarginPoint = { paidAt: number; margin: number };
export type DashData = { orders: SlimOrder[]; margins: MarginPoint[]; cash: CashEntry[]; saldo: number; balances: Record<string, number> };
export type TaxRow = { id: string; code: string; name: string; phone: string; at: number; nilai: number; ujroh: number; basis: 'riil' | 'tarif'; tfIn: boolean; tfOut: boolean };

export const slim = (o: Order): SlimOrder => ({ id: o.id, code: o.code, name: o.customer.name, total: o.total, status: o.status, createdAt: o.createdAt, source: o.source, sourcingDeadline: o.sourcingDeadline });

/** PJK-2: tax base per paid order. Real ujroh when purchases exist, otherwise the tariff ujroh. (SQL twin: view tax_rows.) */
export const taxRow = (o: Order): TaxRow => {
  const has = o.purchases.length > 0;
  return { id: o.id, code: o.code, name: o.customer.name, phone: o.customer.phone, at: o.paidAt || o.createdAt, nilai: o.total,
    ujroh: has ? o.total - o.purchases.reduce((s, p) => s + p.amount, 0) : o.items.reduce((s, i) => s + i.ujroh * i.qty, 0),
    basis: has ? 'riil' : 'tarif', tfIn: !!o.proof, tfOut: o.purchases.some(p => p.proof) };
};

/** How far back the Dashboard needs cash and margins: this month and the previous one, in any time zone. */
export const DASH_WINDOW_DAYS = 70;

/** Letterhead details for invoices (Pengaturan, PRD SET-1/SET-2). */
export type Shop = { brand: string; whatsapp: string; senderName: string; senderPhone: string; senderAddress: string; senderPostal: string; deadlineHours: number; buybackSpread: number };
export const DEFAULT_SHOP: Shop = { brand: 'Lantak', whatsapp: '', senderName: 'Admin Toko', senderPhone: '', senderAddress: '', senderPostal: '', deadlineHours: 24, buybackSpread: 42000 };

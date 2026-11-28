'use server';
// Reads the pages ask for after their first render (a new filter, the next page, another range).
// Each checks the admin on the server; row-level security applies underneath as well.
import { currentAdmin, queryOrders, orderCounts, ordersPaidSince, ordersCreatedBetween, cashDays, cashRows, accountDay, purchasesBetween,
  type OrderQuery, type CashFilter } from '@/lib/data';

async function admin() {
  const me = await currentAdmin();
  if (!me?.isAdmin) throw new Error('Akses ditolak');
}
const CASH_SOURCES = ['Pembayaran Pesanan', 'Pembelian Supplier', 'Ongkir', 'Manual', 'Pindah Dana', 'Biaya Bank'];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function cleanCash(f: CashFilter): CashFilter {
  return { from: num(f.from), to: num(f.to), source: f.source && CASH_SOURCES.includes(f.source) ? f.source : null,
    account: f.account && /^\d+$/.test(f.account) ? f.account : null, untagged: !!f.untagged, tz: typeof f.tz === 'string' ? f.tz : undefined };
}

export async function fetchOrders(f: OrderQuery) {
  await admin();
  const [page, counts] = await Promise.all([queryOrders({ ...f, q: String(f.q ?? '') }), orderCounts()]);
  return { page, counts };
}
export async function fetchPaidSince(since: number) { await admin(); return ordersPaidSince(Number(since) || 0); }
export async function fetchReportOrders(from: number, to: number) { await admin(); return ordersCreatedBetween(Number(from), Number(to)); }

export async function fetchCashDays(f: CashFilter) { await admin(); return cashDays(cleanCash(f)); }
export async function fetchCashRows(f: CashFilter, since: number | null, limit?: number) {
  await admin();
  return cashRows(cleanCash(f), num(since), Math.min(Math.max(Number(limit) || 5000, 1), 20000));
}
export async function fetchAccountDay(day: string, tz?: string) {
  await admin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Tanggal tidak valid.');
  return accountDay(day, tz);
}
export async function fetchPurchases(from: number | null) { await admin(); return purchasesBetween(num(from)); }

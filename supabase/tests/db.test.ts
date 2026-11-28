// The database rules that move money, run against every migration in an in-memory Postgres (PGlite):
// cash entries written by the triggers, split payments, shipping paid by the customer, and admin-only access.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const dir = join(__dirname, '..', 'migrations');
const ADMIN = '00000000-0000-0000-0000-00000000000a', STAFF = '00000000-0000-0000-0000-00000000000b';
let db: PGlite;

type Q = PGlite['query'];
/** Run as the API would: role `authenticated` (or `anon`) with this user's claims. Everything is rolled back afterwards. */
async function as<T>(who: 'admin' | 'staff' | 'anon', fn: (q: Q) => Promise<T>): Promise<T> {
  const claims = who === 'anon' ? '' : JSON.stringify({ sub: who === 'admin' ? ADMIN : STAFF, email: `${who}@lantak.test` });
  await db.exec('begin');
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [claims]);
    await db.exec(`set local role ${who === 'anon' ? 'anon' : 'authenticated'}`);
    return await fn(db.query.bind(db) as Q);
  } finally { await db.exec('rollback'); }
}
/** The error a statement raises (inside a savepoint, so the test can carry on). */
async function fails(q: Q, sql: string, params: unknown[] = []): Promise<string> {
  await q('savepoint t');
  try { await q(sql, params); return ''; } catch (e) { return (e as Error).message; } finally { await q('rollback to savepoint t'); }
}
const rows = async <T = Record<string, unknown>>(q: Q, sql: string, params: unknown[] = []) => (await q<T>(sql, params)).rows;
const one = async <T = Record<string, unknown>>(q: Q, sql: string, params: unknown[] = []) => (await rows<T>(q, sql, params))[0];

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec(readFileSync(join(__dirname, 'shim.sql'), 'utf8'));
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) await db.exec(readFileSync(join(dir, f), 'utf8'));
  await db.exec(`insert into auth.users (id, email) values ('${ADMIN}', 'admin@lantak.test'), ('${STAFF}', 'staff@lantak.test');
    update public.profiles set role = 'admin' where id = '${ADMIN}';
    insert into public.bank_accounts (name, opening_balance, opening_at) values ('BCA', 10000000, '2026-01-01'), ('Mandiri', 0, '2026-01-01');`);
}, 60_000);
afterAll(() => db?.close());

let acc: { bca: number; mandiri: number };
beforeEach(async () => {
  const a = (await db.query<{ id: number; name: string }>(`select id, name from public.bank_accounts order by id`)).rows;
  acc = { bca: a[0].id, mandiri: a[1].id };
});

const newOrder = (q: Q, total = 10_000_000) =>
  one<{ id: number; code: string }>(q, `insert into public.orders (customer_name, customer_phone, total, status) values ('Bu Endang', '081234567890', $1, 'MENUNGGU_PEMBAYARAN') returning id, code`, [total]);
const cashOf = (q: Q, orderId: number) =>
  rows<{ type: string; source: string; amount: string; account_id: number | null; description: string }>(q, `select type, source, amount, account_id, description from public.cash_transactions where order_id = $1 order by id`, [orderId]);

describe('payment', () => {
  it('a payment split over two accounts writes one entry per account', () => as('admin', async q => {
    const o = await newOrder(q);
    expect(o.code).toMatch(/^EMS-\d{6}-[A-Z2-9]{4}$/);
    await q(`update public.orders set status = 'DIBAYAR', paid_at = now(), pay_split = $2 where id = $1`,
      [o.id, JSON.stringify([{ account_id: acc.bca, amount: 6_000_000 }, { account_id: acc.mandiri, amount: 4_000_000 }])]);
    const c = await cashOf(q, o.id);
    expect(c.map(x => [x.type, x.source, Number(x.amount), x.account_id])).toEqual([
      ['IN', 'Pembayaran Pesanan', 6_000_000, acc.bca], ['IN', 'Pembayaran Pesanan', 4_000_000, acc.mandiri]]);
    expect(c[0].description).toBe(`Pembayaran ${o.code} · bagian 1 dari 2`);
    const ev = await rows<{ status: string; actor: string }>(q, `select status, actor from public.order_events where order_id = $1`, [o.id]);
    expect(ev).toEqual([{ status: 'DIBAYAR', actor: 'admin@lantak.test' }]);
  }));

  it('a split that does not add up to the total is refused', () => as('admin', async q => {
    const o = await newOrder(q);
    expect(await fails(q, `update public.orders set status = 'DIBAYAR', pay_split = $2 where id = $1`, [o.id, JSON.stringify([{ account_id: acc.bca, amount: 9_999_999 }])])).toMatch(/harus sama dengan total/);
  }));

  it('without a split the whole total is one untagged entry', () => as('admin', async q => {
    const o = await newOrder(q, 2_500_000);
    await q(`update public.orders set status = 'DIBAYAR' where id = $1`, [o.id]);
    expect((await cashOf(q, o.id)).map(x => [Number(x.amount), x.account_id])).toEqual([[2_500_000, null]]);
  }));

  it('changing status again does not pay twice', () => as('admin', async q => {
    const o = await newOrder(q);
    await q(`update public.orders set status = 'DIBAYAR' where id = $1`, [o.id]);
    await q(`update public.orders set status = 'SOURCING' where id = $1`, [o.id]);
    await q(`update public.orders set status = 'DIBELI' where id = $1`, [o.id]);
    expect(await cashOf(q, o.id)).toHaveLength(1);
  }));
});

describe('purchase', () => {
  it('a purchase paid from two accounts writes one cash-out per account', () => as('admin', async q => {
    const o = await newOrder(q);
    await q(`insert into public.purchases (order_id, supplier, amount, pay_split) values ($1, 'Acin', 9400000, $2)`,
      [o.id, JSON.stringify([{ account_id: acc.bca, amount: 9_000_000 }, { account_id: acc.mandiri, amount: 400_000 }])]);
    expect((await cashOf(q, o.id)).map(x => [x.type, x.source, Number(x.amount), x.account_id]))
      .toEqual([['OUT', 'Pembelian Supplier', 9_000_000, acc.bca], ['OUT', 'Pembelian Supplier', 400_000, acc.mandiri]]);
  }));
  it('a split that does not add up is refused', () => as('admin', async q => {
    const o = await newOrder(q);
    expect(await fails(q, `insert into public.purchases (order_id, supplier, amount, pay_split) values ($1, 'Acin', 9400000, $2)`, [o.id, JSON.stringify([{ account_id: acc.bca, amount: 1 }])])).toMatch(/harus sama dengan nominal/);
  }));
});

describe('shipping', () => {
  it('paid by the customer: no cash leaves the business', () => as('admin', async q => {
    const o = await newOrder(q);
    await q(`insert into public.shipments (order_id, leg, courier, cost) values ($1, 1, 'JNE', 45000)`, [o.id]);
    expect(await cashOf(q, o.id)).toEqual([]);
  }));
  it('older shipping paid by the business is still a cash-out', () => as('admin', async q => {
    const o = await newOrder(q);
    await q(`insert into public.shipments (order_id, leg, cost, paid_by, account_id) values ($1, 2, 45000, 'toko', $2)`, [o.id, acc.bca]);
    expect((await cashOf(q, o.id)).map(x => [x.source, Number(x.amount), x.account_id])).toEqual([['Ongkir', 45_000, acc.bca]]);
  }));
});

describe('balances', () => {
  it('account_balances: opening plus entries since opening', () => as('admin', async q => {
    const o = await newOrder(q);
    await q(`update public.orders set status = 'DIBAYAR', pay_split = $2 where id = $1`, [o.id, JSON.stringify([{ account_id: acc.mandiri, amount: 10_000_000 }])]);
    await q(`insert into public.purchases (order_id, supplier, amount, pay_split) values ($1, 'Acin', 9400000, $2)`, [o.id, JSON.stringify([{ account_id: acc.mandiri, amount: 9_400_000 }])]);
    const b = Object.fromEntries((await rows<{ account_id: number; balance: string }>(q, `select * from public.account_balances()`)).map(r => [r.account_id, Number(r.balance)]));
    expect(b).toEqual({ [acc.bca]: 10_000_000, [acc.mandiri]: 600_000 });
  }));
  it('cash_days leaves transfers out of the totals', () => as('admin', async q => {
    await q(`insert into public.cash_transactions (type, source, amount, description, account_id, created_at) values
      ('OUT', 'Pindah Dana', 1000000, 'ke Mandiri', $1, '2026-11-28T03:00:00Z'), ('IN', 'Pindah Dana', 1000000, 'dari BCA', $2, '2026-11-28T03:00:00Z'),
      ('OUT', 'Biaya Bank', 6500, 'admin', $1, '2026-11-28T03:00:00Z')`, [acc.bca, acc.mandiri]);
    const d = await one<{ day: string; n: string; money_in: string; money_out: string }>(q,
      `select day::text, n, money_in, money_out from public.cash_days('2026-11-28T00:00:00+07', '2026-11-29T00:00:00+07', null, null, false, 'Asia/Jakarta')`);
    expect([d.day, Number(d.n), Number(d.money_in), Number(d.money_out)]).toEqual(['2026-11-28', 3, 0, 6_500]);
  }));
});

describe('access', () => {
  it('signed-out visitors see nothing and cannot write', () => as('anon', async q => {
    expect(await fails(q, `select id from public.orders`)).toMatch(/permission denied/);
    expect(await fails(q, `select id from public.bank_accounts`)).toMatch(/permission denied/);
    expect(await fails(q, `insert into public.orders (customer_name, customer_phone, total) values ('x', '0', 1)`)).toMatch(/./);
  }));
  it('a signed-in user who is not admin sees nothing and cannot write', () => as('staff', async q => {
    expect(await rows(q, `select id from public.bank_accounts`)).toEqual([]);
    expect(await rows(q, `select id from public.cash_transactions`)).toEqual([]);
    expect(await fails(q, `insert into public.cash_transactions (type, source, amount, description) values ('IN', 'Manual', 1, 'x')`)).toMatch(/row-level security/);
    expect(await fails(q, `select public.set_cash_account(1, 1)`)).toMatch(/Akses ditolak/);
    expect((await q(`update public.profiles set role = 'admin' where id = $1`, [STAFF])).affectedRows).toBe(0);
  }));
  it('an admin cannot write order cash entries by hand, only manual ones', () => as('admin', async q => {
    expect(await fails(q, `insert into public.cash_transactions (type, source, amount, description) values ('IN', 'Pembayaran Pesanan', 1, 'x')`)).toMatch(/row-level security/);
    await q(`insert into public.cash_transactions (type, source, amount, description) values ('IN', 'Manual', 1, 'x')`);
  }));
  it('cash entries cannot be edited or deleted, even by an admin', () => as('admin', async q => {
    await q(`insert into public.cash_transactions (type, source, amount, description) values ('IN', 'Manual', 5, 'x')`);
    expect((await q(`update public.cash_transactions set amount = 999`)).affectedRows).toBe(0);
    expect((await q(`delete from public.cash_transactions`)).affectedRows).toBe(0);
  }));
  it('tagging an entry with its account works once, while untagged', () => as('admin', async q => {
    const { id } = await one<{ id: number }>(q, `insert into public.cash_transactions (type, source, amount, description) values ('IN', 'Manual', 5, 'x') returning id`);
    expect((await one<{ ok: boolean }>(q, `select public.set_cash_account($1, $2) as ok`, [id, acc.bca])).ok).toBe(true);
    expect((await one<{ ok: boolean }>(q, `select public.set_cash_account($1, $2) as ok`, [id, acc.mandiri])).ok).toBe(false);
  }));
});

describe('error log', () => {
  it('an admin can write errors and read them; the actor is filled in', () => as('admin', async q => {
    await q(`insert into public.app_errors (kind, place, message) values ('action', 'confirmPayment', 'koneksi putus')`);
    expect(await rows(q, `select kind, message, actor from public.app_errors`)).toEqual([{ kind: 'action', message: 'koneksi putus', actor: 'admin@lantak.test' }]);
    expect((await q(`delete from public.app_errors`)).affectedRows).toBe(0);
  }));
  it('others cannot write or read errors', () => as('staff', async q => {
    expect(await fails(q, `insert into public.app_errors (kind, message) values ('client', 'x')`)).toMatch(/row-level security/);
    expect(await rows(q, `select id from public.app_errors`)).toEqual([]);
  }));
});

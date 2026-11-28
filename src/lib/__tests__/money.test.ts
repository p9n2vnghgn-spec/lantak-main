import { describe, expect, it } from 'vitest';
import { bizToday, checkSplit, stamp } from '../money';
import { accountBalances, deriveCash, orderMargin, rekapPajak, tariff, type Account, type CashEntry, type Order } from '../domain';

describe('checkSplit', () => {
  it('no split is fine', () => expect(checkSplit([], 5_000_000)).toBeNull());
  it('legs that add up', () => expect(checkSplit([{ accountId: '1', amount: 3_000_000 }, { accountId: '2', amount: 2_000_000 }], 5_000_000)).toBeNull());
  it('legs that do not add up', () => expect(checkSplit([{ accountId: '1', amount: 3_000_000 }, { accountId: '2', amount: 1_999_999 }], 5_000_000)).toMatch(/sama dengan totalnya/));
  it('the same account twice', () => expect(checkSplit([{ accountId: '1', amount: 1 }, { accountId: '1', amount: 1 }], 2)).toMatch(/sekali/));
  it.each([
    [{ accountId: '1', amount: 0 }],
    [{ accountId: '1', amount: -5 }],
    [{ accountId: '1', amount: 1.5 }],
    [{ accountId: '', amount: 2 }],
    [{ accountId: '1; drop', amount: 2 }],
  ])('rejects leg %o', leg => expect(checkSplit([leg, { accountId: '9', amount: 1 }], leg.amount + 1)).toMatch(/wajib diisi/));
});

describe('stamp (WIB calendar days on a UTC server)', () => {
  const at = (iso: string) => Date.parse(iso);
  it('01:00 WIB is still today in Jakarta', () => {
    const now = at('2026-11-28T18:00:00Z'); // 29 Nov 01:00 WIB
    expect(bizToday(now)).toBe('2026-11-29');
    expect(stamp('2026-11-29', now)).toBe(new Date(now).toISOString());
  });
  it('an earlier day is stamped at noon WIB', () => expect(stamp('2026-11-20', at('2026-11-29T03:00:00Z'))).toBe('2026-11-20T05:00:00Z'));
});

const acc = (id: string, opening: number, openingAt: number): Account => ({ id, name: `R${id}`, last4: null, holder: null, opening, openingAt, active: true, sort: 0 });
const cash = (id: string, type: 'IN' | 'OUT', amount: number, at: number, account: string | null, source: CashEntry['source'] = 'Manual'): CashEntry =>
  ({ id, type, source, amount, at, desc: '', ref: null, by: null, account, transfer: null });

describe('accountBalances', () => {
  const accounts = [acc('1', 10_000_000, 100), acc('2', 0, 100)];
  it('opening plus money in minus money out, per account', () => {
    expect(accountBalances(accounts, [cash('a', 'IN', 5_000_000, 200, '1'), cash('b', 'OUT', 2_000_000, 300, '1'), cash('c', 'IN', 700_000, 300, '2')]))
      .toEqual({ '1': 13_000_000, '2': 700_000 });
  });
  it('entries before the opening moment are already in the opening balance', () => {
    expect(accountBalances(accounts, [cash('a', 'IN', 5_000_000, 50, '1')])['1']).toBe(10_000_000);
  });
  it('a transfer moves money without changing the total', () => {
    const b = accountBalances(accounts, [cash('o', 'OUT', 4_000_000, 200, '1', 'Pindah Dana'), cash('i', 'IN', 4_000_000, 200, '2', 'Pindah Dana')]);
    expect(b).toEqual({ '1': 6_000_000, '2': 4_000_000 });
    expect(b['1'] + b['2']).toBe(10_000_000);
  });
  it('untagged entries count for no account', () => expect(accountBalances(accounts, [cash('a', 'IN', 1, 200, null)])).toEqual({ '1': 10_000_000, '2': 0 }));
});

const order = (o: Partial<Order>): Order => ({
  id: '1', code: 'EMS-1', customer: { name: 'A', phone: '', address: '', note: '', postal: '' }, items: [], total: 10_000_000, status: 'DIBAYAR',
  createdAt: 0, paidAt: 1000, verifiedBy: 'admin', proof: null, paySplit: [], purchases: [], shipments: [], events: [], source: 'manual', sourcingDeadline: null, ...o,
} as Order);

describe('payments split over accounts', () => {
  it('one cash entry per leg, adding up to the order total', () => {
    const c = deriveCash([order({ paySplit: [{ accountId: '1', amount: 6_000_000 }, { accountId: '2', amount: 4_000_000 }] })], []);
    expect(c.map(x => [x.account, x.amount])).toEqual(expect.arrayContaining([['1', 6_000_000], ['2', 4_000_000]]));
    expect(c.reduce((s, x) => s + x.amount, 0)).toBe(10_000_000);
  });
  it('shipping the customer paid to the courier is not our cost', () => {
    const o = order({ shipments: [{ leg: 1, at: 2000, cost: 50_000, account: null, byCustomer: true }] });
    expect(deriveCash([o], []).some(x => x.source === 'Ongkir')).toBe(false);
    expect(orderMargin(o)).toBe(10_000_000);
  });
  it('margin is total minus purchases', () => {
    expect(orderMargin(order({ purchases: [{ id: 'p', supplier: 'Acin', itemId: null, at: 0, amount: 9_400_000, proof: null, split: [] }] }))).toBe(600_000);
  });
});

describe('tariff (PRD 6.1)', () => {
  it.each([
    ['ANYAR', 5, 5000], ['ANYAR', 10, 15000], ['ANYAR', 25, 25000], ['ANYAR', 50, 50000], ['ANYAR', 100, 100000], ['ANYAR', 250, 200000],
    ['RANDOM', 10, 10000], ['RANDOM', 25, 25000],
  ] as const)('%s %d gr', (type, gram, want) => expect(tariff(type, gram, 'TITIP_BELI')).toBe(want));
  it('Titip Jual has no tariff', () => expect(tariff('ANYAR', 5, 'TITIP_JUAL')).toBeNull());
});

describe('rekapPajak (PPh Final 0,5% above Rp500 jt per year)', () => {
  const rows = rekapPajak([300_000_000, 300_000_000, 100_000_000], String);
  it('nothing due below the threshold', () => expect(rows[0].pajak).toBe(0));
  it('only the part above the threshold is taxed in the month it is crossed', () => {
    expect(rows[1]).toMatchObject({ kena: 100_000_000, pajak: 500_000, crossed: true });
    expect(rows[2]).toMatchObject({ kena: 100_000_000, pajak: 500_000, crossed: false });
  });
});

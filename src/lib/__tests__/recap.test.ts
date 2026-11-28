import { describe, expect, it } from 'vitest';
import { parseRecap, planImport } from '../recap';
import type { CustomerRec, Product } from '../domain';

const RECAP = [
  'Perincian order',
  '*26 nov 2026*',
  '🌼 Acin 0.5gr 3 kpg 1.290📌',
  '- iksan 1 kpg 1.297 (24/11)',
  '- Bu Rina 2 kpg 1.300 ✅',
  '💥 Pass',
  '🌼 Hery 1gr 2024 1 kpg 2.450',
  '🌼 Herry 1gr 1 kpg 2.440',
  '- iksan 2024 1 kpg 2.500',
  '- dodi 1 kpg 2.480',
  '💥 Pass',
].join('\n');

describe('parseRecap', () => {
  const r = parseRecap(RECAP);
  it('reads the date', () => expect(r.date).toBe('2026-11-26'));
  it('splits product blocks at Pass', () => {
    expect(r.blocks.map(b => b.gram)).toEqual([0.5, 1]);
    expect(r.blocks.every(b => b.closed)).toBe(true);
  });
  it('reads supplier lots', () => {
    expect(r.blocks[0].lots).toEqual([expect.objectContaining({ supplier: 'Acin', qty: 3, price: 1_290_000 })]);
    expect(r.blocks[1].lots[0]).toMatchObject({ supplier: 'Hery', variant: '2024', price: 2_450_000 });
  });
  it('reads customer lines with date and mark', () => {
    expect(r.blocks[0].demands).toEqual([
      expect.objectContaining({ customer: 'Iksan', qty: 1, price: 1_297_000, date: '11/24', mark: false }),
      expect.objectContaining({ customer: 'Bu Rina', qty: 2, price: 1_300_000, date: null, mark: true }),
    ]);
  });
  it('nothing left unread', () => expect(r.unread).toEqual([]));
});

describe('planImport', () => {
  const customers: CustomerRec[] = [{ id: '7', name: 'Iksan', phone: null, address: null, postal: null, note: null, orders: 3, lastAt: null }];
  const products: Product[] = [{ id: '9', name: 'Logam Mulia 0,5 gr', gram: 0.5, goldType: 'ANYAR', lastPrice: null, active: true }];
  const plan = planImport(parseRecap(RECAP), customers, products, ['Acin'], '2026-11-29');

  it('one order per customer per day', () => {
    expect(plan.orders.map(o => `${o.customer}|${o.date}`)).toEqual(['Iksan|2026-11-24', 'Bu Rina|2026-11-26', 'Dodi|2026-11-26', 'Iksan|2026-11-26']);
  });
  it('links known customers and products', () => {
    const first = plan.orders[0];
    expect(first.customerId).toBe('7');
    expect(first.items[0]).toMatchObject({ productId: '9', price: 1_297_000, short: 0 });
  });
  it('gives customers pieces of their own edition first', () => {
    const iksan = plan.orders.find(o => o.customer === 'Iksan' && o.date === '2026-11-26')!;
    expect(iksan.items[0].purchases).toEqual([{ supplier: 'Hery', amount: 2_450_000 }]);
    const dodi = plan.orders.find(o => o.customer === 'Dodi')!;
    expect(dodi.items[0].purchases).toEqual([{ supplier: 'Herry', amount: 2_440_000 }]);
  });
  it('purchases add up to what was bought', () => {
    const bought = plan.orders.flatMap(o => o.items.flatMap(i => i.purchases)).reduce((s, p) => s + p.amount, 0);
    expect(bought).toBe(3 * 1_290_000 + 2_450_000 + 2_440_000);
  });
  it('warns about suppliers one letter apart', () => {
    expect(plan.issues.some(i => i.includes('"Hery"') && i.includes('"Herry"'))).toBe(true);
  });
  it('lists new names for confirmation', () => {
    expect(plan.newSuppliers).toEqual(['Hery', 'Herry']);
    expect(plan.newCustomers.sort()).toEqual(['Bu Rina', 'Dodi']);
  });
  it('flags stock that does not match demand', () => {
    const short = planImport(parseRecap('🌼 Acin 1gr 1 kpg 2.450\n- a 2 kpg 2.500\nPass'), [], [], [], '2026-11-29');
    expect(short.issues).toContain('1 gr: stok supplier 1 keping, pesanan 2 keping.');
    expect(short.orders[0].items[0].short).toBe(1);
  });
  it('a date from last year in a January recap', () => {
    const jan = planImport(parseRecap('3 jan 2027\n🌼 Acin 1gr 1 kpg 2.450\n- a 1 kpg 2.500 (28/12)\nPass'), [], [], [], '2027-01-03');
    expect(jan.orders[0].date).toBe('2026-12-28');
  });
});

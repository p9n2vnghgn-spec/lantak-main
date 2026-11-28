import { describe, expect, it } from 'vitest';
import { matchProduct, normPhone, parseMoney, parseWa } from '../wa';
import type { Product } from '../domain';

describe('normPhone', () => {
  it.each([
    ['0812 3456-7890', '081234567890'],
    ['+62 812 3456 7890', '081234567890'],
    ['6281234567890', '081234567890'],
    ['81234567890', '081234567890'],
  ])('%s', (input, want) => expect(normPhone(input)).toBe(want));
});

describe('parseMoney', () => {
  it.each([
    ['13.450.000', 13_450_000],
    ['Rp 13.450.000', 13_450_000],
    ['Rp 13,45 jt', 13_450_000],
    ['1.5 jt', 1_500_000],
    ['13450rb', 13_450_000],
    ['13.450k', 13_450_000],
    ['1.290', 1_290_000], // WhatsApp shorthand in thousands
    ['', 0],
    ['tidak ada', 0],
  ])('%s', (input, want) => expect(parseMoney(input)).toBe(want));
});

describe('parseWa', () => {
  it('reads a labelled order', () => {
    const p = parseWa([
      'Nama: Bu Endang',
      'No HP: 0812-3456-7890',
      'Alamat: Jl. Melati No. 5,',
      'Kel. Sukajadi, Bandung 40162',
      '',
      'Antam 5 gr 2024 x2 @ 13.450.000',
      'Catatan: kirim sore',
    ].join('\n'));
    expect(p.name).toBe('Bu Endang');
    expect(p.phone).toBe('081234567890');
    expect(p.address).toBe('Jl. Melati No. 5, Kel. Sukajadi, Bandung');
    expect(p.postal).toBe('40162');
    expect(p.note).toBe('kirim sore');
    expect(p.items).toHaveLength(1);
    expect(p.items[0]).toMatchObject({ name: 'Logam Mulia Antam 5 gr 2024', gram: 5, qty: 2, price: 13_450_000, goldType: 'ANYAR' });
    expect(p.unread).toEqual([]);
  });

  it('takes an unlabelled first line as the name and finds a bare phone number', () => {
    const p = parseWa('Bayu Saputra\nmau 1/2 gram ubs 1 pcs harga 1.290\nwa saya 0857 1234 5678');
    expect(p.name).toBe('Bayu Saputra');
    expect(p.phone).toBe('085712345678');
    expect(p.items[0]).toMatchObject({ gram: 0.5, qty: 1, price: 1_290_000, name: 'Logam Mulia UBS 0,5 gr' });
  });

  it('keeps lines it does not understand', () => {
    const p = parseWa('Nama: Sari\nhalo kak, ready?');
    expect(p.unread).toEqual(['halo kak, ready?']);
  });

  it('marks random gold', () => {
    expect(parseWa('10 gr random 2 pcs').items[0].goldType).toBe('RANDOM');
  });

  it('loose mode reads labels without a colon (OCR text)', () => {
    const p = parseWa('Atas nama Bayu\nkode pos 60241', { loose: true });
    expect(p.name).toBe('Bayu');
    expect(p.postal).toBe('60241');
  });
});

describe('matchProduct', () => {
  const P = (id: string, name: string, gram: number, active = true): Product => ({ id, name, gram, goldType: 'ANYAR', lastPrice: null, active });
  const products = [P('1', 'Logam Mulia Antam 5 gr 2024', 5), P('2', 'Logam Mulia Antam 5 gr', 5), P('3', 'Logam Mulia 1 gr', 1), P('4', 'Logam Mulia UBS 5 gr', 5, false)];

  it('exact name', () => expect(matchProduct('logam mulia antam 5 gr 2024', 5, products)?.id).toBe('1'));
  it('a year the products do not have matches nothing', () => expect(matchProduct('Logam Mulia Antam 5 gr 2023', 5, products)).toBeNull());
  it('never matches a product missing the brand asked for', () => expect(matchProduct('Logam Mulia Emasku 1 gr', 1, products)).toBeNull());
  it('ignores inactive products', () => expect(matchProduct('Logam Mulia UBS 5 gr', 5, products)).toBeNull());
  it('a generic name picks the generic product', () => expect(matchProduct('Logam Mulia Antam 5 gr', 5, products)?.id).toBe('2'));
});

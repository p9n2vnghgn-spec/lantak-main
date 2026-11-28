import { describe, expect, it } from 'vitest';
import { fixDigits, parseContact, phoneIn, type OcrLine } from '../contact';

// Lines top to bottom: text, height (px), y (px), confidence.
const L = (text: string, h: number, y: number, conf = 92): OcrLine => ({ text, h, y, conf });

describe('phoneIn', () => {
  it.each([
    ['+62 812-3456-7890', '081234567890'],
    ['0812 3456 789O', '081234567890'], // O read for 0
    ['+62 8l2 3456 7890', '081234567890'], // l read for 1
    ['Rp 1.290.000', ''],
    ['12.30', ''],
  ])('%s', (input, want) => expect(phoneIn(input)).toBe(want));
  it('fixDigits', () => expect(fixDigits('O8l2-S6B')).toBe('0812568'));
});

describe('parseContact', () => {
  it('iPhone contact card: ignores buttons and icons', () => {
    const c = parseContact([
      L('9:41', 20, 10), L('Edit', 22, 60), L('Xx', 22, 60, 40),
      L('Bayu Saputra', 48, 300),
      L('+62 857-1234-5678', 26, 360),
      L('Audio Video Cari', 18, 420),
      L('Alamat', 16, 520), L('JI. Kenanga No. 12, Rungkut', 22, 545), L('Surabaya 60293', 22, 572),
    ]);
    expect(c).toMatchObject({ name: 'Bayu Saputra', phone: '085712345678', address: 'Jl. Kenanga No. 12, Rungkut, Surabaya', postal: '60293' });
  });

  it('address caption under the value', () => {
    const c = parseContact([L('Toko Mas Sari', 44, 200), L('0812 3456 7890', 24, 260), L('Jl. Merpati 3, Malang 65111', 22, 400), L('Alamat', 16, 428)]);
    expect(c.address).toBe('Jl. Merpati 3, Malang');
    expect(c.postal).toBe('65111');
  });

  it('a chat where the customer typed labels wins', () => {
    const c = parseContact([L('Nama: Rina Wati', 22, 100), L('HP 0813 1111 2222', 22, 130), L('Alamat: Jl. Mawar 1', 22, 160)]);
    expect(c).toMatchObject({ name: 'Rina Wati', phone: '081311112222', address: 'Jl. Mawar 1' });
  });

  it('low-confidence text is never the name', () => {
    expect(parseContact([L('Qwrtz', 50, 100, 30), L('0812 3456 7890', 24, 160)]).name).toBe('');
  });
});

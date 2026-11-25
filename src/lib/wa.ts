// Read an order out of a pasted WhatsApp message. Tolerant on purpose: admins paste what customers
// typed, so labels vary ("Nama", "Nama lengkap", "a.n."). Anything not understood is left for the form.
import type { GoldType } from './domain';
import { parseNum } from './format';

export type ParsedItem = { name: string; gram: number; qty: number; price: number; goldType: GoldType };
export type Parsed = { name: string; phone: string; address: string; postal: string; note: string; items: ParsedItem[] };

const field = (text: string, labels: string[]) => {
  for (const l of labels) {
    const m = text.match(new RegExp(`^\\s*[-*•]?\\s*${l}\\s*[:=]\\s*(.+)$`, 'im'));
    if (m) return m[1].trim();
  }
  return '';
};

export function parseWa(text: string): Parsed {
  const phone = (field(text, ['no\\.? ?hp', 'hp', 'wa', 'no\\.? ?wa', 'telp', 'telepon']) || (text.match(/(?:\+?62|0)8[\d\s-]{7,14}/)?.[0] ?? ''))
    .replace(/[\s-]/g, '').replace(/^\+?62/, '0');
  const items: ParsedItem[] = [];
  for (const line of text.split(/\r?\n/)) {
    const g = line.match(/(\d+(?:[.,]\d+)?)\s*(?:gr|gram|g)\b/i);
    if (!g) continue;
    const gram = parseFloat(g[1].replace(',', '.'));
    const qty = parseInt(line.match(/(?:x|×|qty|jumlah)\s*(\d+)/i)?.[1] ?? line.match(/(\d+)\s*(?:pcs|keping|kp)\b/i)?.[1] ?? '1', 10);
    const priceTxt = line.match(/(?:@|rp\.?|harga)\s*([\d.,]{6,})/i)?.[1] ?? line.match(/([\d.]{9,})/)?.[1] ?? '';
    const name = line.replace(/^\s*[-*•\d.)]+\s*/, '').replace(/(?:@|rp\.?|harga)\s*[\d.,]+.*$/i, '').replace(/(?:x|×)\s*\d+/i, '').trim();
    items.push({ name: name || `Logam Mulia ${g[1]} gr`, gram, qty: qty > 0 ? qty : 1, price: parseNum(priceTxt), goldType: /random|campur/i.test(line) ? 'RANDOM' : 'ANYAR' });
  }
  return {
    name: field(text, ['nama lengkap', 'nama', 'a\\.?n\\.?', 'atas nama']),
    phone,
    address: field(text, ['alamat lengkap', 'alamat', 'kirim ke']),
    postal: field(text, ['kode ?pos', 'kodepos']).replace(/\D/g, '').slice(0, 5),
    note: field(text, ['catatan', 'note', 'ket', 'keterangan']),
    items,
  };
}

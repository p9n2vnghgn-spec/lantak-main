// Read an order out of a pasted WhatsApp message, on this server only (nothing is sent anywhere).
// Tolerant on purpose: customers type labels, prices and gram many ways. What is not understood is
// returned in `unread`, so the form can show it instead of silently dropping it.
import { norm, type GoldType, type Product } from './domain';

export type ParsedItem = { name: string; gram: number; qty: number; price: number; goldType: GoldType; raw: string };
export type Parsed = { name: string; phone: string; address: string; postal: string; note: string; items: ParsedItem[]; unread: string[] };

const LABELS: Record<'name' | 'phone' | 'address' | 'postal' | 'note', string> = {
  name: '(?:nama(?:\\s+(?:lengkap|penerima|pemesan))?|a\\.?\\s?n\\.?|atas\\s+nama|penerima|pemesan)',
  phone: '(?:no\\.?\\s*)?(?:hp|wa|whatsapp|telp|telpon|telepon|tlp|kontak|handphone|nomor(?:\\s+hp)?)(?:\\s+penerima)?',
  address: '(?:alamat(?:\\s+(?:lengkap|kirim|pengiriman|penerima))?|kirim\\s+ke|dikirim\\s+ke|tujuan)',
  postal: '(?:kode\\s*pos|kd\\.?\\s*pos|kodepos)',
  note: '(?:catatan|note|notes|ket|keterangan|pesan)',
};
const LABEL_LINE = new RegExp(`^\\s*[-*•]?\\s*(${Object.values(LABELS).join('|')})\\s*[:=]\\s*(.*)$`, 'i');
// Text read from a picture often loses the colon ("Atas nama Bayu", "kode pos 60241").
const LABEL_LOOSE = new RegExp(`^\\s*[-*•]?\\s*(${Object.values(LABELS).join('|')})\\s*(?:[:=]\\s*|\\s+)(.+)$`, 'i');
const which = (label: string) => (Object.keys(LABELS) as (keyof typeof LABELS)[]).find(k => new RegExp(`^${LABELS[k]}$`, 'i').test(label.trim()));

const BRANDS: [RegExp, string][] = [[/\bantam\b/i, 'Antam'], [/\bubs\b/i, 'UBS'], [/\bemasku\b/i, 'Emasku'], [/\bgaleri\s?24\b/i, 'Galeri24'],
  [/\blotus(?:\s?archi)?\b/i, 'Lotus Archi'], [/\bhartadinata\b/i, 'Hartadinata'], [/\bpegadaian\b/i, 'Pegadaian'], [/\bking\s?halim\b/i, 'King Halim']];
const GRAM = /(\d+(?:[.,]\d+)?|1\/2|½)\s*(?:gr|gram|grm|g)\b/i;

/** "0812 3456-7890", "+62 812…", "62812…", "812…" become 0812…; anything else stays as typed. */
export function normPhone(s: string) {
  const d = s.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (/^62\d{8,13}$/.test(d)) return '0' + d.slice(2);
  if (/^8\d{8,12}$/.test(d)) return '0' + d;
  return d;
}
/** "13.450.000", "Rp 13,45 jt", "13450rb", "13.450k", and WhatsApp shorthand in thousands ("1.290" = Rp1.290.000). */
export function parseMoney(s: string): number {
  const m = s.toLowerCase().replace(/rp\.?/g, '').trim().match(/(\d[\d.,]*)\s*(jt|juta|rb|ribu|k)?/);
  if (!m) return 0;
  let txt = m[1], mult = 1;
  if (m[2] === 'jt' || m[2] === 'juta') mult = 1e6; else if (m[2]) mult = 1e3;
  // with a unit a comma or a single dot is a decimal point ("13,45 jt", "1.5 jt")
  const n = mult > 1 && /^\d+[.,]\d{1,2}$/.test(txt) ? parseFloat(txt.replace(',', '.')) : parseInt(txt = txt.replace(/[.,]/g, ''), 10);
  if (!n) return 0;
  const v = Math.round(n * mult);
  return mult === 1 && v < 100000 ? v * 1000 : v; // "1.290" in a gold order is thousands of rupiah
}
const gramOf = (t: string) => { const g = t.match(GRAM)?.[1]; return !g ? 0 : g === '1/2' || g === '½' ? 0.5 : parseFloat(g.replace(',', '.')); };
const gramLabel = (g: number) => String(g).replace('.', ',');

/** Canonical item name: "Logam Mulia Antam 5 gr 2024". Brand and edition year come from the text. */
export function itemName(text: string, gram: number) {
  const brand = BRANDS.find(([re]) => re.test(text))?.[1];
  const year = text.match(/\b(19[89]\d|20[0-4]\d)\b/)?.[1];
  return `Logam Mulia${brand ? ` ${brand}` : ''} ${gramLabel(gram)} gr${year ? ` ${year}` : ''}`;
}

function itemFrom(line: string): ParsedItem | null {
  const gram = gramOf(line);
  if (!gram) return null;
  const qty = parseInt(line.match(/[x×]\s*(\d+)\b/i)?.[1] ?? line.match(/\b(\d+)\s*[x×]\s/i)?.[1] ?? line.match(/\b(\d+)\s*(?:pcs|keping|kpg|kp|lembar|lbr|buah|bh)\b/i)?.[1]
    ?? line.match(/\b(?:qty|jumlah|jml)\s*[:=]?\s*(\d+)/i)?.[1] ?? '1', 10);
  const priceTxt = line.match(/(?:@|harga\s*[:=]?|rp\.?)\s*(?:rp\.?\s*)?(\d[\d.,]*\s*(?:jt|juta|rb|ribu|k)?)/i)?.[1]
    ?? line.replace(GRAM, ' ').match(/(\d{1,3}(?:[.,]\d{3})+|\d{5,})\s*(?:jt|juta|rb|ribu|k)?\s*$/i)?.[0] ?? '';
  return { name: itemName(line, gram), gram, qty: qty > 0 ? qty : 1, price: parseMoney(priceTxt), goldType: /\brandom|campur\b/i.test(line) ? 'RANDOM' : 'ANYAR', raw: line.trim() };
}

export function parseWa(text: string, opts: { loose?: boolean } = {}): Parsed {
  const out: Parsed = { name: '', phone: '', address: '', postal: '', note: '', items: [], unread: [] };
  const lines = text.replace(/[*_~]/g, '').split(/\r?\n/);
  let inAddress = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { inAddress = false; continue; }
    const lab = line.match(opts.loose ? LABEL_LOOSE : LABEL_LINE);
    if (lab) {
      const k = which(lab[1]), v = lab[2].trim();
      inAddress = k === 'address';
      if (k === 'phone') out.phone ||= normPhone(v);
      else if (k === 'postal') out.postal ||= v.replace(/\D/g, '').slice(0, 5);
      else if (k && !out[k]) out[k] = v;
      continue;
    }
    const item = itemFrom(line);
    if (item) { out.items.push(item); inAddress = false; continue; }
    if (inAddress) { out.address = out.address ? `${out.address.replace(/,\s*$/, '')}, ${line}` : line; continue; } // address over several lines
    out.unread.push(line);
  }
  // No phone label: take the first Indonesian mobile number anywhere.
  if (!out.phone) { const m = text.match(/(?:\+?62|0)\s?8[\d\s.-]{7,15}\d/); if (m) out.phone = normPhone(m[0]); }
  out.unread = out.unread.filter(l => !(out.phone && normPhone(l).includes(out.phone)));
  // A postal code at the end of the address.
  if (!out.postal) { const m = out.address.match(/\b(\d{5})\s*$/); if (m) { out.postal = m[1]; out.address = out.address.slice(0, m.index).replace(/[,\s]+$/, ''); } }
  // A lone first line with no label is usually the name ("Bu Endang").
  if (!opts.loose && !out.name && out.unread.length && /^[a-z .'-]{3,40}$/i.test(out.unread[0]) && !/\d/.test(out.unread[0])) out.name = out.unread.shift()!;
  return out;
}

/** The product in Data this parsed item most likely is: same name, or same gram with the most words in common. */
export function matchProduct(name: string, gram: number, products: Product[]): Product | null {
  const active = products.filter(p => p.active);
  const exact = active.find(p => norm(p.name) === norm(name));
  if (exact) return exact;
  const words = (s: string) => new Set(norm(s).split(/[^a-z0-9]+/).filter(w => w && !['logam', 'mulia', 'lm', 'gr', 'gram', gramLabel(gram)].includes(w)));
  const want = words(name);
  let best: Product | null = null, score = -1, tie = false;
  for (const p of active.filter(p => p.gram === gram)) {
    const have = words(p.name);
    if ([...want].some(w => !have.has(w))) continue; // a brand or year the product does not have: another product
    const s = [...have].filter(w => want.has(w)).length - [...have].filter(w => !want.has(w)).length * 0.5;
    if (s > score) { best = p; score = s; tie = false; } else if (s === score) tie = true;
  }
  return best && !tie && score >= 0 ? best : null;
}

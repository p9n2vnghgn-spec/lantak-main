// Turn the text read from a screenshot into a customer: a phone's contact-info screen (name in large type,
// the number under it, a business address) or a chat where the customer typed their details.
// Pure functions: the OCR itself runs in the browser (lib/ocr.ts), so the image never leaves the device.
import { normPhone, parseWa } from './wa';

export type OcrLine = { text: string; h: number; y: number; conf: number };
export type ReadContact = { name: string; phone: string; address: string; postal: string; note: string };

// Screen furniture that is never a customer's name or address.
const UI = /^(info\s+(kontak|bisnis|grup)|contact\s+info|business\s+info|audio|video|cari|search|panggil|call|pesan|message|phone|ponsel|seluler|mobile|telepon|hp|whatsapp|add\s+to\s+(group|contacts?)|tambah(kan)?\s+ke\s+(grup|kontak)|share\s+contact|bagikan\s+kontak|new\s+contact|kontak\s+baru|done|selesai|cancel|batal|close|tutup|back|kembali|more|lainnya|starred.*|berbintang.*|media.*|tautan.*|kategori|category|alamat|address|akun\s+bisnis|business\s+account|online|mengetik.*|typing.*|terakhir\s+dilihat.*|last\s+seen.*|ketik\s+pesan.*|type\s+a\s+message.*|halo!?\s+saya\s+menggunakan\s+whatsapp\.?|hey\s+there!?.*|tentang|about|sibuk|busy|tersedia|available|enkripsi.*|encryption.*|pesan\s+sementara.*|disappearing.*|bisukan.*|mute.*|blokir.*|block.*|laporkan.*|report.*|tambah(kan)?\s+ke\s+favorit|add\s+to\s+favou?rites|grup\s+bersama.*|groups?\s+in\s+common.*|edit|ubah|simpan|save|\d+\s*>?)$/i;
const TIME = /^\d{1,2}[.:]\d{2}(\s*(am|pm|wib))?$/i;
const STATUS = /^(\d{1,2}[.:]\d{2}\b.*|.*\b(4g|5g|lte|wifi|\d{1,3}\s?%)\b.*)$/i;
const DATE = /\b\d{1,2}\s+(jan|feb|mar|apr|mei|may|jun|jul|agu|aug|sep|okt|oct|nov|des|dec)[a-z]*\.?\s+\d{4}\b/i;

/** OCR misreads inside numbers: O→0, l/I/|→1, S→5, B→8; spaces, dots and dashes dropped. */
export function fixDigits(s: string) {
  return s.replace(/[Oo]/g, '0').replace(/[lI|!]/g, '1').replace(/S/g, '5').replace(/B/g, '8').replace(/[^\d+]/g, '');
}
/** The first Indonesian mobile number in a line, tolerant of OCR misreads, as 08…; '' when none. */
export function phoneIn(line: string): string {
  const m = line.match(/(?:\+?\s?6\s?2|\b0)\s*[-.]?\s*8[\dOolI|\s.\-]{7,17}/);
  if (!m) return '';
  const p = normPhone(fixDigits(m[0]).replace(/^\+?62/, '0'));
  return /^08\d{8,11}$/.test(p) ? p : '';
}
const clean = (s: string) => s.replace(/[|_~*]+/g, ' ').replace(/\s+/g, ' ').trim();
const letters = (s: string) => (s.match(/\p{L}/gu) ?? []).length;

export function parseContact(lines: OcrLine[]): ReadContact {
  const ls = lines.map(l => ({ ...l, text: clean(l.text) })).filter(l => l.text);
  // A row of buttons ("Audio Video Cari") is furniture even when read as one line.
  // Icons read as letters ("X", "Xx", "<", "®") are furniture too.
  const icon = (w: string) => w.length <= 2 || /^[x×<>®©@#*+=\-–—_|\\/.,:;!?'"`~^(){}\[\]]+$/i.test(w);
  const isUI = (t: string) => UI.test(t) || t.split(' ').every(w => UI.test(w) || icon(w));
  // 1. Labelled text (a chat where the customer typed "Nama: …", "Alamat …") wins.
  const wa = parseWa(ls.map(l => l.text).join('\n'), { loose: true });
  const out: ReadContact = { name: wa.name, phone: wa.phone && /^08\d{8,11}$/.test(wa.phone) ? wa.phone : '', address: wa.address, postal: wa.postal, note: wa.note };
  // 2. The phone number: the first line holding one (the contact screen shows it right under the name).
  const phoneIdx = ls.findIndex(l => phoneIn(l.text));
  if (!out.phone && phoneIdx >= 0) out.phone = phoneIn(ls[phoneIdx].text);
  // 3. The name: the largest text on screen that reads like a name, preferring the line just above the number.
  if (!out.name) {
    const cands = ls.map((l, i) => ({ l, i })).filter(({ l }) => !isUI(l.text) && !TIME.test(l.text) && !STATUS.test(l.text) && !DATE.test(l.text)
      && !phoneIn(l.text) && letters(l.text) >= 2 && letters(l.text) / l.text.replace(/\s/g, '').length > 0.7 && l.text.length <= 40 && l.conf >= 60);
    const maxH = Math.max(0, ...cands.map(c => c.l.h));
    // Large text, the closest one above the number (a "Phone" caption may sit in between); else the largest.
    const big = cands.filter(c => c.l.h >= maxH * 0.6);
    const above = phoneIdx >= 0 ? big.filter(c => c.i < phoneIdx && ls[phoneIdx].y - c.l.y < c.l.h * 6).sort((a, b) => b.i - a.i)[0] : undefined;
    const pick = above ?? big.sort((a, b) => b.l.h - a.l.h)[0];
    if (pick) out.name = pick.l.text.replace(/^[^\p{L}]+|[^\p{L}.)]+$/gu, '');
  }
  // 4. A business profile labels the address with a small "Alamat" caption: under the value on some phones,
  //    above it (and the value may run over two lines) on others.
  if (!out.address) {
    const k = ls.findIndex(l => /^(alamat|address)$/i.test(l.text));
    const addressy = (t: string) => !isUI(t) && !phoneIn(t) && !/^\+?\d[\d\s-]{6,}$/.test(t);
    if (k >= 0) {
      const cap = ls[k], below = ls[k + 1], above = ls[k - 1];
      const looksAddress = (t: string) => /\b(jl|jln|jalan|gg|gang|perum|komplek|blok|no|rt|rw|kel|kec|kab|kota|desa)\b\.?|\b\d{5}\b/i.test(t);
      if (above && addressy(above.text) && looksAddress(above.text)) out.address = above.text;
      else if (below && below.h > cap.h * 1.1 && addressy(below.text)) {
        const parts = [below];
        for (let j = k + 2; j < ls.length; j++) { const p = ls[j], q = parts[parts.length - 1];
          if (Math.abs(p.h - q.h) > q.h * 0.2 || p.y - q.y > q.h * 2.4 || !addressy(p.text)) break; parts.push(p); }
        out.address = parts.map(p => p.text.replace(/,\s*$/, '')).join(', ');
      } else if (above && addressy(above.text)) out.address = above.text;
    }
  }
  if (!out.postal) {
    const m = out.address.match(/\b(\d{5})\s*$/);
    if (m) { out.postal = m[1]; out.address = out.address.slice(0, m.index).replace(/[,\s]+$/, ''); }
  }
  // OCR often reads "Jl." as "JI." or "Jl ." at the start of an address.
  out.address = out.address.replace(/^J[Il1|]\.?\s*/, 'Jl. ').replace(/\s+,/g, ',');
  return out;
}

// Read a WhatsApp "perincian order" (the daily recap) on this server only, and turn it into orders.
//
//   Perincian order
//   *26 nov 2026*
//   🌼 Acin 0.5gr 3 kpg 1.290📌          a supplier lot: supplier, gram, (edition), pieces, buy price per piece
//   - iksan 1 kpg 1.297 (24/11)          a customer line: customer, (edition), pieces, sell price, (order date)
//   💥 Pass                              end of one product block
//
// Prices are in thousands of rupiah. Lots are matched to customers by edition (year, brand) first, then in order.
import { norm, type CustomerRec, type GoldType, type Product } from './domain';
import { itemName, matchProduct, parseMoney } from './wa';

export type Lot = { supplier: string; variant: string; qty: number; price: number; raw: string };
export type Demand = { customer: string; variant: string; qty: number; price: number; date: string | null; mark: boolean; raw: string };
export type Block = { gram: number; lots: Lot[]; demands: Demand[]; closed: boolean };
export type Recap = { date: string | null; blocks: Block[]; unread: string[] };

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, ags: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12 };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const GRAM = /(\d+(?:[.,]\d+)?)\s*(?:gr|gram|g)\b/i;
const QTY = /(\d+)\s*(?:kpg|keping|pcs|kp|lbr|lembar)\b/i;
const PRICE = /(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?!.*\d{1,3}[.,]\d{3})/; // the last price-looking number on the line
const VARIANT = /\b(19[89]\d|20[0-4]\d|antam|ubs|emasku|galeri\s?24|lotus|hartadinata|pegadaian|retro|cetak\s?lama|cetak\s?baru)\b/gi;
const variantOf = (s: string) => [...s.matchAll(VARIANT)].map(m => m[1].toLowerCase().replace(/\s+/g, '')).join(' ');
const clean = (s: string) => s.replace(/[*_~]/g, '').replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, ' ').replace(/\s+/g, ' ').trim();

/** The recap's own date: "26 nov 2026", "26/11/2026", "26-11-26". */
function dateOf(line: string): string | null {
  const a = line.match(/\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\b/i);
  if (a && MONTHS[a[2].toLowerCase()]) return iso(+a[3], MONTHS[a[2].toLowerCase()], +a[1]);
  const b = line.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (b) return iso(b[3].length === 2 ? 2000 + +b[3] : +b[3], +b[2], +b[1]);
  return null;
}

export function parseRecap(text: string): Recap {
  const out: Recap = { date: null, blocks: [], unread: [] };
  let cur = null as Block | null;
  const block = () => (cur ??= (out.blocks.push({ gram: 0, lots: [], demands: [], closed: false }), out.blocks[out.blocks.length - 1]));
  for (const raw of text.split(/\r?\n/)) {
    const hasFlower = /🌼|🌸|🌻|\u{1F33C}/u.test(raw), isDemand = /^\s*[-–•]\s*/.test(raw);
    const line = clean(raw);
    if (!line) continue;
    if (/\bpass\b/i.test(line) || /💥/u.test(raw)) { if (cur) cur.closed = true; cur = null; continue; }
    if (!out.date && !hasFlower && !isDemand) { const d = dateOf(line); if (d) { out.date = d; continue; } }
    if (/^perincian\b/i.test(line)) continue;
    if (hasFlower || (!isDemand && GRAM.test(line) && PRICE.test(line))) {
      const g = line.match(GRAM), price = line.match(PRICE);
      if (!g || !price) { out.unread.push(raw.trim()); continue; }
      const gram = parseFloat(g[1].replace(',', '.'));
      const b = block();
      if (b.gram && b.gram !== gram) { cur = null; } // a lot of another gram starts a new block
      const bb = block(); bb.gram ||= gram;
      const supplier = line.slice(0, g.index).trim();
      const rest = line.slice(g.index! + g[0].length);
      bb.lots.push({ supplier: supplier || 'Supplier', variant: variantOf(rest), qty: parseInt(rest.match(QTY)?.[1] ?? '1', 10), price: parseMoney(price[1]), raw: raw.trim() });
      continue;
    }
    if (isDemand) {
      const body = line.replace(/^[-–•]\s*/, '');
      const price = body.match(PRICE), qty = body.match(QTY);
      if (!price) { out.unread.push(raw.trim()); continue; }
      const dm = body.match(/\((\d{1,2})[/-](\d{1,2})\)/);
      const head = body.slice(0, qty?.index ?? price.index).replace(VARIANT, ' ').replace(/[-–]+\s*$/, '').replace(/\s+/g, ' ').trim();
      block().demands.push({ customer: head ? head.replace(/\b\w/g, c => c.toUpperCase()) : 'Tanpa nama', variant: variantOf(body.slice(0, price.index)), qty: parseInt(qty?.[1] ?? '1', 10),
        price: parseMoney(price[1]), date: dm ? `${dm[2]}/${dm[1]}` : null, mark: /✅|✔/u.test(raw), raw: raw.trim() });
      continue;
    }
    out.unread.push(raw.trim());
  }
  return out;
}

// ---------- recap -> orders ----------
export type ImportItem = { name: string; gram: number; qty: number; price: number; goldType: GoldType; productId: string | null; purchases: { supplier: string; amount: number }[]; short: number };
export type ImportDraft = { key: string; customer: string; customerId: string | null; date: string; items: ImportItem[]; marked: boolean };
export type ImportPlan = { date: string; orders: ImportDraft[]; issues: string[]; unread: string[]; newSuppliers: string[]; newCustomers: string[]; newProducts: string[] };

/** At most one letter added, removed or changed. */
function close(a: string, b: string) {
  if (a === b || Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 3) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** "24/11" in a recap dated 26 Nov 2026 is 24 Nov 2026; "28/12" in a January recap is last year. */
function dayOf(dm: string | null, recap: string) {
  if (!dm) return recap;
  const [m, d] = dm.split('/').map(Number), [y, rm] = recap.split('-').map(Number);
  return iso(m > rm ? y - 1 : y, m, d);
}

export function planImport(r: Recap, customers: CustomerRec[], products: Product[], suppliers: string[], today: string): ImportPlan {
  const date = r.date ?? today;
  const issues: string[] = [];
  const orders = new Map<string, ImportDraft>();
  const cust = new Map(customers.map(c => [norm(c.name), c]));
  r.blocks.forEach((b, bi) => {
    const label = `${String(b.gram).replace('.', ',')} gr`;
    if (!b.gram) { issues.push(`Blok ${bi + 1}: gramasi tidak terbaca, pelanggan di blok ini dilewati.`); return; }
    // Every piece bought, in order; customers take pieces of their own edition first.
    const pieces = b.lots.flatMap(l => Array.from({ length: l.qty }, () => ({ ...l, used: false })));
    const supply = pieces.length, demand = b.demands.reduce((s, d) => s + d.qty, 0);
    if (!b.lots.length) issues.push(`${label}: tidak ada baris supplier (🌼), pembelian tidak tercatat.`);
    else if (supply !== demand) issues.push(`${label}: stok supplier ${supply} keping, pesanan ${demand} keping.`);
    if (!b.closed) issues.push(`${label}: blok tidak diakhiri "Pass".`);
    for (const d of b.demands) {
      const take = (fit: (p: typeof pieces[number]) => boolean) => pieces.filter(p => !p.used && fit(p));
      const got: typeof pieces = [];
      for (const pool of [take(p => p.variant === d.variant), take(p => !p.variant || !d.variant), take(() => true)])
        for (const p of pool) { if (got.length >= d.qty) break; if (!p.used) { p.used = true; got.push(p); } }
      const bySup = new Map<string, number>();
      got.forEach(p => bySup.set(p.supplier, (bySup.get(p.supplier) ?? 0) + p.price));
      const name = itemName(`${d.variant}`, b.gram);
      const prod = matchProduct(name, b.gram, products);
      const day = dayOf(d.date, date), key = `${norm(d.customer)}|${day}`;
      const o = orders.get(key) ?? { key, customer: d.customer, customerId: cust.get(norm(d.customer))?.id ?? null, date: day, items: [], marked: false };
      o.marked ||= d.mark;
      o.items.push({ name: prod?.name ?? name, gram: b.gram, qty: d.qty, price: d.price, goldType: prod?.goldType ?? 'ANYAR', productId: prod?.id ?? null,
        purchases: [...bySup].map(([supplier, amount]) => ({ supplier, amount })), short: d.qty - got.length });
      orders.set(key, o);
    }
  });
  // Likely typos of one supplier ("Hery" and "Herry"): names one letter apart.
  const names = [...new Map([...suppliers, ...r.blocks.flatMap(b => b.lots.map(l => l.supplier))].map(n => [norm(n), n])).values()];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++)
    if (close(norm(names[i]), norm(names[j]))) issues.push(`Supplier "${names[i]}" dan "${names[j]}" mirip. Kalau orangnya sama, samakan tulisannya di teks sebelum mengimpor.`);
  const list = [...orders.values()].sort((a, b) => a.date.localeCompare(b.date) || a.customer.localeCompare(b.customer));
  const known = new Set(suppliers.map(norm)), prodKnown = new Set(products.map(p => norm(p.name)));
  const uniq = (xs: string[]) => [...new Map(xs.map(x => [norm(x), x])).values()];
  return {
    date, orders: list, issues, unread: r.unread,
    newSuppliers: uniq(r.blocks.flatMap(b => b.lots.map(l => l.supplier)).filter(s => !known.has(norm(s)))),
    newCustomers: uniq(list.filter(o => !o.customerId).map(o => o.customer)),
    newProducts: uniq(list.flatMap(o => o.items.filter(i => !i.productId && !prodKnown.has(norm(i.name))).map(i => i.name))),
  };
}

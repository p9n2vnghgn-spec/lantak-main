// Deterministic sample data, ported from the prototype. Used by the seed script and by demo mode
// (when Supabase keys are not configured). All of it is invented; never present it as real figures.
import { tariff, pathFor, type Order, type Item, type CashEntry, type Status, type Account } from './domain';
import { startOfDay, gramTxt } from './format';

export const ADMIN = 'admin@lantak.id';

function mulberry(a: number) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const NAMES = ['Siti Rahmawati', 'Budi Santoso', 'Dewi Lestari', 'Andi Pratama', 'Rina Kusuma', 'Hendra Wijaya', 'Nur Aisyah', 'Fajar Nugroho', 'Maya Sari', 'Rizky Ramadhan', 'Lina Marlina', 'Agus Setiawan', 'Yuni Astuti', 'Dimas Saputra', 'Ratna Dewi', 'Irfan Hakim', 'Wulan Sari', 'Bayu Firmansyah', 'Putri Handayani', 'Eko Prasetyo', 'Hj. Nurhayati', 'Ko Steven', 'Bu Endang', 'Teddy Kurniawan'];
const SUPPLIERS = ['Toko Mas Sinar', 'Ko Hendrik', 'Galeri Melawai', 'Bu Lia Cikini', 'Mas Anwar Pasar Baru'];
const STREETS = ['Jl. Kemang Raya No. 12, Jakarta Selatan', 'Jl. Dago No. 88, Bandung', 'Jl. Pemuda No. 41, Semarang', 'Perum Griya Asri Blok C3, Bekasi', 'Jl. Gatot Subroto No. 5, Medan', 'Jl. Diponegoro No. 19, Surabaya', 'Jl. Margonda Raya No. 210, Depok'];
const NOTES = ['Mohon dibungkus rapi', 'Kirim setelah jam 5 sore', 'Untuk hadiah, tanpa nota harga', '', '', '', ''];
const CANCEL = ['Pelanggan membatalkan, dana dikembalikan via transfer', 'Barang tidak ditemukan sebelum tenggat', 'Transfer tidak masuk dalam 24 jam'];
const BASE = 2390000;
const prem = (g: number) => g < 1 ? 1.09 : g < 2 ? 1.05 : g < 5 ? 1.03 : g < 10 ? 1.02 : 1.01;
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split('');
const roundK = (n: number) => Math.round(n / 1000) * 1000;

export function sampleData(now = Date.now()): { orders: Order[]; manualCash: CashEntry[] } {
  const R = mulberry(20261125);
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const between = (a: number, b: number) => a + Math.floor(R() * (b - a + 1));
  const makeCode = (t: number) => {
    const d = new Date(t);
    return `EMS-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${Array.from({ length: 4 }, () => pick(ALPH)).join('')}`;
  };
  const orders: Order[] = [];

  for (let i = 0; i < 150; i++) {
    const daysAgo = i < 13 ? 0 : i < 20 ? 1 : i < 44 ? between(2, 9) : between(10, 58);
    const createdAt = now - daysAgo * 864e5 - between(6, daysAgo ? 700 : 420) * 6e4;
    const source: 'wa' | 'manual' = R() < .34 ? 'wa' : 'manual';
    const nItems = R() < .62 ? 1 : R() < .7 ? 2 : 3;
    const items: Item[] = [];
    for (let k = 0; k < nItems; k++) {
      const gram = pick([0.5, 1, 1, 2, 3, 5, 5, 10, 10, 25, 50, 100]);
      const qty = gram >= 25 ? 1 : between(1, 3);
      const goldType = source === 'wa' && R() < .4 ? 'RANDOM' : 'ANYAR';
      const ujroh = tariff(goldType, gram, 'TITIP_BELI')!;
      const price = roundK(gram * BASE * prem(gram)) + ujroh;
      items.push({ id: `it${i}-${k}`, name: source === 'manual' ? `Logam Mulia Antam ${gramTxt(gram)}` : `Logam Mulia ${String(gram).replace('.', ',')}`, gram, qty, price, ujroh, goldType, needsSourcing: source === 'manual' && R() < .45 });
    }
    const name = pick(NAMES);
    const code = makeCode(createdAt);
    const o: Order = {
      id: String(1000 + i), code, source, txType: 'TITIP_BELI', createdAt, items, status: 'MENUNGGU_PEMBAYARAN',
      customer: { name, phone: '08' + between(11, 59) + String(between(10000000, 99999999)), address: source === 'manual' ? pick(STREETS) : '-', note: source === 'manual' ? pick(NOTES) : 'Input manual (WA)', postal: source === 'manual' ? String(between(10110, 60299)) : '' },
      total: items.reduce((s, it) => s + it.price * it.qty, 0), purchases: [], events: [], shipments: [], paySplit: [], paidAt: null, verifiedBy: null, proof: null, cancelReason: null, sourcingDeadline: null,
    };
    const path = pathFor(o);
    let target: Status;
    if (source === 'wa') target = R() < .78 ? 'SELESAI' : 'DIBAYAR';
    else {
      const fresh = daysAgo === 0, r = R();
      target = daysAgo > 9 ? (r < .9 ? 'SELESAI' : 'DIBATALKAN') : fresh ? (r < .32 ? 'MENUNGGU_PEMBAYARAN' : r < .55 ? 'DIBAYAR' : r < .72 ? 'SOURCING' : r < .86 ? 'DIKIRIM' : 'SELESAI')
        : (r < .06 ? 'MENUNGGU_PEMBAYARAN' : r < .14 ? 'SOURCING' : r < .24 ? 'DIBELI' : r < .32 ? 'TIBA_DI_KANTOR' : r < .5 ? 'DIKIRIM' : r < .9 ? 'SELESAI' : 'DIBATALKAN');
      if (!path.includes(target) && target !== 'DIBATALKAN') target = 'DIKIRIM';
    }
    let t = createdAt;
    const cut = target === 'DIBATALKAN' ? between(1, 2) : path.indexOf(target) + 1;
    path.slice(0, cut).forEach((s, idx) => {
      if (idx) t = Math.min(now - 6e4 * (path.length - idx), t + between(20, daysAgo ? 900 : 70) * 6e4);
      o.events.push({ status: s, at: t, by: ADMIN });
    });
    if (target === 'DIBATALKAN') { t += between(30, 400) * 6e4; o.events.push({ status: 'DIBATALKAN', at: Math.min(t, now - 6e4), by: ADMIN }); o.cancelReason = pick(CANCEL); }
    o.status = o.events[o.events.length - 1].status;
    const paid = o.events.find(e => e.status === 'DIBAYAR');
    if (paid) { o.paidAt = paid.at; o.verifiedBy = ADMIN; o.proof = (source === 'wa' ? i % 2 === 0 : R() < .8) ? 'bukti-transfer.jpg' : null; }
    if (o.status === 'SOURCING') { const s = o.events.find(e => e.status === 'SOURCING')!; o.sourcingDeadline = s.at + (R() < .25 ? 2 : 24) * 36e5 - (R() < .25 ? 30 * 36e5 : 0); }
    const evAt = (s: Status) => o.events.find(e => e.status === s)?.at;
    if (source === 'wa') {
      o.purchases = items.map((it, k) => ({ id: `p${i}-${k}`, split: [], supplier: pick(SUPPLIERS), itemId: it.id, at: o.paidAt!, amount: (it.price - it.ujroh - roundK(it.gram * between(8, 40) * 1000)) * it.qty, proof: R() < .6 ? 'bukti-tf-keluar.jpg' : null }));
    } else {
      if (o.paidAt) items.filter(x => !x.needsSourcing).forEach((it, k) => o.purchases.push({ id: `p${i}-r${k}`, split: [], supplier: pick(SUPPLIERS), itemId: it.id, at: o.paidAt!, amount: (it.price - it.ujroh - roundK(it.gram * between(12, 40) * 1000)) * it.qty, proof: R() < .85 ? 'bukti-tf-keluar.jpg' : null }));
      const dibeli = evAt('DIBELI');
      if (dibeli) {
        const amt = items.filter(x => x.needsSourcing).reduce((s, it) => s + (it.price - it.ujroh - roundK(it.gram * between(10, 45) * 1000)) * it.qty, 0);
        o.purchases.push({ id: `p${i}`, split: [], supplier: pick(SUPPLIERS), itemId: null, at: dibeli, amount: amt, proof: R() < .5 ? 'bukti-tf-keluar.jpg' : null });
      }
    }
    const tiba = evAt('TIBA_DI_KANTOR'), kirim = evAt('DIKIRIM');
    if (tiba) o.shipments.push({ leg: 1, at: tiba, cost: between(10, 25) * 1000, account: null, byCustomer: false });
    if (kirim) o.shipments.push({ leg: 2, at: kirim, cost: between(14, 48) * 1000, account: null, byCustomer: false });
    orders.push(o);
  }

  // History since 1 January last year, all finished: enough for annual tax bookkeeping.
  const H = mulberry(7731), hp = <T,>(a: T[]) => a[Math.floor(H() * a.length)], hb = (a: number, b: number) => a + Math.floor(H() * (b - a + 1));
  const y0 = new Date(now).getFullYear() - 1, start = new Date(y0, 0, 2).getTime(), end = startOfDay(now) - 60 * 864e5;
  let n = 0;
  for (let day = start; day < end; day += 864e5) {
    const thisYear = new Date(day).getFullYear() > y0;
    const r = H(), count = thisYear ? (r < .22 ? 2 : r < .78 ? 1 : 0) : (r < .1 ? 2 : r < .5 ? 1 : 0);
    for (let c = 0; c < count; c++) {
      const createdAt = day + hb(9 * 60, 19 * 60) * 6e4, source: 'wa' | 'manual' = H() < .6 ? 'wa' : 'manual';
      const progress = (createdAt - start) / (end - start), base = BASE * (.8 + .2 * progress);
      const items: Item[] = Array.from({ length: H() < .7 ? 1 : 2 }, (_, k) => {
        const gram = hp([5, 10, 10, 25, 25, 50, 50, 100]), qty = gram >= 50 ? 1 : hb(1, 2);
        const goldType = source === 'wa' && H() < .4 ? 'RANDOM' : 'ANYAR', ujroh = tariff(goldType, gram, 'TITIP_BELI')!;
        return { id: `h${n}-${k}`, name: source === 'manual' ? `Logam Mulia Antam ${gramTxt(gram)}` : `Logam Mulia ${String(gram).replace('.', ',')}`, gram, qty, price: roundK(gram * base * prem(gram)) + ujroh, ujroh, goldType, needsSourcing: false };
      });
      const paidAt = createdAt + hb(5, 90) * 6e4, doneAt = paidAt + hb(1, 3) * 864e5;
      const cancelled = H() < .04;
      const o: Order = {
        id: String(3000 + n), code: '', source, txType: 'TITIP_BELI', createdAt, items,
        customer: { name: hp(NAMES), phone: '08' + hb(11, 59) + String(hb(10000000, 99999999)), address: source === 'manual' ? hp(STREETS) : '-', note: source === 'manual' ? '' : 'Input manual (WA)', postal: '' },
        total: items.reduce((s, it) => s + it.price * it.qty, 0), status: cancelled ? 'DIBATALKAN' : 'SELESAI',
        paidAt, verifiedBy: ADMIN, proof: H() < .82 ? 'bukti-transfer.jpg' : null, cancelReason: cancelled ? hp(CANCEL) : null, sourcingDeadline: null,
        events: [{ status: 'DIBAYAR', at: paidAt, by: ADMIN }], shipments: [], purchases: [], paySplit: [],
      };
      if (source === 'manual') o.events.push({ status: 'DIKIRIM', at: paidAt + 864e5, by: ADMIN });
      o.events.push({ status: cancelled ? 'DIBATALKAN' : 'SELESAI', at: doneAt, by: ADMIN });
      o.purchases = items.map((it, k) => ({ id: `hp${n}-${k}`, split: [], supplier: hp(SUPPLIERS), itemId: it.id, at: paidAt, amount: (it.price - it.ujroh - roundK(it.gram * hb(28, 62) * 1000)) * it.qty, proof: H() < .8 ? 'bukti-tf-keluar.jpg' : null }));
      if (source === 'manual') o.shipments.push({ leg: 2, at: paidAt + 864e5, cost: hb(14, 48) * 1000, account: null, byCustomer: false });
      orders.push(o); n++;
    }
  }
  // codes for history orders use the main generator's sequence, as in the prototype
  orders.filter(o => !o.code).forEach(o => { o.code = makeCode(o.createdAt); });
  orders.sort((a, b) => b.createdAt - a.createdAt);

  const d = new Date(now), y = d.getFullYear(), m = d.getMonth();
  const manualCash: CashEntry[] = ([
    { type: 'IN', amount: 1500000000, at: new Date(y - 1, 0, 1, 9).getTime(), desc: 'Setoran modal kerja' },
    { type: 'OUT', amount: 8500000, at: new Date(y, m - 1, 1, 10).getTime(), desc: 'Sewa ruko bulanan' },
    { type: 'OUT', amount: 12000000, at: new Date(y, m - 1, 28, 16).getTime(), desc: 'Gaji staf' },
    { type: 'OUT', amount: 8500000, at: new Date(y, m, 1, 10).getTime(), desc: 'Sewa ruko bulanan' },
  ] as const).filter(x => x.at < now).map((x, i) => ({ id: `m${i}`, type: x.type, source: 'Manual' as const, amount: x.amount, at: x.at, desc: x.desc, ref: null, by: ADMIN, account: null, transfer: null }));

  // Accounts start 30 days ago: everything paid since then says which account it went through.
  // Assigned without the random generator, so the orders above stay exactly as they were.
  const open = startOfDay(now - 30 * 864e5), ACC = ['1', '2', '3'];
  orders.forEach((o, i) => {
    if (o.paidAt && o.paidAt >= open) {
      const part = roundK(o.total * .6);
      o.paySplit = i % 9 === 4 && o.total > 4e6 ? [{ accountId: '1', amount: part }, { accountId: '2', amount: o.total - part }] : [{ accountId: ACC[i % 3], amount: o.total }];
    }
    o.purchases.forEach((p, k) => { if (p.at >= open) p.split = [{ accountId: ACC[(i + k) % 3], amount: p.amount }]; });
    o.shipments.forEach(sh => { if (sh.at >= open) sh.account = '3'; });
  });
  const day = (back: number, h: number) => startOfDay(now - back * 864e5) + h * 36e5;
  const extra: CashEntry[] = [
    { id: 'mt1o', type: 'OUT', source: 'Pindah Dana', amount: 150000000, at: day(9, 11), desc: 'Pindah dana ke Mandiri', ref: null, by: ADMIN, account: '1', transfer: 't1' },
    { id: 'mt1i', type: 'IN', source: 'Pindah Dana', amount: 150000000, at: day(9, 11), desc: 'Pindah dana dari BCA', ref: null, by: ADMIN, account: '2', transfer: 't1' },
    { id: 'mb1', type: 'OUT', source: 'Biaya Bank', amount: 6500, at: day(9, 11), desc: 'Biaya transfer antar bank', ref: null, by: ADMIN, account: '1', transfer: null },
    { id: 'mb2', type: 'OUT', source: 'Biaya Bank', amount: 15000, at: day(3, 8), desc: 'Biaya administrasi bulanan', ref: null, by: ADMIN, account: '3', transfer: null },
  ];
  manualCash.push(...extra.filter(x => x.at < now));
  return { orders, manualCash };
}

/** Demo accounts (invented). */
export function sampleAccounts(now = Date.now()): Account[] {
  const openingAt = startOfDay(now - 30 * 864e5);
  return [
    { id: '1', name: 'BCA', last4: '4821', holder: 'Lantak Emas', opening: 420000000, openingAt, active: true, sort: 0 },
    { id: '2', name: 'Mandiri', last4: '0937', holder: 'Lantak Emas', opening: 260000000, openingAt, active: true, sort: 1 },
    { id: '3', name: 'BRI', last4: '5512', holder: 'Lantak Emas', opening: 185000000, openingAt, active: true, sort: 2 },
  ];
}

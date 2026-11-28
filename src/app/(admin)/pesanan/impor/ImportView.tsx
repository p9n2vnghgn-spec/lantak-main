'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { accountLabel, type CustomerRec, type Product, type Supplier } from '@/lib/domain';
import { rp, todayISO, gramTxt } from '@/lib/format';
import { parseRecap, planImport, type ImportPlan } from '@/lib/recap';
import { useToast } from '@/components/ui';
import { useActiveAccounts, useDefaultAccount } from '@/components/accounts';
import { RememberBox } from '@/components/master';
import { importRecap, type ImportOrder } from '@/app/actions';

type St = ImportOrder['status'];
const STATUSES: [St, string][] = [['DIBAYAR', 'Dibayar'], ['SELESAI', 'Selesai'], ['MENUNGGU_PEMBAYARAN', 'Menunggu bayar']];
const SAMPLE = 'Perincian order\n*26 nov 2026*\n🌼 Acin 0.5gr 3 kpg 1.290📌\n- iksan 1 kpg 1.297 (24/11)\n- ayu 2 kpg 1.298 (25/11)\n💥 Pass';

/** Paste the WhatsApp recap, check what was read, then create the orders in one go.
 *  Everything is read on this device; nothing leaves Lantak's own server. */
export default function ImportView({ customers, products, suppliers, demo }: { customers: CustomerRec[]; products: Product[]; suppliers: Supplier[]; demo: boolean }) {
  const router = useRouter(), toast = useToast();
  const [pending, start] = useTransition();
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [status, setStatus] = useState<Record<string, St>>({});
  const [skip, setSkip] = useState<string[]>([]);
  const [off, setOff] = useState<string[]>([]); // new data the admin chose not to save
  const active = useActiveAccounts(), defIn = useDefaultAccount('in'), defOut = useDefaultAccount('out');
  const [payAcc, setPayAcc] = useState<string | null>(null), [buyAcc, setBuyAcc] = useState<string | null>(null);

  const read = () => {
    const p = planImport(parseRecap(text), customers, products, suppliers.map(s => s.name), todayISO());
    setPlan(p); setStatus({}); setSkip([]); setOff([]);
    toast(p.orders.length ? `Terbaca ${p.orders.length} pesanan dari ${new Set(p.orders.map(o => o.customer)).size} pelanggan. Periksa sebelum mengimpor.` : 'Tidak ada pesanan yang terbaca. Cek formatnya.', p.orders.length ? 'ph-magic-wand' : 'ph-warning');
  };
  const chosen = plan?.orders.filter(o => !skip.includes(o.key)) ?? [];
  const stOf = (k: string): St => status[k] ?? 'DIBAYAR';
  const sum = (f: (o: ImportPlan['orders'][number]) => number) => chosen.reduce((s, o) => s + f(o), 0);
  const omzet = sum(o => o.items.reduce((s, i) => s + i.price * i.qty, 0));
  const modal = sum(o => o.items.reduce((s, i) => s + i.purchases.reduce((a, p) => a + p.amount, 0), 0));
  const keepOn = (n: string) => !off.includes(n);
  const flip = (n: string) => setOff(o => o.includes(n) ? o.filter(x => x !== n) : [...o, n]);
  const pay = payAcc ?? defIn, buy = buyAcc ?? defOut;

  const run = () => plan && start(async () => {
    const r = await importRecap({
      recapDate: plan.date, payAccount: active.length ? pay || null : null, buyAccount: active.length ? buy || null : null,
      newCustomers: plan.newCustomers.filter(keepOn), newSuppliers: plan.newSuppliers.filter(keepOn), newProducts: plan.newProducts.filter(keepOn),
      orders: chosen.map(o => ({ customer: o.customer, customerId: o.customerId, date: o.date, status: stOf(o.key),
        items: o.items.map(i => ({ name: i.name, gram: i.gram, qty: i.qty, price: i.price, goldType: i.goldType, purchases: i.purchases })) })),
    });
    if (!r.ok) { toast(r.message, 'ph-warning'); return; }
    toast(`${r.created} pesanan diimpor${r.failed?.length ? `, ${r.failed.length} gagal: ${r.failed[0]}` : ''}.`, r.failed?.length ? 'ph-warning' : 'ph-check-circle', 'IMPOR_PERINCIAN');
    router.push('/pesanan');
  });

  return (
    <>
      <Link className="back" href="/pesanan"><i className="ph ph-arrow-left" />Semua pesanan</Link>
      <div className="head"><div><h1>Impor perincian</h1></div></div>

      <section className="card imp-paste">
        <div className="card-h"><h2>Tempel perincian order dari WhatsApp</h2></div>
        <div className="card-b nf">
          <textarea className="nf-paste" rows={10} value={text} placeholder={SAMPLE} onChange={e => { setText(e.target.value); }} />
          <div className="nf-row"><button className="btn btn-primary" disabled={!text.trim()} onClick={read}><i className="ph ph-magic-wand" />Baca perincian</button>
            <span className="hint"><i className="ph ph-shield-check" />Dibaca di aplikasi ini saja, tidak dikirim ke layanan lain.</span></div>
        </div>
      </section>

      {plan && (
        <>
          <div className="strip lap-strip">
            <div><span className="k">Pesanan</span><span className="v num">{chosen.length}</span></div>
            <div><span className="k">Omzet</span><span className="v num">{rp(omzet)}</span></div>
            <div><span className="k">Pembelian supplier</span><span className="v num">{rp(modal)}</span></div>
            <div><span className="k">Laba</span><span className={`v num ${omzet - modal < 0 ? 'loss' : 'gain'}`}>{rp(omzet - modal)}</span></div>
          </div>

          {(plan.issues.length > 0 || plan.unread.length > 0) && (
            <section className="card imp-issues">
              <div className="card-h"><h2><i className="ph ph-warning" /> Periksa dulu</h2></div>
              <ul>{plan.issues.map(x => <li key={x}>{x}</li>)}{plan.unread.map(x => <li key={x}>Baris tidak terbaca: <code>{x}</code></li>)}</ul>
            </section>
          )}

          <section className="card imp-opts">
            <div className="card-h"><h2>Pengaturan impor</h2><span className="sub">tanggal perincian {new Date(`${plan.date}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
            <div className="card-b imp-opts-b">
              <label className="field"><span>Semua pesanan jadi</span>
                <select value="" onChange={e => { const v = e.target.value as St; if (v) setStatus(Object.fromEntries(plan.orders.map(o => [o.key, v]))); }}>
                  <option value="">Pilih status…</option>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              {active.length > 0 && <>
                <label className="field"><span>Pembayaran masuk ke</span><select value={pay} onChange={e => setPayAcc(e.target.value)}>{active.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
                <label className="field"><span>Pembelian dibayar dari</span><select value={buy} onChange={e => setBuyAcc(e.target.value)}>{active.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}</option>)}</select></label>
              </>}
            </div>
            <div className="card-b"><RememberBox things={[
              ...plan.newCustomers.map(n => ({ kind: 'Pelanggan baru', name: n, on: keepOn(n), toggle: () => flip(n) })),
              ...plan.newSuppliers.map(n => ({ kind: 'Supplier baru', name: n, on: keepOn(n), toggle: () => flip(n) })),
              ...plan.newProducts.map(n => ({ kind: 'Barang baru', name: n, on: keepOn(n), toggle: () => flip(n) })),
            ]} /></div>
          </section>

          <div className="table-wrap">
            <table className="imp-t">
              <thead><tr><th /><th>Pelanggan</th><th>Tanggal</th><th>Barang</th><th className="r">Total</th><th className="r">Beli ke supplier</th><th>Status</th></tr></thead>
              <tbody>{plan.orders.map(o => {
                const total = o.items.reduce((s, i) => s + i.price * i.qty, 0), cost = o.items.reduce((s, i) => s + i.purchases.reduce((a, p) => a + p.amount, 0), 0), out = skip.includes(o.key);
                return (
                  <tr key={o.key} className={out ? 'off' : ''}>
                    <td><input type="checkbox" aria-label={`Impor pesanan ${o.customer}`} checked={!out} onChange={() => setSkip(s => out ? s.filter(x => x !== o.key) : [...s, o.key])} /></td>
                    <td><b>{o.customer}</b>{o.marked && <span className="tag imp-mark" title="Ditandai ✅ di perincian">✅</span>}<div className="small muted">{o.customerId ? 'pelanggan lama' : 'pelanggan baru'}</div></td>
                    <td className="num small">{new Date(`${o.date}T12:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</td>
                    <td><ul className="imp-items">{o.items.map((i, k) => <li key={k}><span>{i.name} <span className="muted">× {i.qty} @ {rp(i.price)}</span></span>
                      <span className="small muted">{i.purchases.map(p => `${p.supplier} ${rp(p.amount)}`).join(' + ') || 'tanpa supplier'}{i.short > 0 && <b className="loss"> · kurang {i.short} keping</b>}</span></li>)}</ul></td>
                    <td className="r num">{rp(total)}</td>
                    <td className="r num">{rp(cost)}<div className={`small ${total - cost < 0 ? 'loss' : 'gain'}`}>laba {rp(total - cost)}</div></td>
                    <td><select className="sel" aria-label={`Status ${o.customer}`} value={stOf(o.key)} disabled={out} onChange={e => setStatus(s => ({ ...s, [o.key]: e.target.value as St }))}>
                      {STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
                  </tr>);
              })}</tbody>
            </table>
          </div>

          <div className="imp-foot">
            <span className="hint"><i className="ph ph-info" />Pesanan Dibayar dan Selesai langsung mencatat kas masuk dan pembelian supplier. Nomor HP pelanggan baru bisa dilengkapi di Data master.</span>
            <button className="btn btn-primary" disabled={pending || !chosen.length} onClick={run}><i className="ph ph-download-simple" />{pending ? 'Mengimpor…' : `Impor ${chosen.length} pesanan`}{demo && <span className="demo-tag" title="Mode demo: tidak tersimpan">Demo</span>}</button>
          </div>
        </>
      )}
      {!plan && <p className="muted small imp-help">Format yang dikenali: baris tanggal, baris supplier diawali 🌼 (nama, gram, jumlah keping, harga beli), baris pelanggan diawali tanda - (nama, tahun/merek bila ada, jumlah keping, harga jual, tanggal pesan), dan 💥 Pass di akhir tiap barang. Harga ditulis dalam ribuan. Contoh: {gramTxt(0.5)}, 3 kpg, 1.290 = Rp1.290.000.</p>}
    </>
  );
}

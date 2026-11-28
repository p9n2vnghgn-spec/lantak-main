'use client';
import { useState } from 'react';
import { needsSourcing, type Order } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';
import { useNow } from '@/components/time';
import type { Step } from '@/app/actions';
import type { SplitLeg, Supplier } from '@/lib/domain';
import { RememberBox, Suggest, useNewNames } from '@/components/master';
import { AccountSplit, NO_SPLIT, legsOf, rememberAccount, useActiveAccounts, useDefaultAccount, type SplitState } from '@/components/accounts';

type Props = { order: Order; pending: boolean; held: string | null; onStep: (label: string, audit: string, step: Step) => void; onFinish: () => void; suppliers: Supplier[] };

/** The one thing to do next for this order, with exactly the fields that step records. */
export default function NextStep({ order: o, pending: busy, held, onStep, onFinish, suppliers }: Props) {
  const pending = busy || !!held; // a step waiting out its undo window blocks the next one
  const now = useNow();
  const src = needsSourcing(o);
  const toBuy = o.items.filter(i => i.needsSourcing);
  const [buys, setBuys] = useState(() => toBuy.map(i => ({ itemId: i.id, supplier: '', amount: 0 })));
  const [ship, setShip] = useState({ courier: '', tracking: '', cost: 0 });
  // Which account paid each purchase (possibly split across accounts). Shipping is paid by the customer.
  const [splits, setSplits] = useState<SplitState[]>(() => toBuy.map(() => NO_SPLIT));
  const hasAcc = useActiveAccounts().length > 0;
  const defOut = useDefaultAccount('out');
  const fresh = useNewNames(buys.map(b => b.supplier), suppliers.map(s => s.name));
  const sendShip = (label: string, audit: string, to: 'TIBA_DI_KANTOR' | 'DIKIRIM') => onStep(label, audit, { to, ...ship });

  const head = (title: string, sub: string) => <div className="card-h"><i className="ph ph-arrow-bend-down-right ns-ic" /><h2>{title}</h2><span className="sub">{sub}</span></div>;

  if (o.status === 'DIBAYAR' && o.source === 'wa') return (
    <section className="card ns">{head('Langkah berikutnya: selesai', 'pesanan WA')}
      <div className="card-b ns-b"><p>Pesanan WA selesai setelah dibayar</p>
        <button className="btn btn-primary" disabled={pending} onClick={onFinish}><i className="ph ph-seal-check" />Tandai selesai</button></div>
    </section>);

  if (o.status === 'DIBAYAR' && src) return (
    <section className="card ns">{head('Langkah berikutnya: sourcing', `${toBuy.length} barang dicari ke supplier`)}
      <div className="card-b ns-b"><p>Mulai sourcing untuk menyalakan tenggat. Barang yang perlu dicari: {toBuy.map(i => `${i.name} × ${i.qty}`).join(', ')}.</p>
        <button className="btn btn-primary" disabled={pending} onClick={() => onStep('Sourcing dimulai. Tenggat berjalan.', 'MULAI_SOURCING', { to: 'SOURCING' })}><i className="ph ph-magnifying-glass" />Mulai sourcing</button></div>
    </section>);

  if (o.status === 'SOURCING') {
    const left = o.sourcingDeadline && now !== null ? o.sourcingDeadline - now : null;
    const legs = buys.map((b, k) => legsOf(splits[k], b.amount, defOut, hasAcc));
    const legErr = legs.find((l): l is string => typeof l === 'string');
    const ok = buys.every(b => b.supplier.trim() && b.amount > 0) && !legErr;
    return (
      <section className="card ns">{head('Langkah berikutnya: catat pembelian', left === null ? '' : left > 0 ? `tenggat ${Math.floor(left / 36e5)} jam ${Math.floor(left % 36e5 / 6e4)} mnt lagi` : 'lewat tenggat')}
        <div className="card-b ns-b">
          {toBuy.map((it, k) => (
            <div className="ns-grid" key={it.id}>
              <div className="ns-item"><b>{it.name}</b><span className="muted"> × {it.qty}</span></div>
              <label className="field"><span>Supplier</span><Suggest value={buys[k].supplier} placeholder="Ketik atau pilih" label="Supplier" options={suppliers.filter(s => s.active).map(s => s.name)} onChange={v => setBuys(bs => bs.map((b, j) => j === k ? { ...b, supplier: v } : b))} /></label>
              <label className="field"><span>Dibayar ke supplier</span><span className="money"><em>Rp</em><input inputMode="numeric" value={buys[k].amount ? buys[k].amount.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setBuys(bs => bs.map((b, j) => j === k ? { ...b, amount: parseNum(e.target.value) } : b))} /></span></label>
              <AccountSplit dir="out" label="Dibayar dari" total={buys[k].amount} value={splits[k]} onChange={v => setSplits(ss => ss.map((x, j) => j === k ? v : x))} />
            </div>
          ))}
          <RememberBox things={fresh.fresh.map(n => ({ kind: 'Supplier baru', name: n, on: fresh.isOn(n), toggle: () => fresh.toggle(n) }))} />
          <div className="ns-foot"><span className="hint"><i className={`ph ${legErr && buys.every(b => b.amount > 0) ? 'ph-warning' : 'ph-lightning'}`} />{legErr && buys.every(b => b.amount > 0) ? legErr : `Kas keluar ${rp(buys.reduce((s, b) => s + b.amount, 0))} tercatat otomatis.`}</span>
            <button className="btn btn-primary" disabled={pending || !ok} onClick={() => {
              const first = (legs[0] as SplitLeg[])[0]; if (first) rememberAccount('out', first.accountId);
              onStep('Pembelian dicatat. Kas keluar tercatat.', 'CATAT_PEMBELIAN', { to: 'DIBELI', purchases: buys.map((b, k) => ({ ...b, split: legs[k] as SplitLeg[] })), newSuppliers: fresh.confirmed });
            }}><i className="ph ph-storefront" />Tandai dibeli</button></div>
        </div>
      </section>);
  }

  const shipForm = (leg: 1 | 2) => (
    <>
      <div className="ns-grid">
        <label className="field"><span>Kurir{leg === 1 ? ' (opsional)' : ''}</span><input value={ship.courier} placeholder={leg === 1 ? 'Diantar supplier' : 'JNE, J&T, SiCepat…'} onChange={e => setShip({ ...ship, courier: e.target.value })} /></label>
        <label className="field"><span>No resi{leg === 1 ? ' (opsional)' : ''}</span><input value={ship.tracking} onChange={e => setShip({ ...ship, tracking: e.target.value })} /></label>
        <label className="field"><span>Ongkir (dibayar pelanggan, opsional)</span><span className="money"><em>Rp</em><input inputMode="numeric" value={ship.cost ? ship.cost.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setShip({ ...ship, cost: parseNum(e.target.value) })} /></span></label>
      </div>
      <span className="hint"><i className="ph ph-info" />Ongkir dibayar pelanggan langsung ke kurir. Dicatat sebagai info saja: tidak mengurangi kas dan laba.</span>
    </>
  );

  if (o.status === 'DIBELI') return (
    <section className="card ns">{head('Langkah berikutnya: barang tiba', 'Leg 1, supplier ke kantor')}
      <div className="card-b ns-b">{shipForm(1)}
        <div className="ns-foot"><span /><button className="btn btn-primary" disabled={pending} onClick={() => sendShip('Barang tiba di kantor.', 'BARANG_TIBA', 'TIBA_DI_KANTOR')}><i className="ph ph-buildings" />Tandai tiba di kantor</button></div>
      </div>
    </section>);

  if ((o.status === 'DIBAYAR' && !src) || o.status === 'TIBA_DI_KANTOR') return (
    <section className="card ns">{head('Langkah berikutnya: kirim', 'Leg 2, kantor ke pelanggan')}
      <div className="card-b ns-b">{shipForm(2)}
        <div className="ns-foot"><span /><button className="btn btn-primary" disabled={pending || !ship.courier.trim() || !ship.tracking.trim()} onClick={() => sendShip('Pesanan dikirim.', 'KIRIM_PESANAN', 'DIKIRIM')}><i className="ph ph-truck" />Tandai dikirim</button></div>
      </div>
    </section>);

  if (o.status === 'DIKIRIM') {
    const leg2 = o.shipments.find(s => s.leg === 2);
    return (
      <section className="card ns">{head('Langkah berikutnya: selesai', 'setelah pelanggan menerima')}
        <div className="card-b ns-b"><p>Dalam pengiriman{leg2?.cost ? `, ongkir ${rp(leg2.cost)} dibayar pelanggan` : ''}. Tandai selesai saat barang sudah diterima.</p>
          <button className="btn btn-primary" disabled={pending} onClick={onFinish}><i className="ph ph-seal-check" />Tandai selesai</button></div>
      </section>);
  }
  return null;
}

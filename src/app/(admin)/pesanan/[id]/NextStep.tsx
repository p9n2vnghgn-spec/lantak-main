'use client';
import { useState } from 'react';
import { needsSourcing, type Order } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';
import { useNow } from '@/components/time';
import type { Step } from '@/app/actions';

type Props = { order: Order; pending: boolean; held: string | null; onStep: (label: string, audit: string, step: Step) => void; onFinish: () => void };

/** The one thing to do next for this order, with exactly the fields that step records. */
export default function NextStep({ order: o, pending: busy, held, onStep, onFinish }: Props) {
  const pending = busy || !!held; // a step waiting out its undo window blocks the next one
  const now = useNow();
  const src = needsSourcing(o);
  const toBuy = o.items.filter(i => i.needsSourcing);
  const [buys, setBuys] = useState(() => toBuy.map(i => ({ itemId: i.id, supplier: '', amount: 0 })));
  const [ship, setShip] = useState({ courier: '', tracking: '', cost: 0 });

  const head = (title: string, sub: string) => <div className="card-h"><i className="ph ph-arrow-bend-down-right ns-ic" /><h2>{title}</h2><span className="sub">{sub}</span></div>;

  if (o.status === 'DIBAYAR' && o.source === 'wa') return (
    <section className="card ns">{head('Langkah berikutnya: selesai', 'pesanan WA')}
      <div className="card-b ns-b"><p>Pesanan WhatsApp selesai setelah dibayar.</p>
        <button className="btn btn-primary" disabled={pending} onClick={onFinish}><i className="ph ph-seal-check" />Tandai selesai</button></div>
    </section>);

  if (o.status === 'DIBAYAR' && src) return (
    <section className="card ns">{head('Langkah berikutnya: sourcing', `${toBuy.length} barang dicari ke supplier`)}
      <div className="card-b ns-b"><p>Mulai sourcing untuk menyalakan tenggat. Barang yang perlu dicari: {toBuy.map(i => `${i.name} × ${i.qty}`).join(', ')}.</p>
        <button className="btn btn-primary" disabled={pending} onClick={() => onStep('Sourcing dimulai. Tenggat berjalan.', 'MULAI_SOURCING', { to: 'SOURCING' })}><i className="ph ph-magnifying-glass" />Mulai sourcing</button></div>
    </section>);

  if (o.status === 'SOURCING') {
    const left = o.sourcingDeadline && now !== null ? o.sourcingDeadline - now : null;
    const ok = buys.every(b => b.supplier.trim() && b.amount > 0);
    return (
      <section className="card ns">{head('Langkah berikutnya: catat pembelian', left === null ? '' : left > 0 ? `tenggat ${Math.floor(left / 36e5)} jam ${Math.floor(left % 36e5 / 6e4)} mnt lagi` : 'lewat tenggat')}
        <div className="card-b ns-b">
          {toBuy.map((it, k) => (
            <div className="ns-grid" key={it.id}>
              <div className="ns-item"><b>{it.name}</b><span className="muted"> × {it.qty}</span></div>
              <label className="field"><span>Supplier</span><input value={buys[k].supplier} placeholder="Toko Mas Sinar" onChange={e => setBuys(bs => bs.map((b, j) => j === k ? { ...b, supplier: e.target.value } : b))} /></label>
              <label className="field"><span>Dibayar ke supplier</span><span className="money"><em>Rp</em><input inputMode="numeric" value={buys[k].amount ? buys[k].amount.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setBuys(bs => bs.map((b, j) => j === k ? { ...b, amount: parseNum(e.target.value) } : b))} /></span></label>
            </div>
          ))}
          <div className="ns-foot"><span className="hint"><i className="ph ph-lightning" />Kas keluar {rp(buys.reduce((s, b) => s + b.amount, 0))} tercatat otomatis.</span>
            <button className="btn btn-primary" disabled={pending || !ok} onClick={() => onStep('Pembelian dicatat. Kas keluar tercatat.', 'CATAT_PEMBELIAN', { to: 'DIBELI', purchases: buys })}><i className="ph ph-storefront" />Tandai dibeli</button></div>
        </div>
      </section>);
  }

  const shipForm = (leg: 1 | 2) => (
    <>
      <div className="ns-grid">
        <label className="field"><span>Kurir{leg === 1 ? ' (opsional)' : ''}</span><input value={ship.courier} placeholder={leg === 1 ? 'Diantar supplier' : 'JNE, J&T, SiCepat…'} onChange={e => setShip({ ...ship, courier: e.target.value })} /></label>
        <label className="field"><span>No resi{leg === 1 ? ' (opsional)' : ''}</span><input value={ship.tracking} onChange={e => setShip({ ...ship, tracking: e.target.value })} /></label>
        <label className="field"><span>Ongkir</span><span className="money"><em>Rp</em><input inputMode="numeric" value={ship.cost ? ship.cost.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setShip({ ...ship, cost: parseNum(e.target.value) })} /></span></label>
      </div>
      <span className="hint"><i className="ph ph-lightning" />{ship.cost ? `Kas keluar ${rp(ship.cost)} tercatat otomatis.` : 'Ongkir 0 tidak mencatat kas keluar.'}</span>
    </>
  );

  if (o.status === 'DIBELI') return (
    <section className="card ns">{head('Langkah berikutnya: barang tiba', 'Leg 1, supplier ke kantor')}
      <div className="card-b ns-b">{shipForm(1)}
        <div className="ns-foot"><span /><button className="btn btn-primary" disabled={pending} onClick={() => onStep('Barang tiba di kantor.', 'BARANG_TIBA', { to: 'TIBA_DI_KANTOR', ...ship })}><i className="ph ph-buildings" />Tandai tiba di kantor</button></div>
      </div>
    </section>);

  if ((o.status === 'DIBAYAR' && !src) || o.status === 'TIBA_DI_KANTOR') return (
    <section className="card ns">{head('Langkah berikutnya: kirim', 'Leg 2, kantor ke pelanggan')}
      <div className="card-b ns-b">{shipForm(2)}
        <div className="ns-foot"><span /><button className="btn btn-primary" disabled={pending || !ship.courier.trim() || !ship.tracking.trim()} onClick={() => onStep('Pesanan dikirim.', 'KIRIM_PESANAN', { to: 'DIKIRIM', ...ship })}><i className="ph ph-truck" />Tandai dikirim</button></div>
      </div>
    </section>);

  if (o.status === 'DIKIRIM') {
    const leg2 = o.shipments.find(s => s.leg === 2);
    return (
      <section className="card ns">{head('Langkah berikutnya: selesai', 'setelah pelanggan menerima')}
        <div className="card-b ns-b"><p>Dalam pengiriman{leg2 ? `, ongkir ${rp(leg2.cost)}` : ''}. Tandai selesai saat barang sudah diterima.</p>
          <button className="btn btn-primary" disabled={pending} onClick={onFinish}><i className="ph ph-seal-check" />Tandai selesai</button></div>
      </section>);
  }
  return null;
}

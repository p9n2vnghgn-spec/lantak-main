'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchPurchases } from '@/app/queries';
import { STATUS, norm, type PurchaseRow, type SlimOrder, type Supplier } from '@/lib/domain';
import { rp, hm, startOfDay, monthStart, todayISO } from '@/lib/format';
import { useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import { downloadCsv } from '@/components/cal';
import CountUp, { rpCount, idCount } from '@/components/CountUp';
import { useAccountName } from '@/components/accounts';

type Preset = 'semua' | '7' | '30' | 'bulan';

/** Every supplier purchase in one place: how much went to whom, which still lack a transfer proof,
 *  and which paid orders have no purchase recorded yet. */
export default function PembelianView({ purchases: first, since: firstSince, suppliers, missing }: { purchases: PurchaseRow[]; since: number; suppliers: Supplier[]; missing: SlimOrder[] }) {
  const now = useNow(), toast = useToast(), accName = useAccountName();
  const [preset, setPreset] = useState<Preset>('30');
  const [sup, setSup] = useState('SEMUA');
  const [noProof, setNoProof] = useState(false);
  const [limit, setLimit] = useState(50);
  const [swap, setSwap] = useState(0);
  // Purchases loaded so far (the last 40 days at first); "Semua" fetches the rest from the database.
  const [loaded, setLoaded] = useState({ purchases: first, since: firstSince });
  const wantAll = preset === 'semua';
  const loading = wantAll && loaded.since !== -Infinity;
  useEffect(() => {
    if (!wantAll || loaded.since === -Infinity) return;
    let live = true;
    fetchPurchases(null).then(all => { if (live) setLoaded({ purchases: all, since: -Infinity }); })
      .catch(() => toast('Pembelian lama gagal dimuat.', 'ph-warning'));
    return () => { live = false; };
  }, [wantAll, loaded.since, toast]);
  const purchases = loaded.purchases;
  if (now === null) return <div className="head"><div><h1>Pembelian</h1><p>Menyiapkan…</p></div></div>;

  const s0 = startOfDay(now);
  const from = ({ semua: -Infinity, '7': s0 - 6 * 864e5, '30': s0 - 29 * 864e5, bulan: monthStart() } as Record<Preset, number>)[preset];
  const inRange = purchases.filter(p => p.at >= from);
  const rows = inRange.filter(p => (sup === 'SEMUA' || norm(p.supplier) === sup) && (!noProof || !p.proof));
  const total = rows.reduce((s, p) => s + p.amount, 0);
  const lackProof = inRange.filter(p => !p.proof && (sup === 'SEMUA' || norm(p.supplier) === sup)).length;
  // Per supplier, biggest first (within the range, ignoring the supplier filter so the list stays a menu).
  const bySup = [...inRange.reduce((m, p) => { const k = norm(p.supplier), v = m.get(k) ?? { name: p.supplier, n: 0, sum: 0 }; v.n++; v.sum += p.amount; return m.set(k, v); }, new Map<string, { name: string; n: number; sum: number }>()).entries()]
    .sort((a, b) => b[1].sum - a[1].sum);
  const bump = () => { setSwap(n => n + 1); setLimit(50); };
  const known = new Set(suppliers.map(s => norm(s.name)));

  const exportCsv = () => {
    const name = `Pembelian-Lantak-${todayISO()}.csv`;
    downloadCsv(name, ['Tanggal', 'Supplier', 'Kode pesanan', 'Pelanggan', 'Rekening', 'Nominal', 'Bukti TF'],
      rows.map(p => [new Date(p.at).toLocaleDateString('id-ID'), p.supplier, p.code, p.customer, p.split.map(l => accName(l.accountId) ?? '').join(' + '), p.amount, p.proof ? 'Ada' : 'Belum']));
    toast(`${name} diunduh (${rows.length} pembelian)`, 'ph-file-csv');
  };

  return (
    <>
      <div className="head">
        <div><h1>Pembelian</h1></div>
        <div className="actions"><button className="btn btn-line" disabled={!rows.length} onClick={exportCsv}><i className="ph ph-file-csv" />Ekspor CSV</button></div>
      </div>

      <div className="strip lap-strip">
        <div><span className="k">Total pembelian</span><CountUp className="v num" value={total} format={rpCount} intro={false} /></div>
        <div><span className="k">Transaksi</span><CountUp className="v num" value={rows.length} format={idCount} intro={false} /></div>
        <button className={`strip-btn ${noProof ? 'on' : ''}`} aria-pressed={noProof} onClick={() => { setNoProof(!noProof); bump(); }}>
          <span className="k">Tanpa bukti TF</span><CountUp className={`v num ${lackProof ? 'loss' : ''}`} value={lackProof} format={idCount} intro={false} /></button>
        <a className="strip-btn" href="#belum"><span className="k">Pesanan tanpa pembelian</span><span className={`v num ${missing.length ? 'loss' : ''}`}>{missing.length}</span></a>
      </div>

      <div className="ktools">
        <div className="seg" role="group" aria-label="Rentang">
          {([['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan ini'], ['semua', 'Semua']] as [Preset, string][]).map(([k, l]) =>
            <button key={k} className={preset === k ? 'on' : ''} onClick={() => { if (k !== preset) { setPreset(k); bump(); } }}>{l}</button>)}
        </div>
        <select className="sel" aria-label="Supplier" value={sup} onChange={e => { setSup(e.target.value); bump(); }}>
          <option value="SEMUA">Semua supplier</option>
          {bySup.map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}
        </select>
      </div>

      {bySup.length > 0 && (
        <section className="card sup-sum">
          <div className="card-h"><h2>Per supplier</h2><span className="sub">{bySup.length} supplier</span></div>
          <div className="sup-bars">
            {bySup.slice(0, 8).map(([k, v]) => (
              <button key={k} className={`sup-bar ${sup === k ? 'on' : ''}`} onClick={() => { setSup(sup === k ? 'SEMUA' : k); bump(); }}>
                <span className="sb-n">{v.name}{!known.has(k) && <span className="tag sb-new" title="Belum ada di Data">baru</span>}</span>
                <span className="sb-track"><i style={{ width: `${Math.max(2, v.sum / bySup[0][1].sum * 100)}%` }} /></span>
                <span className="sb-v num">{rp(v.sum)}<span className="muted small"> · {v.n}×</span></span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className={`table-wrap ${loading ? 'loading' : ''}`} aria-busy={loading}>
        <table className="plist">
          <thead><tr><th>Tanggal</th><th>Supplier</th><th>Pesanan</th><th>Rekening</th><th className="r">Nominal</th><th>Bukti TF</th></tr></thead>
          <tbody key={swap}>
            {!rows.length && <tr><td colSpan={6}><div className="empty"><i className="ph ph-storefront" />Belum ada pembelian pada rentang ini.</div></td></tr>}
            {rows.slice(0, limit).map((p, i) => (
              <tr key={p.id} className={swap && i < 14 ? 'swap' : undefined} style={swap && i < 14 ? { '--i': i } as React.CSSProperties : undefined}>
                <td className="when small num">{new Date(p.at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} <span className="muted">{hm(p.at)}</span></td>
                <td><b>{p.supplier}</b></td>
                <td><Link className="code-link" href={`/pesanan/${p.orderId}`}>{p.code}</Link><div className="small muted">{p.customer} · {STATUS[p.status]?.label}</div></td>
                <td>{p.split.length ? <span className="acc-from">{p.split.map(l => <span className="acc-tag" key={l.accountId}><i className="ph ph-bank" />{accName(l.accountId) ?? 'Rekening'}</span>)}</span> : <span className="muted">—</span>}</td>
                <td className="r num">{rp(p.amount)}</td>
                <td>{p.proof ? <span className="yn y"><i className="ph ph-check" />Ada</span> : <Link className="yn n" href={`/pesanan/${p.orderId}`}>Belum</Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length > limit && <button className="more-big" onClick={() => setLimit(limit + 50)}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(50, rows.length - limit)} pembelian berikutnya<span className="muted">{limit} dari {rows.length}</span></button>}
      </div>

      <section className="card missing" id="belum">
        <div className="card-h"><h2>Pesanan dibayar tanpa pembelian</h2><span className="sub">{missing.length ? 'laba dan pajak masih memakai perkiraan' : 'semua lengkap'}</span></div>
        {missing.length ? <ul className="miss-list">
          {missing.slice(0, 60).map(o => (
            <li key={o.id}><Link className="code-link" href={`/pesanan/${o.id}`}>{o.code}</Link><span>{o.name}</span><span className="muted small">{STATUS[o.status].label}</span><span className="num">{rp(o.total)}</span>
              <Link className="btn btn-line btn-sm" href={`/pesanan/${o.id}`}>Catat pembelian</Link></li>))}
        </ul> : <div className="empty"><i className="ph ph-check-circle" />Semua pesanan yang sudah dibayar punya data pembelian.</div>}
      </section>
    </>
  );
}

'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { fetchReportOrders } from '@/app/queries';
import { shopShipping, type Order } from '@/lib/domain';
import { MONTHS, rp, rpMinus, tone, gramTxt, startOfDay, monthStart, isoDate, fromIso, todayISO, niceStep, axisLabel } from '@/lib/format';
import { useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import Info from '@/components/Info';
import CountUp, { intCount, rpCount, rpSignedCount } from '@/components/CountUp';
import { CalHead, Tip, downloadCsv, useWidth, type TipState } from '@/components/cal';

type Preset = 'hari' | 'kemarin' | '7' | 'bulan' | 'custom';
type MRow = ReturnType<typeof marginRow>;
type Day = { t: number; list: MRow[]; jual: number; modal: number; margin: number };

// LAP-4: modal = purchases + shipping; with no purchase data, modal = sale + shipping and margin 0
function marginRow(o: Order) {
  const beli = o.purchases.reduce((s, p) => s + p.amount, 0), ongkir = shopShipping(o); // only shipping the business paid itself (older orders)
  const has = o.purchases.length > 0;
  const partial = has && o.items.some(i => i.needsSourcing) && !o.purchases.some(p => !p.itemId);
  return { o, beli, ongkir, has, partial, jual: o.total, modal: has ? beli + ongkir : o.total + ongkir, margin: has ? o.total - beli - ongkir : 0, sup: [...new Set(o.purchases.map(p => p.supplier))] };
}
const dayTitle = (t: number) => new Date(t).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const pct = (m: number, j: number) => j ? (m / j * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + '%' : '–';

function Chart({ days, onPick, grow }: { days: Day[]; onPick: (t: number) => void; grow: boolean }) {
  const [ref, cw] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState>(null);
  const W = Math.max(300, cw - 16), H = 190, pl = 52, pr = 8, pt = 12, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const maxV = Math.max(...days.map(d => d.margin), 1), minV = Math.min(...days.map(d => d.margin), 0);
  const step = niceStep((maxV - minV) / 4), top = Math.ceil(maxV / step) * step, bot = Math.floor(minV / step) * step;
  const y = (v: number) => pt + (top - v) / (top - bot) * ih, gw = iw / days.length, bw = Math.max(3, Math.min(22, gw * 0.62));
  const every = Math.ceil(days.length / Math.max(1, Math.floor(iw / 56)));
  const ticks: number[] = []; for (let v = bot; v <= top + 1; v += step) ticks.push(v);
  const show = (d: Day, x: number, yy: number) => setTip({ title: dayTitle(d.t), rows: [{ c: 'var(--c-161616)', v: rp(d.margin), l: 'Laba' }, { c: 'transparent', v: rp(d.jual), l: 'Jual' }, { c: 'transparent', v: rp(d.modal), l: 'Modal' }], foot: { v: String(d.list.length), l: 'Pesanan' }, x, y: yy });
  return (
    <div className={`mchart ${grow ? 'grow' : ''}`} ref={ref}>
      {cw > 0 && <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Laba bersih per hari">
        <g className="grid">{ticks.map(v => <line key={v} x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} />)}</g>
        <g className="axis">
          {ticks.map(v => <text key={v} x={pl - 8} y={y(v) + 4} textAnchor="end">{v < 0 ? '-' : ''}{axisLabel(Math.abs(v))}</text>)}
          {days.map((d, i) => (days.length - 1 - i) % every === 0 && <text key={d.t} x={pl + gw * i + gw / 2} y={H - 8} textAnchor="middle">{new Date(d.t).getDate()} {MONTHS[new Date(d.t).getMonth()]}</text>)}
        </g>
        {days.map((d, i) => {
          const x = pl + gw * i + (gw - bw) / 2, y0 = y(0), y1 = y(d.margin), h = Math.abs(y1 - y0), r = Math.min(4, h, bw / 2);
          const path = h > 0 ? (d.margin >= 0
            ? `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z`
            : `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 - r}V${y0}Z`) : '';
          return (
            <g key={d.t} className="d" tabIndex={d.list.length ? 0 : -1} aria-label={`${dayTitle(d.t)}: laba ${rp(d.margin)}, ${d.list.length} pesanan`}
              onPointerMove={e => show(d, e.clientX, e.clientY)} onPointerLeave={() => setTip(null)} onBlur={() => setTip(null)}
              onFocus={e => { const b = e.currentTarget.getBoundingClientRect(); show(d, b.left + b.width / 2, b.top + 30); }}
              onClick={() => onPick(d.t)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(d.t); } }}>
              <rect className="band" x={pl + gw * i + 1} y={pt} width={gw - 2} height={ih} rx={5} />
              {path && <path className={`bar ${d.margin < 0 ? 'neg' : ''}`} d={path} style={{ '--i': Math.min(i, 31) } as React.CSSProperties} />}
              <rect x={pl + gw * i} y={0} width={gw} height={H} fill="transparent" />
            </g>
          );
        })}
        <line x1={pl} x2={W - pr} y1={y(0)} y2={y(0)} stroke="var(--line)" />
      </svg>}
      <Tip tip={tip} />
    </div>
  );
}

type Range = [number, number];
function rangeOf(now: number, preset: Preset, from: string, to: string): Range {
  const s0 = startOfDay(now);
  return ({ kemarin: [s0 - 864e5, s0], '7': [s0 - 6 * 864e5, s0 + 864e5], bulan: [monthStart(), s0 + 864e5],
    custom: [from ? fromIso(from) : s0, (to ? fromIso(to) : s0) + 864e5], hari: [s0, s0 + 864e5] } as Record<Preset, Range>)[preset];
}

export default function LaporanView({ orders: first, since: firstSince }: { orders: Order[]; since: number }) {
  const now = useNow();
  const toast = useToast();
  const [preset, setPreset] = useState<Preset>('hari');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [onlyFix, setOnlyFix] = useState(false); // show only orders whose purchase data is missing or incomplete
  // Bumped on every range or filter change: figures roll, chart bars regrow and day cards re-enter, so the
  // admin sees that the report changed. 0 = first render, which keeps the normal page entrance.
  const [swap, setSwap] = useState(0);
  const bump = () => setSwap(n => n + 1);
  // Orders loaded so far: the last 40 days at first; an older range is fetched from the database when picked.
  const [loaded, setLoaded] = useState({ orders: first, since: firstSince });
  const need = now === null ? null : rangeOf(now, preset, from, to)[0];
  const loading = need !== null && need < loaded.since; // still fetching the older part
  useEffect(() => {
    if (need === null || need >= loaded.since) return;
    let live = true;
    fetchReportOrders(need, loaded.since).then(older => { if (live) setLoaded(l => ({ orders: [...l.orders, ...older], since: need })); })
      .catch(() => toast('Data rentang itu gagal dimuat. Coba lagi.', 'ph-warning'));
    return () => { live = false; };
  }, [need, loaded.since, toast]);
  const orders = loaded.orders;
  if (now === null) return <div className="head"><div><h1>Laporan Laba</h1><p>Menyiapkan…</p></div></div>;

  const s0 = startOfDay(now);
  const [a, b] = rangeOf(now, preset, from, to);
  const rows = orders.filter(o => !['MENUNGGU_PEMBAYARAN', 'DIBATALKAN'].includes(o.status) && o.items.length && o.createdAt >= a && o.createdAt < b)
    .sort((x, y) => x.createdAt - y.createdAt).map(marginRow);
  const fixCount = rows.filter(r => !r.has || r.partial).length;
  const shownRows = onlyFix && fixCount ? rows.filter(r => !r.has || r.partial) : rows;
  const days: Day[] = [];
  for (let t = startOfDay(a); t < Math.min(b, s0 + 864e5); t = startOfDay(t + 36 * 36e5)) {
    const list = shownRows.filter(r => startOfDay(r.o.createdAt) === t);
    days.push({ t, list, jual: list.reduce((s, r) => s + r.jual, 0), modal: list.reduce((s, r) => s + r.modal, 0), margin: list.reduce((s, r) => s + r.margin, 0) });
  }
  const T = { jual: rows.reduce((s, r) => s + r.jual, 0), modal: rows.reduce((s, r) => s + r.modal, 0), margin: rows.reduce((s, r) => s + r.margin, 0) };
  const withOrders = days.filter(d => d.list.length);
  const rangeTxt = days.length <= 1 ? dayTitle(a) : `${new Date(a).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })} – ${new Date(b - 1).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const today = isoDate(now);

  const setRange = (f: string, t: string) => { if (f && t && f > t) [f, t] = [t, f]; setFrom(f); setTo(t); setPreset('custom'); bump(); };
  const pick = (t: number) => document.getElementById(`day-${t}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const exportCsv = () => {
    // LAP-6: per day, order row then item rows, daily subtotal, grand total
    const out: (string | number)[][] = [];
    withOrders.forEach(d => {
      const dt = new Date(d.t).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' });
      d.list.forEach(r => {
        out.push([dt, r.o.code, r.o.customer.name, r.o.customer.phone, '', '', '', r.sup.join(', '), r.jual, r.modal, r.margin]);
        r.o.items.forEach(i => out.push(['', '', '', '', i.name, String(i.gram).replace('.', ','), i.qty, '', '', '', '']));
      });
      out.push([dt, 'SUBTOTAL', '', '', '', '', '', '', d.jual, d.modal, d.margin]);
    });
    out.push(['', 'TOTAL', '', '', '', '', '', '', T.jual, T.modal, T.margin]);
    const name = `Laporan_Laba_Lantak_${todayISO()}.csv`;
    downloadCsv(name, ['Tanggal', 'Kode', 'Pelanggan', 'No HP', 'Rincian Barang', 'Gramasi', 'Jumlah', 'Supplier', 'Jual', 'Modal Riil', 'Laba Bersih'], out);
    toast(`${name} diunduh (${rows.length} pesanan)`, 'ph-file-csv');
  };

  return (
    <>
      <div className="head">
        <div><h1>Laporan Laba</h1></div>
        <div className="actions"><button className="btn btn-line" disabled={!rows.length} onClick={exportCsv}><i className="ph ph-file-csv" />Ekspor CSV</button></div>
      </div>

      <div className="ktools">
        <div className="seg" role="group" aria-label="Rentang tanggal">
          {([['hari', 'Hari ini'], ['kemarin', 'Kemarin'], ['7', '7 hari'], ['bulan', 'Bulan ini']] as [Preset, string][]).map(([k, l]) => <button key={k} className={preset === k ? 'on' : ''} onClick={() => { if (k !== preset) { setPreset(k); bump(); } }}>{l}</button>)}
        </div>
        <div className={`dates ${preset === 'custom' ? 'on' : ''}`}>
          <span>Dari</span><input type="date" aria-label="Dari tanggal" max={today} value={preset === 'custom' ? from : isoDate(a)} onChange={e => setRange(e.target.value, preset === 'custom' ? to : isoDate(b - 1))} />
          <span>Sampai</span><input type="date" aria-label="Sampai tanggal" max={today} value={preset === 'custom' ? to : isoDate(b - 1)} onChange={e => setRange(preset === 'custom' ? from : isoDate(a), e.target.value)} />
        </div>
        <div className="ksum">{fixCount > 0 && <button className={`chip fix-chip ${onlyFix ? 'on' : ''}`} aria-pressed={onlyFix} onClick={() => { setOnlyFix(!onlyFix); bump(); }}><i className="ph ph-warning" />Perlu dilengkapi <span className="c">{fixCount}</span></button>}<span>{loading ? 'Memuat rentang ini…' : rangeTxt}</span></div>
      </div>

      <div className="strip lap-strip">
        <div><span className="k"><i className="ph ph-receipt" style={{ color: 'var(--ink-2)' }} />Jumlah pesanan</span><CountUp className="v num" value={rows.length} format={intCount} intro={false} /></div>
        <div><span className="k"><i className="ph ph-arrow-down-left" style={{ color: 'var(--c-161616)' }} />Omzet</span><CountUp className="v num" value={T.jual} format={rpCount} intro={false} /></div>
        <div><span className="k"><i className="ph ph-arrow-up-right" style={{ color: 'var(--ink-3)' }} />Modal riil</span><CountUp className="v num" value={T.modal} format={rpCount} intro={false} /></div>
        <div><span className="k"><i className="ph ph-coins" style={{ color: 'var(--accent)' }} />Laba bersih</span><span className={`v num ${tone(T.margin)}`}><span className="hl"><CountUp value={T.margin} format={rpSignedCount} intro={false} /></span><small>{pct(T.margin, T.jual)}</small></span></div>
      </div>

      {days.length >= 2 && <section className="card mchart-card"><div className="card-h"><h2>Laba bersih per hari</h2></div><Chart key={swap} days={days} onPick={pick} grow={swap > 0} /></section>}

      <div key={swap}>
        {withOrders.length ? withOrders.map((d, n) => (
          <section className="card day-card" id={`day-${d.t}`} key={d.t} style={{ '--s': Math.min(n, 8) } as React.CSSProperties}>
            <div className="day-head"><h2 aria-label={dayTitle(d.t)}><CalHead t={d.t} now={now} /></h2><span className="cnt">{d.list.length} pesanan</span>
              <div className="tot"><span>Jual<b>{rp(d.jual)}</b></span><span>Modal<b>{rp(d.modal)}</b></span><span>Laba<b className={tone(d.margin)}>{rpMinus(d.margin)}</b></span></div></div>
            <div className="rep-wrap"><table className="rep">
              <thead><tr><th>Kode / Pelanggan / No HP</th><th>Rincian barang</th><th>Supplier</th><th className="r">Jual</th><th className="r">Modal riil</th><th className="r">Laba bersih<Info>Jual − pembelian supplier. Ongkir dibayar pelanggan langsung ke kurir, jadi tidak mengurangi laba (kecuali ongkir pesanan lama yang dulu dibayar toko). Pesanan tanpa data pembelian dihitung 0. Tanggal = tanggal pesanan dibuat (Dashboard memakai tanggal bayar).</Info></th></tr></thead>
              <tbody>{d.list.map(r => (
                <tr key={r.o.id}>
                  <td className="whocell"><Link className="code-link" href={`/pesanan/${r.o.id}`}>{r.o.code}</Link><div className="cust" style={{ marginTop: 4 }}>{r.o.customer.name}</div><div className="ph-no">{r.o.customer.phone}</div></td>
                  <td><ul className="ilist">{r.o.items.map(i => <li key={i.id}><span>{i.name}</span><span className="g">{gramTxt(i.gram)} × {i.qty}</span></li>)}</ul></td>
                  <td>{r.sup.length ? <div className="sups">{r.sup.map(s => <span className="tag" key={s}>{s}</span>)}</div> : <span className="muted">—</span>}</td>
                  <td className="r num">{rp(r.jual)}</td>
                  <td className="r num">{rp(r.modal)}{r.ongkir > 0 && <div className="m-pct">ongkir {rp(r.ongkir)}</div>}</td>
                  <td className={`r num ${tone(r.margin)}`}>{rpMinus(r.margin)}
                    {!r.has ? <div><span className="flag"><i className="ph ph-info" />tanpa data pembelian</span></div> : r.partial ? <div><span className="flag"><i className="ph ph-hourglass-medium" />pembelian belum lengkap</span></div> : <div className="m-pct">{pct(r.margin, r.jual)}</div>}</td>
                </tr>))}</tbody>
              <tfoot><tr><td colSpan={3}>Subtotal {new Date(d.t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</td><td className="r num">{rp(d.jual)}</td><td className="r num">{rp(d.modal)}</td><td className={`r num ${tone(d.margin)}`}>{rpMinus(d.margin)}</td></tr></tfoot>
            </table></div>
          </section>
        )) : <div className="card"><div className="empty"><i className="ph ph-chart-line" />Belum ada pesanan dibayar yang dibuat pada rentang ini.</div></div>}
      </div>

      {withOrders.length > 1 && <div className="grand"><span className="lbl">Total {rangeTxt}</span><span className="sp" /><span className="it">Pesanan<b>{rows.length}</b></span><span className="it">Jual<b>{rp(T.jual)}</b></span><span className="it">Modal<b>{rp(T.modal)}</b></span><span className="it">Laba<b className={tone(T.margin)}>{rpMinus(T.margin)}</b></span></div>}
    </>
  );
}

'use client';
import Link from 'next/link';
import { Fragment, useRef, useState } from 'react';
import CountUp, { rpCount, rpSignedCount } from '@/components/CountUp';
import { BEBAS, rekapPajak, type RekapMonth, type TaxRow } from '@/lib/domain';
import { BULAN, MONTHS, rp, niceStep, axisLabel } from '@/lib/format';
import { useNow } from '@/components/time';
import { useAsk, useToast } from '@/components/ui';
import Info from '@/components/Info';
import { Tip, useWidth, type TipState } from '@/components/cal';

type Filter = 'ALL' | 'noIn' | 'noOut' | 'tarif';
const FILTERS: Record<Filter, string> = { ALL: 'Semua pesanan', noIn: 'Tanpa bukti TF masuk', noOut: 'Tanpa bukti TF keluar', tarif: 'Ujroh memakai tarif' };
const neg = (v: number) => v < 0 ? '−' + rp(-v) : rp(v);

function TaxChart({ rk, last, year, draw }: { rk: RekapMonth[]; last: number; year: number; draw: boolean }) {
  const [ref, cw] = useWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TipState>(null);
  const [hb, setHb] = useState<number | null>(null);
  const focusB = useRef(last);
  const W = Math.max(320, cw - 16), H = 230, pl = 56, pr = 14, pt = 16, pb = 26, iw = W - pl - pr, ih = H - pt - pb;
  const maxK = Math.max(rk[last].K, BEBAS) * 1.08, step = niceStep(maxK / 4), top = Math.ceil(maxK / step) * step;
  const x = (b: number) => pl + (b + .5) * iw / 12, y = (v: number) => pt + ih - v / top * ih;
  const pts = rk.slice(0, last + 1).map(m => [x(m.b), y(m.K)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const area = `${line}L${pts[pts.length - 1][0]},${y(0)}L${pts[0][0]},${y(0)}Z`;
  const ticks: number[] = []; for (let v = 0; v <= top; v += step) ticks.push(v);
  const every = iw / 12 < 46 ? 2 : 1;
  const show = (b: number, cx: number, cy: number) => { const m = rk[b]; setHb(b);
    setTip({ title: `${BULAN[b]} ${year}`, rows: [{ c: 'var(--c-161616)', v: rp(m.K), l: 'Kumulatif' }, { c: 'var(--accent)', v: rp(m.u), l: 'Ujroh bulan ini' }], foot: { v: m.pajak ? rp(m.pajak) : 'Lapor Rp0', l: 'Pajak' }, x: cx, y: cy }); };
  const hide = () => { setHb(null); setTip(null); };
  const kshow = (svg: SVGSVGElement) => { const r = svg.getBoundingClientRect(), b = focusB.current; show(b, r.left + x(b), r.top + y(rk[b].K)); };
  return (
    <div className={`pj-chart ${draw ? 'draw' : ''}`} ref={ref}>
      {cw > 0 && <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Ujroh kumulatif ${year} terhadap batas Rp500 juta`}>
        <defs><clipPath id="above"><rect x={0} y={0} width={W} height={y(BEBAS)} /></clipPath><clipPath id="below"><rect x={0} y={y(BEBAS)} width={W} height={H} /></clipPath></defs>
        <g className="grid">{ticks.map(v => <line key={v} x1={pl} x2={W - pr} y1={y(v)} y2={y(v)} />)}</g>
        <g className="axis">
          {ticks.map(v => <text key={v} x={pl - 8} y={y(v) + 4} textAnchor="end">{axisLabel(v)}</text>)}
          {rk.map(m => m.b % every === 0 && <text key={m.b} x={x(m.b)} y={H - 8} textAnchor="middle">{MONTHS[m.b]}</text>)}
        </g>
        <path d={area} fill="var(--accent-soft)" opacity=".8" clipPath="url(#below)" />
        <path d={area} style={{ fill: "var(--c-FBE9E7)" }} clipPath="url(#above)" />
        <line className="thr" x1={pl} x2={W - pr} y1={y(BEBAS)} y2={y(BEBAS)} />
        <text className="thr-l" x={pl + 6} y={y(BEBAS) - 6}>Batas bebas pajak Rp500 jt</text>
        <path className="kline" pathLength={1} d={line} fill="none" style={{ stroke: "var(--c-161616)" }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hb !== null && <>
          <line className="xh" x1={x(hb)} x2={x(hb)} y1={pt} y2={pt + ih} opacity={.5} />
          <circle className="dot" r={4.5} cx={x(hb)} cy={y(rk[hb].K)} fill="var(--surface)" style={{ stroke: "var(--c-161616)" }} strokeWidth={2} />
        </>}
        <rect className="hit" x={pl} y={0} width={iw} height={H} fill="transparent" tabIndex={0} aria-label="Geser untuk melihat nilai per bulan"
          onPointerMove={e => { const r = e.currentTarget.ownerSVGElement!.getBoundingClientRect(); show(Math.max(0, Math.min(last, Math.round((e.clientX - r.left - pl) / (iw / 12) - .5))), e.clientX, e.clientY); }}
          onPointerLeave={hide} onBlur={hide} onFocus={e => kshow(e.currentTarget.ownerSVGElement!)}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); focusB.current = Math.max(0, Math.min(last, focusB.current + (e.key === 'ArrowRight' ? 1 : -1))); kshow(e.currentTarget.ownerSVGElement!); } }} />
      </svg>}
      <Tip tip={tip} />
    </div>
  );
}

export default function PajakView({ rows: all }: { rows: TaxRow[] }) {
  const now = useNow();
  const toast = useToast();
  const ask = useAsk();
  const [year, setYear] = useState<number | null>(null);
  const [tab, setTab] = useState<'rekap' | 'harian'>('rekap');
  const [month, setMonth] = useState<'ALL' | number>('ALL');
  const [filter, setFilter] = useState<Filter>('ALL');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(100);
  const [busy, setBusy] = useState(false);
  // Bumped when the year, sheet, month or filter changes: figures roll, the curve redraws, rows re-enter.
  const [swap, setSwap] = useState(0);
  const bump = () => setSwap(n => n + 1);
  const tabsRef = useRef<HTMLDivElement>(null);
  if (now === null) return <div className="head"><div><h1>Pembukuan Pajak</h1><p>Menyiapkan…</p></div></div>;

  const nd = new Date(now);
  const years = [...new Set(all.map(r => new Date(r.at).getFullYear()))].sort((a, b) => b - a);
  const y = year !== null && years.includes(year) ? year : (years[0] ?? nd.getFullYear());
  const rows = all.filter(r => new Date(r.at).getFullYear() === y).sort((a, b) => a.at - b.at);
  const monthly = Array(12).fill(0) as number[]; rows.forEach(r => monthly[new Date(r.at).getMonth()] += r.ujroh);
  const rk = rekapPajak(monthly, rp);
  const current = y === nd.getFullYear(), lastMonth = current ? nd.getMonth() : 11, running = current ? nd.getMonth() : -1;

  const nilai = rows.reduce((s, r) => s + r.nilai, 0), ujroh = rows.reduce((s, r) => s + r.ujroh, 0);
  const pajak = rk.reduce((s, m) => s + m.pajak, 0), sisa = BEBAS - ujroh, used = Math.min(100, ujroh / BEBAS * 100);
  const nTarif = rows.filter(r => r.basis === 'tarif').length;
  const crossM = rk.find(m => m.crossed);
  const run = running >= 0 ? rk[running] : null;
  const due = running > 0 ? rk[running - 1] : null; // latest closed month
  const miss: Record<Exclude<Filter, 'ALL'>, number> = { noIn: rows.filter(r => !r.tfIn).length, noOut: rows.filter(r => !r.tfOut).length, tarif: nTarif };
  const ready = !miss.noIn && !miss.noOut && !miss.tarif;

  const copy = (v: number, m: string) => (navigator.clipboard ? navigator.clipboard.writeText(String(v)) : Promise.reject()).then(
    () => toast(`Pajak ${m} (${rp(v)}) disalin`, 'ph-copy'), () => toast(`Pajak ${m}: ${v}`, 'ph-copy'));
  const openHarian = (o: { month?: 'ALL' | number; filter?: Filter }) => {
    setTab('harian'); setLimit(100); setQ(''); setMonth(o.month ?? 'ALL'); setFilter(o.filter ?? 'ALL'); bump();
    setTimeout(() => tabsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };
  const pickYear = (v: number) => { if (v === y) return; setYear(v); setMonth('ALL'); setFilter('ALL'); setQ(''); setLimit(100); bump(); };

  async function exportXlsx() {
    // First export on this device: say once what this file is (and is not), instead of a permanent notice.
    if (!localStorage.getItem('lantak.pajak-ack')) {
      const ok = await ask({ icon: 'ph-scales', title: 'Sebelum melapor', confirm: 'Mengerti, unduh',
        body: `File ini alat bantu, bukan nasihat pajak resmi. Hitungan hanya dari transaksi yang sudah tercatat, jadi pastikan semua pesanan ${y} sudah diinput. Cek penyajiannya ke konsultan pajak.` });
      if (!ok) return;
      localStorage.setItem('lantak.pajak-ack', '1');
    }
    // PJK-6: two sheets matching the owner's existing workbook
    setBusy(true);
    try {
      const X = await import('xlsx');
      const s1: (string | number | Date)[][] = [['Tanggal', 'Kode', 'Nama Pelanggan', 'No HP', 'Nilai Titipan', 'Ujroh', 'Bukti TF Masuk', 'Bukti TF Keluar'],
        ...rows.map(r => [new Date(r.at), r.code, r.name, r.phone, r.nilai, r.ujroh, r.tfIn ? 'Ada' : 'Tidak', r.tfOut ? 'Ada' : 'Tidak']),
        ['TOTAL', '', '', '', nilai, ujroh, '', '']];
      const s2: (string | number)[][] = [['Bulan', 'Total Ujroh', 'Total Kumulatif', 'Sisa Jatah 500jt', 'Pajak 0,5%', 'Status Bayar'],
        ...rk.map(m => [BULAN[m.b], m.u, m.K, m.sisa, m.pajak, m.status]),
        ['TOTAL', rk.reduce((s, m) => s + m.u, 0), rk[11].K, rk[11].sisa, pajak, pajak ? rp(pajak) : 'Lapor Rp0']];
      const ws1 = X.utils.aoa_to_sheet(s1, { cellDates: true }), ws2 = X.utils.aoa_to_sheet(s2);
      const fmt = (ws: import('xlsx').WorkSheet, cols: number[], z: string) => { const rg = X.utils.decode_range(ws['!ref']!); for (let r = 1; r <= rg.e.r; r++) cols.forEach(c => { const cell = ws[X.utils.encode_cell({ r, c })]; if (cell && typeof cell.v !== 'string') cell.z = z; }); };
      fmt(ws1, [0], 'dd/mm/yyyy'); fmt(ws1, [4, 5], '#,##0'); fmt(ws2, [1, 2, 3, 4], '#,##0;-#,##0');
      ws1['!cols'] = [12, 18, 22, 15, 16, 14, 15, 15].map(w => ({ wch: w })); ws2['!cols'] = [12, 16, 16, 17, 13, 16].map(w => ({ wch: w }));
      const wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, ws1, 'PEMBUKUAN HARIAN'); X.utils.book_append_sheet(wb, ws2, 'REKAP PAJAK OTOMATIS');
      const name = `Pembukuan_Jastip_${y}.xlsx`;
      X.writeFile(wb, name);
      toast(`${name} diunduh (${rows.length} pesanan, 12 bulan)`, 'ph-microsoft-excel-logo');
    } catch { toast('Excel gagal dibuat.', 'ph-warning'); } finally { setBusy(false); }
  }

  // ---- daily sheet ----
  const term = q.trim().toLowerCase();
  const list = rows.filter(r => (month === 'ALL' || new Date(r.at).getMonth() === month)
    && (filter === 'ALL' || (filter === 'noIn' && !r.tfIn) || (filter === 'noOut' && !r.tfOut) || (filter === 'tarif' && r.basis === 'tarif'))
    && (!term || r.code.toLowerCase().includes(term) || r.name.toLowerCase().includes(term) || r.phone.includes(term)));
  const months = [...new Set(rows.map(r => new Date(r.at).getMonth()))];
  const mSum: Record<number, { n: number; nilai: number; u: number }> = {};
  list.forEach(r => { const m = new Date(r.at).getMonth(); const s = (mSum[m] ||= { n: 0, nilai: 0, u: 0 }); s.n++; s.nilai += r.nilai; s.u += r.ujroh; });
  const yn = (v: boolean) => v ? <span className="yn y"><i className="ph ph-check" />Ada</span> : <span className="yn n"><i className="ph ph-warning" />Tidak</span>;
  const scope = month === 'ALL' ? String(y) : `${BULAN[month]} ${y}`;
  const T = { u: rk.reduce((s, m) => s + m.u, 0) }, last = rk[11];

  return (
    <>
      <div className="head">
        <div><h1>Pembukuan Pajak</h1></div>
        <div className="actions">
          {years.length > 0 && <div className="seg" role="group" aria-label="Tahun pajak">{years.slice().reverse().map(v => <button key={v} className={v === y ? 'on' : ''} onClick={() => pickYear(v)}>{v}</button>)}</div>}
          <button className="btn btn-primary" disabled={busy} onClick={exportXlsx}><i className="ph ph-microsoft-excel-logo" />{busy ? 'Menyusun…' : 'Unduh Excel'}</button>
        </div>
      </div>

      <div className="strip pj-strip lap-strip">
        <div><span className="k"><i className="ph ph-vault" style={{ color: 'var(--ink-2)' }} />Nilai titipan {y}</span><CountUp className="v num" value={nilai} format={rpCount} intro={false} /><span className="sm">{rows.length} pesanan dibayar</span></div>
        <div><span className="k"><i className="ph ph-coins" style={{ color: 'var(--accent)' }} />Total ujroh (omzet)<Info>Ujroh di sini = keuntungan riil: total pesanan dikurangi harga beli supplier. Berbeda dari ujroh tarif di invoice pelanggan.</Info></span><CountUp className="v num" value={ujroh} format={rpCount} intro={false} /><span className="sm">{nTarif ? `${nTarif} pesanan memakai ujroh tarif` : 'semua dari keuntungan riil'}</span></div>
        <div><span className="k"><i className="ph ph-gauge" style={{ color: 'var(--ink-2)' }} />Sisa jatah Rp500 jt</span>
          <CountUp className={`v num ${sisa < 0 ? 'loss' : ''}`} value={sisa} format={rpSignedCount} intro={false} />
          <div className={`usage ${sisa < 0 ? 'over' : ''}`} role="img" aria-label={`${Math.round(ujroh / BEBAS * 100)}% jatah terpakai`}><span style={{ width: `${used}%` }} /></div>
          <span className="sm">{sisa < 0 ? `terlampaui sejak ${BULAN[crossM?.b ?? 0]}` : `${Math.round(used)}% terpakai`}</span></div>
        <div><span className="k"><i className="ph ph-bank" style={{ color: 'var(--ink-2)' }} />Total pajak terutang</span><CountUp className="v num" value={pajak} format={rpCount} intro={false} /><span className="sm">{pajak ? (run && run.pajak ? `termasuk ${rp(run.pajak)} bulan berjalan (sementara)` : '0,5% dari ujroh di atas Rp500 jt') : 'belum ada pajak terutang'}</span></div>
      </div>

      <div className="pj-row" key={`r${swap}`}>
        <section className="card next-due">
          {due ? <>
            <h2 className="nd-h">{BULAN[due.b]} {y} siap dilaporkan</h2>
            <div className={`nd-v num ${due.pajak ? 'due' : ''}`}>{due.pajak ? rp(due.pajak) : 'Lapor Rp0'}</div>
            <div className="nd-s">{due.pajak ? `0,5% × ${rp(due.kena)} ujroh di atas batas` : `Ujroh ${rp(due.u)}, kumulatif masih di bawah Rp500 jt`}</div>
            <div className="nd-act">{due.pajak > 0 && <button className="btn btn-primary btn-sm" onClick={() => copy(due.pajak, BULAN[due.b])}><i className="ph ph-copy" />Salin nominal</button>}
              <button className="btn btn-line btn-sm" onClick={() => openHarian({ month: due.b })}>Lihat {rows.filter(r => new Date(r.at).getMonth() === due.b).length} pesanan<i className="ph ph-arrow-right" /></button></div>
            {run && <div className="nd-run"><i className="ph ph-hourglass-medium" /><span><b>{BULAN[run.b]}</b> masih berjalan: sementara {run.pajak ? rp(run.pajak) : 'Lapor Rp0'}, angka masih bisa bertambah.</span></div>}
          </> : running === 0 && run ? <>
            <h2 className="nd-h">Januari {y} masih berjalan</h2>
            <div className="nd-v num">{run.pajak ? rp(run.pajak) : 'Lapor Rp0'}</div><div className="nd-s">Masih berjalan, angka sementara.</div>
          </> : <>
            <h2 className="nd-h">Tahun pajak {y} selesai</h2>
            <div className="nd-v num">{pajak ? rp(pajak) : 'Lapor Rp0'}</div>
            <div className="nd-s">{pajak ? `Total pajak setahun, ${rk.filter(m => m.pajak).length} bulan terkena pajak` : `Ujroh setahun ${rp(ujroh)}, tidak melewati Rp500 jt`}</div>
          </>}
        </section>
        <section className="card readiness">
          <div className="card-h"><h2>Kesiapan data {y}</h2><span className="sub">{ready ? 'semua lengkap' : 'periksa sebelum melapor'}</span></div>
          <div className="rd-list">
            {([['noIn', 'ph-arrow-down-left', 'Pesanan tanpa bukti TF masuk', 'Bukti transfer dari pelanggan belum diunggah'],
              ['noOut', 'ph-arrow-up-right', 'Pesanan tanpa bukti TF keluar', 'Bukti transfer ke supplier belum diunggah'],
              ['tarif', 'ph-calculator', 'Ujroh memakai tarif', 'Belum ada data pembelian, ujroh riil belum diketahui']] as [Exclude<Filter, 'ALL'>, string, string, string][]).map(([k, ic, t, d]) => (
              <button key={k} className={`rd ${miss[k] ? '' : 'ok'}`} disabled={!miss[k]} onClick={() => openHarian({ filter: k })}>
                <span className="rd-ic"><i className={`ph ${miss[k] ? ic : 'ph-check'}`} /></span>
                <span className="rd-t"><b>{t}</b><span>{d}</span></span>
                <span className="rd-n num">{miss[k]}</span>{miss[k] ? <i className="ph ph-caret-right rd-go" /> : <span />}
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="card">
        <div className="card-h"><h2>Ujroh kumulatif {y}</h2></div>
        <TaxChart key={swap} rk={rk} last={lastMonth} year={y} draw={swap > 0} />
      </section>

      <div className="pj-tabs" ref={tabsRef}>
        <div className="seg" role="tablist" aria-label="Lembar">
          <button className={tab === 'rekap' ? 'on' : ''} role="tab" aria-selected={tab === 'rekap'} onClick={() => { if (tab !== 'rekap') { setTab('rekap'); bump(); } }}>Rekap pajak bulanan</button>
          <button className={tab === 'harian' ? 'on' : ''} role="tab" aria-selected={tab === 'harian'} onClick={() => { if (tab !== 'harian') { setTab('harian'); bump(); } }}>Pembukuan harian</button>
        </div>
        <span className="muted small">{tab === 'rekap' ? 'Sesuai lembar "REKAP PAJAK OTOMATIS". Klik bulan untuk melihat pesanannya.' : 'Sesuai lembar "PEMBUKUAN HARIAN". Satu baris per pesanan, menurut tanggal bayar.'}</span>
      </div>

      {tab === 'rekap' ? (
        <div className="table-wrap rk-wrap"><table className="rk">
          <thead><tr><th>Bulan</th><th className="r">Total ujroh</th><th className="r">Total kumulatif</th><th className="r">Sisa jatah 500 jt</th><th className="r">Pajak 0,5%</th><th>Status bayar</th><th /></tr></thead>
          <tbody key={swap}>{rk.map(m => { const fut = m.b > lastMonth, isRun = m.b === running; return (
            <tr key={m.b} className={`${fut ? 'future' : m.pajak ? 'taxed' : ''} ${fut ? '' : 'go'} ${swap ? 'swap' : ''}`} style={swap ? { '--i': m.b } as React.CSSProperties : undefined} tabIndex={fut ? undefined : 0} title={fut ? undefined : `Lihat pesanan ${BULAN[m.b]}`}
              onClick={fut ? undefined : () => openHarian({ month: m.b })} onKeyDown={fut ? undefined : e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); openHarian({ month: m.b }); } }}>
              <td>{BULAN[m.b]}{m.crossed && <span className="cross"><i className="ph ph-arrow-line-up" />melewati batas</span>}{isRun && <span className="runtag">berjalan</span>}{fut && <span className="muted small" style={{ marginLeft: 8 }}>belum berjalan</span>}</td>
              <td className="r num">{rp(m.u)}</td><td className="r num">{rp(m.K)}</td><td className="r num">{neg(m.sisa)}</td><td className="r num">{rp(m.pajak)}</td>
              <td>{fut ? '' : m.pajak ? <span className="st-pay">{rp(m.pajak)}</span> : <span className="st-zero"><i className="ph ph-check" />Lapor Rp0</span>}</td>
              <td className="r">{!fut && m.pajak > 0 && <button className="copy" title={`Salin nominal pajak ${BULAN[m.b]}`} aria-label={`Salin nominal pajak ${BULAN[m.b]}`} onClick={e => { e.stopPropagation(); copy(m.pajak, BULAN[m.b]); }}><i className="ph ph-copy" /></button>}{!fut && <i className="ph ph-caret-right rk-go" />}</td>
            </tr>); })}</tbody>
          <tfoot><tr><td>TOTAL {y}</td><td className="r num">{rp(T.u)}</td><td className="r num">{rp(last.K)}</td><td className="r num">{neg(last.sisa)}</td><td className="r num">{rp(pajak)}</td><td colSpan={2}>{pajak ? <span className="st-pay">{rp(pajak)}</span> : <span className="st-zero">Lapor Rp0</span>}</td></tr></tfoot>
        </table></div>
      ) : <>
        <div className="ktools">
          <select className="sel" aria-label="Bulan" value={String(month)} onChange={e => { setMonth(e.target.value === 'ALL' ? 'ALL' : +e.target.value); setLimit(100); bump(); }}><option value="ALL">Semua bulan</option>{months.map(m => <option key={m} value={m}>{BULAN[m]}</option>)}</select>
          <select className="sel" aria-label="Saring" value={filter} onChange={e => { setFilter(e.target.value as Filter); setLimit(100); bump(); }}>{(Object.keys(FILTERS) as Filter[]).map(k => <option key={k} value={k}>{FILTERS[k]}</option>)}</select>
          <label className="search"><i className="ph ph-magnifying-glass" /><input placeholder="Cari kode, nama, atau No HP" value={q} autoComplete="off" onChange={e => { setQ(e.target.value); setLimit(100); }} /></label>
          {(filter !== 'ALL' || month !== 'ALL' || term) && <button className="btn btn-ghost btn-sm" onClick={() => { setFilter('ALL'); setMonth('ALL'); setQ(''); setLimit(100); bump(); }}><i className="ph ph-x" />Reset</button>}
        </div>
        <div className="table-wrap"><table className="harian">
          <thead><tr><th>Tanggal</th><th>Kode</th><th>Nama pelanggan</th><th>No HP</th><th className="r">Nilai titipan</th><th className="r">Ujroh</th><th>Bukti TF masuk</th><th>Bukti TF keluar</th></tr></thead>
          <tbody key={swap}>
            {list.length === 0 && <tr><td colSpan={8}><div className="empty"><i className="ph ph-check-circle" />{filter !== 'ALL' ? 'Tidak ada pesanan yang perlu dilengkapi pada periode ini.' : 'Tidak ada pesanan yang cocok.'}</div></td></tr>}
            {list.slice(0, limit).map((r, i, arr) => {
              const m = new Date(r.at).getMonth(), head = i === 0 || m !== new Date(arr[i - 1].at).getMonth(); const s = mSum[m];
              return (
                <Fragment key={r.id}>
                  {head && <tr className={`mh ${swap && i < 14 ? 'swap' : ''}`} style={swap && i < 14 ? { '--i': i } as React.CSSProperties : undefined}><td colSpan={4}>{BULAN[m]} {y} <span className="muted">· {s.n} pesanan</span></td><td className="r num">{rp(s.nilai)}</td><td className="r num">{rp(s.u)}</td><td colSpan={2} /></tr>}
                  <tr className={swap && i < 14 ? 'swap' : undefined} style={swap && i < 14 ? { '--i': i } as React.CSSProperties : undefined}>
                    <td className="when small num">{new Date(r.at).toLocaleDateString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric' })}</td>
                    <td><Link className="code-link" href={`/pesanan/${r.id}`}>{r.code}</Link></td>
                    <td>{r.name}</td><td className="mono small">{r.phone}</td>
                    <td className="r num">{rp(r.nilai)}</td>
                    <td className="r num">{rp(r.ujroh)}{r.basis === 'tarif' && <span className="basis" title="Belum ada data pembelian, memakai ujroh tarif">tarif</span>}</td>
                    <td>{yn(r.tfIn)}</td><td>{yn(r.tfOut)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={4}>TOTAL {scope}{filter !== 'ALL' ? ` · ${FILTERS[filter].toLowerCase()}` : ''} · {list.length} pesanan</td><td className="r num">{rp(list.reduce((s, r) => s + r.nilai, 0))}</td><td className="r num">{rp(list.reduce((s, r) => s + r.ujroh, 0))}</td><td colSpan={2} /></tr></tfoot>
        </table>
          {list.length > limit && <div className="more-row"><button className="btn btn-line btn-sm" onClick={() => setLimit(limit + 200)}>Tampilkan {Math.min(200, list.length - limit)} baris berikutnya<span className="muted small">({limit} dari {list.length})</span></button></div>}
        </div>
      </>}
    </>
  );
}

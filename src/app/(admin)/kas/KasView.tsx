'use client';
import Info from '@/components/Info';
import Link from 'next/link';
import CountUp, { rpCount, idCount } from '@/components/CountUp';
import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState, useTransition } from 'react';
import type { CashEntry, CashSource } from '@/lib/domain';
import { rp, hm, startOfDay, monthStart, isoDate, fromIso, todayISO, parseNum } from '@/lib/format';
import { useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import { CalHead, downloadCsv } from '@/components/cal';
import { addManualCash } from '@/app/actions';

const SRC: Record<CashSource, { icon: string; bg: string; fg: string }> = {
  'Pembayaran Pesanan': { icon: 'ph-receipt', bg: 'var(--c-F1EFEA)', fg: 'var(--c-161616)' },
  'Pembelian Supplier': { icon: 'ph-storefront', bg: 'var(--c-E8E5DF)', fg: 'var(--c-3F3C37)' },
  'Ongkir': { icon: 'ph-truck', bg: 'var(--c-EFEDE8)', fg: 'var(--c-3F3C37)' },
  'Manual': { icon: 'ph-pencil-simple', bg: 'var(--c-E8E5DF)', fg: 'var(--c-3F3C37)' },
};
type Preset = 'semua' | 'hari' | '7' | '30' | 'bulan' | 'custom';
type Row = CashEntry & { balance: number };

function Desc({ c }: { c: CashEntry }) {
  const m = c.ref ? c.desc.match(/EMS-[\w-]+/) : null;
  if (!m || !c.ref) return <>{c.desc}</>;
  const [a, b] = c.desc.split(m[0]);
  return <>{a}<Link href={`/pesanan/${c.ref}`}>{m[0]}</Link>{b}</>;
}

export default function KasView({ cash, admin }: { cash: CashEntry[]; admin: string }) {
  const now = useNow();
  const toast = useToast(), router = useRouter();
  const [pending, start] = useTransition();
  const [preset, setPreset] = useState<Preset>('semua');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [source, setSource] = useState<'SEMUA' | CashSource>('SEMUA');
  const [days, setDays] = useState(7);
  const [freshBefore, setFreshBefore] = useState(-Infinity); // entries older than this were just revealed
  const [form, setForm] = useState(false);
  const [draft, setDraft] = useState({ type: 'OUT' as 'IN' | 'OUT', amount: 0, desc: '', date: '' });
  const [err, setErr] = useState<{ amount?: boolean; desc?: boolean; date?: boolean }>({});
  // Bumped when the range or source changes: the summary rolls and the first rows re-enter.
  const [swap, setSwap] = useState(0);

  // KAS-1: running balance over every entry, never over the filtered view
  const all = useMemo<Row[]>(() => { let bal = 0; const out = cash.map(c => ({ ...c, balance: 0 })); for (let i = out.length - 1; i >= 0; i--) { bal += out[i].type === 'IN' ? out[i].amount : -out[i].amount; out[i].balance = bal; } return out; }, [cash]);
  if (now === null) return <div className="head"><div><h1>Buku Kas</h1><p>Menyiapkan…</p></div></div>;

  const s0 = startOfDay(now);
  const [a, b] = ({ hari: [s0, Infinity], '7': [s0 - 6 * 864e5, Infinity], '30': [s0 - 29 * 864e5, Infinity], bulan: [monthStart(), Infinity],
    custom: [from ? fromIso(from) : -Infinity, to ? fromIso(to) + 864e5 : Infinity], semua: [-Infinity, Infinity] } as Record<Preset, number[]>)[preset];
  const rows = all.filter(c => c.at >= a && c.at < b && (source === 'SEMUA' || c.source === source));
  const ms = monthStart(), saldo = all.length ? all[0].balance : 0;
  const sumIf = (l: Row[], f: (c: Row) => boolean) => l.filter(f).reduce((s, c) => s + c.amount, 0);
  const inM = sumIf(all, c => c.type === 'IN' && c.at >= ms), outM = sumIf(all, c => c.type === 'OUT' && c.at >= ms);
  const fIn = sumIf(rows, c => c.type === 'IN'), fOut = sumIf(rows, c => c.type === 'OUT');
  const monthName = new Date(now).toLocaleDateString('id-ID', { month: 'long' });
  const byDay = new Map<number, { in: number; out: number }>();
  rows.forEach(c => { const k = startOfDay(c.at); const v = byDay.get(k) || { in: 0, out: 0 }; v[c.type === 'IN' ? 'in' : 'out'] += c.amount; byDay.set(k, v); });
  // Show whole days, newest first: 7 days, then 7 more per click. Totals and CSV still use every row.
  const dayList = [...new Set(rows.map(c => startOfDay(c.at)))];
  const cutoff = dayList[Math.min(days, dayList.length) - 1] ?? 0;
  const shown = rows.filter(c => c.at >= cutoff);
  const firstFresh = shown.findIndex(c => c.at < freshBefore);

  const pickPreset = (p: Preset) => { if (p === preset) return; setPreset(p); setFrom(''); setTo(''); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); };
  const setRange = (f: string, t: string) => { if (f && t && f > t) [f, t] = [t, f]; setFrom(f); setTo(t); setPreset(f || t ? 'custom' : 'semua'); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); };
  const openForm = (desc = '') => { setForm(desc ? true : !form); setDraft({ type: 'OUT', amount: 0, desc, date: todayISO() }); setErr({}); };
  const save = () => {
    const e = { amount: !(draft.amount > 0), desc: !draft.desc.trim(), date: !draft.date };
    setErr(e);
    if (e.amount || e.desc || e.date) { toast(e.amount ? 'Jumlah harus lebih dari 0.' : e.desc ? 'Deskripsi wajib diisi.' : 'Tanggal wajib diisi.', 'ph-warning'); return; }
    start(async () => {
      const r = await addManualCash({ type: draft.type, amount: draft.amount, desc: draft.desc.trim(), date: draft.date });
      if (!r.ok) { toast(r.message, 'ph-warning'); return; }
      toast(`Entri manual ${draft.type === 'IN' ? 'masuk' : 'keluar'} ${rp(draft.amount)} dicatat.`, 'ph-check-circle', 'ENTRI_KAS_MANUAL');
      setForm(false); router.refresh();
    });
  };
  const exportCsv = () => {
    // KAS-6: follows the active filter
    const fmt = (t: number) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
    const name = `Buku-Kas-Lantak-${todayISO()}.csv`;
    downloadCsv(name, ['Tanggal dan Waktu', 'Tipe', 'Sumber Dana', 'Deskripsi', 'Mutasi', 'Saldo Berjalan'],
      rows.map(c => [fmt(c.at), c.type === 'IN' ? 'Masuk' : 'Keluar', c.source, c.desc, (c.type === 'IN' ? '' : '-') + c.amount, c.balance]));
    toast(`${name} diunduh (${rows.length.toLocaleString('id-ID')} entri)`, 'ph-file-csv');
  };

  return (
    <>
      <div className="head">
        <div><h1>Buku Kas</h1></div>
        <div className="actions">
          <button className="btn btn-line" onClick={exportCsv}><i className="ph ph-file-csv" />Ekspor CSV</button>
          <button className="btn btn-line" onClick={() => openForm('Refund ')}><i className="ph ph-arrow-counter-clockwise" />Catat refund</button>
          <button className="btn btn-primary" aria-expanded={form} onClick={() => openForm()}><i className={`ph ph-${form ? 'x' : 'plus'}`} />{form ? 'Tutup formulir' : 'Entri manual'}</button>
        </div>
      </div>

      <div className="strip kas-strip">
        <div><span className="k"><i className="ph ph-wallet" style={{ color: 'var(--accent)' }} />Saldo saat ini</span><span className={`v num ${saldo < 0 ? 'neg' : ''}`}><span className={`hl ${saldo < 0 ? 'red' : ''}`}><CountUp value={saldo} format={rpCount} /></span></span></div>
        <div><span className="k"><i className="ph ph-arrow-down-left" style={{ color: 'var(--c-161616)' }} />Total masuk {monthName}</span><span className="v num in-t">+<CountUp value={inM} format={rpCount} /></span></div>
        <div><span className="k"><i className="ph ph-arrow-up-right" style={{ color: 'var(--ink-3)' }} />Total keluar {monthName}</span><span className="v num out-t">−<CountUp value={outM} format={rpCount} /></span></div>
      </div>

      {form && (
        <section className="card kform">
          <div className="card-h"><h2>Entri manual</h2><span className="sub">atas nama {admin}</span></div>
          <div className="grid">
            <div className="field"><span>Jenis</span><div className="seg" role="group" aria-label="Jenis entri">
              <button className={draft.type === 'IN' ? 'on in' : ''} onClick={() => setDraft({ ...draft, type: 'IN' })}>Masuk</button>
              <button className={draft.type === 'OUT' ? 'on out' : ''} onClick={() => setDraft({ ...draft, type: 'OUT' })}>Keluar</button></div></div>
            <label className={`field ${err.amount ? 'err' : ''}`}><span>Jumlah</span><span className="money"><em>Rp</em><input inputMode="numeric" placeholder="0" value={draft.amount ? draft.amount.toLocaleString('id-ID') : ''} onChange={e => setDraft({ ...draft, amount: parseNum(e.target.value) })} /></span></label>
            <label className={`field ${err.date ? 'err' : ''}`}><span>Tanggal</span><input type="date" max={isoDate(now)} value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} /></label>
            <label className={`field wide ${err.desc ? 'err' : ''}`}><span>Deskripsi</span><input maxLength={160} placeholder="mis. Refund pesanan ke pelanggan" value={draft.desc} onChange={e => setDraft({ ...draft, desc: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>
          </div>
          <div className="kform-foot">
            <span className="hint"><i className="ph ph-lock-simple" />Tidak bisa diubah setelah disimpan</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><button className="btn btn-ghost btn-sm" onClick={() => setForm(false)}>Batal</button><button className="btn btn-primary btn-sm" disabled={pending} onClick={save}><i className="ph ph-floppy-disk" />{pending ? 'Menyimpan…' : 'Simpan entri'}</button></span>
          </div>
        </section>
      )}

      <div className="ktools">
        <div className="seg" role="group" aria-label="Rentang tanggal">
          {([['semua', 'Semua'], ['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan ini']] as [Preset, string][]).map(([k, l]) => <button key={k} className={preset === k ? 'on' : ''} onClick={() => pickPreset(k)}>{l}</button>)}
        </div>
        <div className={`dates ${preset === 'custom' ? 'on' : ''}`}>
          <input type="date" aria-label="Dari tanggal" value={from} max={isoDate(now)} onChange={e => setRange(e.target.value, to)} /><span>sampai</span>
          <input type="date" aria-label="Sampai tanggal" value={to} max={isoDate(now)} onChange={e => setRange(from, e.target.value)} />
        </div>
        <select className="sel" aria-label="Sumber dana" value={source} onChange={e => { setSource(e.target.value as CashSource); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); }}>
          <option value="SEMUA">Semua sumber</option>
          {(Object.keys(SRC) as CashSource[]).map(s => <option key={s}>{s}</option>)}
        </select>
        <div className="ksum"><span><b><CountUp value={rows.length} format={idCount} intro={false} /></b> entri</span><span>Masuk <b className="in-t">+<CountUp value={fIn} format={rpCount} intro={false} /></b></span><span>Keluar <b className="out-t">−<CountUp value={fOut} format={rpCount} intro={false} /></b></span></div>
      </div>

      <div className="table-wrap">
        <table className="ledger">
          <thead><tr><th>Tanggal dan waktu</th><th>Sumber dana</th><th>Deskripsi</th><th className="r">Masuk</th><th className="r">Keluar</th><th className="r">Saldo berjalan<Info>Dihitung dari semua entri, tidak ikut filter. Entri tidak bisa diubah atau dihapus: koreksi dan refund dicatat sebagai entri baru.</Info></th></tr></thead>
          <tbody key={swap}>
            {shown.length === 0 && <tr><td colSpan={6}><div className="empty"><i className="ph ph-tray" />Tidak ada entri pada rentang dan sumber ini.</div></td></tr>}
            {shown.map((c, i) => {
              const fresh = c.at < freshBefore, sw = !fresh && swap > 0 && i < 14, fi = fresh ? { '--i': Math.min(i - firstFresh, 14) } as React.CSSProperties : sw ? { '--i': i } as React.CSSProperties : undefined;
              const day = startOfDay(c.at), head = i === 0 || day !== startOfDay(shown[i - 1].at); const s = byDay.get(day)!, st = SRC[c.source];
              return (
                <Fragment key={c.id}>
                  {head && <tr className={`day-h ${fresh ? 'fresh' : sw ? 'swap' : ''}`} style={fi}><td colSpan={6}><CalHead t={day} now={now} /><span className="dsum">{s.in ? <span className="in-t">+{rp(s.in)}</span> : ''}{s.in && s.out ? ' · ' : ''}{s.out ? <span className="out-t">−{rp(s.out)}</span> : ''}</span></td></tr>}
                  <tr className={fresh ? 'fresh' : sw ? 'swap' : ''} style={fi}>
                    <td className="c-time when small num">{hm(c.at)}</td>
                    <td className="c-src"><span className="src-tag" style={{ background: st.bg, color: st.fg }}><i className={`ph ${st.icon}`} />{c.source}</span></td>
                    <td className="c-desc"><div className="ds"><Desc c={c} /></div>{c.source === 'Manual' && <div className="by">{c.by}</div>}</td>
                    {c.type === 'IN'
                      ? <><td className="c-in r num in-v">+{rp(c.amount)}</td><td className="r empty-amt"><span className="dash">—</span></td></>
                      : <><td className="r empty-amt"><span className="dash">—</span></td><td className="c-out r num out-v">−{rp(c.amount)}</td></>}
                    <td className={`c-bal r num bal ${c.balance < 0 ? 'loss' : ''}`}>{c.balance < 0 ? '−' + rp(-c.balance) : rp(c.balance)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {dayList.length > days && <button className="more-big" onClick={() => { setFreshBefore(cutoff); setDays(days + 7); }}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(7, dayList.length - days)} hari sebelumnya<span className="muted">{days} dari {dayList.length} hari</span></button>}
      </div>
    </>
  );
}

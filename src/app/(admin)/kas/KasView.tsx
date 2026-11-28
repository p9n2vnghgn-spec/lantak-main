'use client';
import Info from '@/components/Info';
import Link from 'next/link';
import CountUp, { rpCount, idCount, rpSignedCount } from '@/components/CountUp';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useRef, useState, useTransition } from 'react';
import { accountLabel, type CashEntry, type CashSource, type Closing } from '@/lib/domain';
import type { CashDay, CashFilter, LedgerRow } from '@/lib/data';
import { fetchCashDays, fetchCashRows } from '@/app/queries';
import { rp, hm, startOfDay, monthStart, isoDate, fromIso, todayISO, parseNum } from '@/lib/format';
import { useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import { CalHead, downloadCsv } from '@/components/cal';
import { addManualCash, addTransfer, tagCashAccount } from '@/app/actions';
import { AccountPick, rememberAccount, useAccounts, useActiveAccounts, useDefaultAccount } from '@/components/accounts';
import CloseDay from './CloseDay';

const SRC: Record<CashSource, { icon: string; bg: string; fg: string }> = {
  'Pembayaran Pesanan': { icon: 'ph-receipt', bg: 'var(--c-F1EFEA)', fg: 'var(--c-161616)' },
  'Pembelian Supplier': { icon: 'ph-storefront', bg: 'var(--c-E8E5DF)', fg: 'var(--c-3F3C37)' },
  'Ongkir': { icon: 'ph-truck', bg: 'var(--c-EFEDE8)', fg: 'var(--c-3F3C37)' },
  'Manual': { icon: 'ph-pencil-simple', bg: 'var(--c-E8E5DF)', fg: 'var(--c-3F3C37)' },
  'Pindah Dana': { icon: 'ph-arrows-left-right', bg: 'var(--c-EFEDE8)', fg: 'var(--c-3F3C37)' },
  'Biaya Bank': { icon: 'ph-percent', bg: 'var(--c-EFEDE8)', fg: 'var(--c-3F3C37)' },
};
type Kind = 'IN' | 'OUT' | 'MOVE' | 'FEE';
const KINDS: [Kind, string][] = [['IN', 'Masuk'], ['OUT', 'Keluar'], ['MOVE', 'Pindah dana'], ['FEE', 'Biaya bank']];
type Preset = 'semua' | 'hari' | '7' | '30' | 'bulan' | 'custom';

function Desc({ c }: { c: CashEntry }) {
  const m = c.ref ? c.desc.match(/EMS-[\w-]+/) : null;
  if (!m || !c.ref) return <>{c.desc}</>;
  const [a, b] = c.desc.split(m[0]);
  return <>{a}<Link href={`/pesanan/${c.ref}`}>{m[0]}</Link>{b}</>;
}

export type KasInitial = { days: CashDay[]; rows: LedgerRow[]; month: { in: number; out: number }; saldo: number; untagged: number; tz: string };
const PER = 7; // days shown per step
/** Midnight of a calendar day ("2026-11-28") in the browser's time zone. */
const midnight = (day: string) => new Date(`${day}T00:00:00`).getTime();

export default function KasView({ initial, admin, balances, closings }: { initial: KasInitial; admin: string; balances: Record<string, number>; closings: Closing[] }) {
  const now = useNow();
  const toast = useToast(), router = useRouter();
  const [pending, start] = useTransition();
  const [preset, setPreset] = useState<Preset>('semua');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [source, setSource] = useState<'SEMUA' | CashSource>('SEMUA');
  const [days, setDays] = useState(7);
  const [freshBefore, setFreshBefore] = useState(-Infinity); // entries older than this were just revealed
  const [form, setForm] = useState(false);
  const [draft, setDraft] = useState({ kind: 'OUT' as Kind, amount: 0, desc: '', date: '' });
  // Accounts: which one a manual entry uses (null = the default), the pair for a transfer, and the account filter.
  const accounts = useAccounts(), active = useActiveAccounts();
  const defIn = useDefaultAccount('in'), defOut = useDefaultAccount('out');
  const [acc, setAcc] = useState<string | null>(null);
  const [move, setMove] = useState<{ from: string | null; to: string | null }>({ from: null, to: null });
  const [accF, setAccF] = useState<'SEMUA' | 'NONE' | string>('SEMUA');
  const [closing, setClosing] = useState(false);
  const [tagging, setTagging] = useState<string | null>(null);
  const [err, setErr] = useState<{ amount?: boolean; desc?: boolean; date?: boolean }>({});
  // Bumped when the range or source changes: the summary rolls and the first rows re-enter.
  const [swap, setSwap] = useState(0);

  // What the database sent for the current filter: the days that have entries (with their sums) and the
  // entries of the days shown. Running balances come with each entry.
  const [dayList, setDayList] = useState<CashDay[]>(initial.days);
  const [rows, setRows] = useState<LedgerRow[]>(initial.rows);
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const firstOpen = accounts.length ? Math.min(...accounts.map(a => a.openingAt)) : Infinity;
  // The filter as the database reads it. Ranges are whole days in the browser's own time zone.
  const tz = typeof Intl === 'undefined' ? initial.tz : Intl.DateTimeFormat().resolvedOptions().timeZone;
  const s0 = now === null ? 0 : startOfDay(now);
  const [a, b] = now === null ? [-Infinity, Infinity] : ({ hari: [s0, Infinity], '7': [s0 - 6 * 864e5, Infinity], '30': [s0 - 29 * 864e5, Infinity], bulan: [monthStart(), Infinity],
    custom: [from ? fromIso(from) : -Infinity, to ? fromIso(to) + 864e5 : Infinity], semua: [-Infinity, Infinity] } as Record<Preset, number[]>)[preset];
  const filter: CashFilter = { from: Number.isFinite(a) ? a : null, to: Number.isFinite(b) ? b : null, source: source === 'SEMUA' ? null : source,
    account: accF === 'SEMUA' || accF === 'NONE' ? null : accF, untagged: accF === 'NONE', tz };
  const fkey = JSON.stringify({ ...filter, from: preset === 'custom' ? filter.from : preset, to: preset === 'custom' ? filter.to : null });
  const firstKey = JSON.stringify({ from: 'semua', to: null, source: null, account: null, untagged: false, tz: initial.tz });
  const asked = useRef(firstKey);
  // Answers kept for the visit: a filter seen before shows at once, then refreshes quietly.
  const memo = useRef(new Map<string, { days: CashDay[]; rows: LedgerRow[] }>([[firstKey, { days: initial.days, rows: initial.rows }]]));
  // After a save, the page's server data is new (router.refresh): forget what was kept and ask again.
  const [seenInit, setSeenInit] = useState(initial), [rev, setRev] = useState(0), seenRev = useRef(0);
  if (seenInit !== initial) { setSeenInit(initial); setRev(r => r + 1); }
  useEffect(() => {
    if (now === null) return;
    const fresh = rev !== seenRev.current;
    if (!fresh && fkey === asked.current) return;
    if (fresh) { seenRev.current = rev; memo.current = new Map([[firstKey, { days: initial.days, rows: initial.rows }]]); }
    asked.current = fkey;
    const my = ++seq.current, key = fkey;
    (async () => {
      const hit = memo.current.get(key);
      if (hit) { setDayList(hit.days); setRows(hit.rows); setDays(PER); } else setLoading(true);
      // Days and entries in one go: the entries of the last 7 calendar days are usually the 7 days shown.
      // Only when those days lie further back (quiet days, an older range) is a second, smaller read needed.
      const guess = startOfDay(now - (PER - 1) * 864e5);
      const [ds, recent] = await Promise.all([fetchCashDays(filter), fetchCashRows(filter, guess)]);
      const need = ds.length ? midnight(ds[Math.min(PER, ds.length) - 1].day) : guess;
      const rs = need < guess ? [...recent, ...await fetchCashRows({ ...filter, to: Math.min(filter.to ?? Infinity, guess) }, need)] : recent.filter(c => c.at >= need);
      memo.current.set(key, { days: ds, rows: rs });
      if (my !== seq.current) return;
      setDayList(ds); setRows(rs); setDays(PER);
    })().catch(() => toast('Buku Kas gagal dimuat. Coba lagi.', 'ph-warning')).finally(() => { if (my === seq.current) setLoading(false); });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- fkey is the filter; rev marks new server data
  }, [fkey, now, rev]);
  if (now === null) return <div className="head"><div><h1>Buku Kas</h1><p>Menyiapkan…</p></div></div>;

  const { saldo, untagged } = initial, inM = initial.month.in, outM = initial.month.out;
  // Totals for the whole filter come from the day sums (transfers are already left out unless one account is shown).
  const total = dayList.reduce((t, d) => ({ n: t.n + d.n, in: t.in + d.in, out: t.out + d.out }), { n: 0, in: 0, out: 0 });
  const fIn = total.in, fOut = total.out;
  const accTotal = active.reduce((t, x) => t + (balances[x.id] ?? x.opening), 0);
  const oneAcc = accF !== 'SEMUA' && accF !== 'NONE' ? accounts.find(x => x.id === accF) : undefined;
  const pickAcc = (v: string) => { setAccF(v); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); };
  const monthName = new Date(now).toLocaleDateString('id-ID', { month: 'long' });
  const byDay = new Map(dayList.map(d => [d.day, d]));
  // Whole days, newest first: 7 days, then 7 more per click.
  const cutoff = dayList.length ? midnight(dayList[Math.min(days, dayList.length) - 1].day) : 0;
  const shown = rows.filter(c => c.at >= cutoff);
  const firstFresh = shown.findIndex(c => c.at < freshBefore);
  const moreDays = async () => {
    const next = Math.min(days + PER, dayList.length), since = midnight(dayList[next - 1].day), my = ++seq.current;
    setLoading(true);
    try {
      const rs = await fetchCashRows(filter, since);
      if (my !== seq.current) return;
      setFreshBefore(cutoff); setRows(rs); setDays(days + PER);
    } catch { toast('Hari sebelumnya gagal dimuat.', 'ph-warning'); }
    finally { if (my === seq.current) setLoading(false); }
  };

  const pickPreset = (p: Preset) => { if (p === preset) return; setPreset(p); setFrom(''); setTo(''); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); };
  const setRange = (f: string, t: string) => { if (f && t && f > t) [f, t] = [t, f]; setFrom(f); setTo(t); setPreset(f || t ? 'custom' : 'semua'); setDays(7); setFreshBefore(-Infinity); setSwap(n => n + 1); };
  const openForm = (desc = '', kind: Kind = 'OUT') => { setForm(desc || kind !== 'OUT' ? true : !form); setClosing(false); setDraft({ kind, amount: 0, desc, date: todayISO() }); setErr({}); setAcc(null); setMove({ from: null, to: null }); };
  const hasAcc = active.length > 0;
  const entryAcc = acc ?? (draft.kind === 'IN' ? defIn : defOut);
  const moveFrom = move.from ?? defOut, moveTo = move.to ?? active.find(x => x.id !== moveFrom)?.id ?? '';
  const save = () => {
    const isMove = draft.kind === 'MOVE';
    const e = { amount: !(draft.amount > 0), desc: !isMove && !draft.desc.trim(), date: !draft.date };
    setErr(e);
    if (e.amount || e.desc || e.date) { toast(e.amount ? 'Jumlah harus lebih dari 0.' : e.desc ? 'Deskripsi wajib diisi.' : 'Tanggal wajib diisi.', 'ph-warning'); return; }
    if (isMove && moveFrom === moveTo) { toast('Rekening asal dan tujuan harus berbeda.', 'ph-warning'); return; }
    start(async () => {
      const r = isMove ? await addTransfer({ from: moveFrom, to: moveTo, amount: draft.amount, date: draft.date, desc: draft.desc })
        : await addManualCash({ type: draft.kind === 'IN' ? 'IN' : 'OUT', amount: draft.amount, desc: draft.desc.trim(), date: draft.date, accountId: hasAcc ? entryAcc : null, fee: draft.kind === 'FEE' });
      if (!r.ok) { toast(r.message, 'ph-warning'); return; }
      if (isMove) { rememberAccount('out', moveFrom); toast(`Pindah dana ${rp(draft.amount)} dicatat.`, 'ph-arrows-left-right', 'PINDAH_DANA'); }
      else { if (hasAcc) rememberAccount(draft.kind === 'IN' ? 'in' : 'out', entryAcc); toast(`${draft.kind === 'FEE' ? 'Biaya bank' : `Entri manual ${draft.kind === 'IN' ? 'masuk' : 'keluar'}`} ${rp(draft.amount)} dicatat.`, 'ph-check-circle', draft.kind === 'FEE' ? 'BIAYA_BANK' : 'ENTRI_KAS_MANUAL'); }
      setForm(false); router.refresh();
    });
  };
  const tag = (entry: string, account: string) => start(async () => {
    const r = await tagCashAccount(entry, account);
    if (!r.ok) { toast(r.message, 'ph-warning'); return; }
    setTagging(null); toast('Rekening entri ditandai.', 'ph-bank', 'TANDAI_REKENING'); router.refresh();
  });
  const accOf = (id: string | null) => { const x = id ? accounts.find(y => y.id === id) : undefined; return x ? accountLabel(x) : null; };
  const exportCsv = async () => {
    // KAS-6: follows the active filter: every entry, not only the days on screen
    let rows: LedgerRow[];
    try { rows = await fetchCashRows(filter, null, 20000); } catch { toast('Ekspor gagal. Coba lagi.', 'ph-warning'); return; }
    const fmt = (t: number) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '');
    const name = `Buku-Kas-Lantak-${todayISO()}.csv`;
    downloadCsv(name, ['Tanggal dan Waktu', 'Tipe', 'Sumber Dana', 'Rekening', 'Deskripsi', 'Mutasi', oneAcc ? `Saldo ${oneAcc.name}` : 'Saldo Berjalan'],
      rows.map(c => [fmt(c.at), c.type === 'IN' ? 'Masuk' : 'Keluar', c.source, accOf(c.account) ?? '', c.desc, (c.type === 'IN' ? '' : '-') + c.amount, oneAcc ? c.accBalance ?? '' : c.balance]));
    toast(`${name} diunduh (${rows.length.toLocaleString('id-ID')} entri)`, 'ph-file-csv');
  };

  return (
    <>
      <div className="head">
        <div><h1>Buku Kas</h1></div>
        <div className="actions">
          <button className="btn btn-line" onClick={exportCsv}><i className="ph ph-file-csv" />Ekspor CSV</button>
          <button className="btn btn-line" onClick={() => openForm('Refund ')}><i className="ph ph-arrow-counter-clockwise" />Catat refund</button>
          {hasAcc && <button className="btn btn-line" aria-expanded={closing} onClick={() => { setClosing(!closing); setForm(false); }}><i className="ph ph-seal-check" />Tutup hari</button>}
          <button className="btn btn-primary" aria-expanded={form} onClick={() => openForm()}><i className={`ph ph-${form ? 'x' : 'plus'}`} />{form ? 'Tutup formulir' : 'Entri manual'}</button>
        </div>
      </div>

      <div className="strip kas-strip">
        <div><span className="k"><i className="ph ph-wallet" style={{ color: 'var(--accent)' }} />{hasAcc ? <>Saldo buku kas<Info>Dari seluruh entri sejak awal, termasuk yang dicatat sebelum ada rekening. Uang yang benar-benar ada di bank terlihat di kartu rekening.</Info></> : 'Saldo saat ini'}</span><span className={`v num ${saldo < 0 ? 'neg' : ''}`}><span className={`hl ${saldo < 0 ? 'red' : ''}`}><CountUp value={saldo} format={rpCount} /></span></span></div>
        <div><span className="k"><i className="ph ph-arrow-down-left" style={{ color: 'var(--c-161616)' }} />Total masuk {monthName}</span><span className="v num in-t">+<CountUp value={inM} format={rpCount} /></span></div>
        <div><span className="k"><i className="ph ph-arrow-up-right" style={{ color: 'var(--ink-3)' }} />Total keluar {monthName}</span><span className="v num out-t">−<CountUp value={outM} format={rpCount} /></span></div>
      </div>

      {hasAcc && (
        <div className="acc-strip" role="group" aria-label="Saldo per rekening">
          {active.map(x => (
            <button key={x.id} className={`acc-card ${accF === x.id ? 'on' : ''}`} aria-pressed={accF === x.id} onClick={() => pickAcc(accF === x.id ? 'SEMUA' : x.id)} title={`Tampilkan hanya ${accountLabel(x)}`}>
              <span className="k"><i className="ph ph-bank" />{accountLabel(x)}</span>
              <CountUp className={`v num ${(balances[x.id] ?? 0) < 0 ? 'loss' : ''}`} value={balances[x.id] ?? x.opening} format={rpSignedCount} intro={false} />
            </button>
          ))}
          <div className="acc-card total"><span className="k">Total di rekening</span><CountUp className={`v num ${accTotal < 0 ? 'loss' : ''}`} value={accTotal} format={rpSignedCount} intro={false} /></div>
          {untagged > 0 && <button className={`chip fix-chip acc-untag ${accF === 'NONE' ? 'on' : ''}`} aria-pressed={accF === 'NONE'} onClick={() => pickAcc(accF === 'NONE' ? 'SEMUA' : 'NONE')}><i className="ph ph-warning" />Belum ditandai rekening <span className="c">{untagged}</span></button>}
        </div>
      )}

      {closing && <CloseDay accounts={accounts} closings={closings} now={now} onClose={() => setClosing(false)} />}

      {form && (
        <section className="card kform">
          <div className="card-h"><h2>{draft.kind === 'MOVE' ? 'Pindah dana' : draft.kind === 'FEE' ? 'Biaya bank' : 'Entri manual'}</h2><span className="sub">atas nama {admin}</span></div>
          <div className="kform-kind"><div className="seg" role="group" aria-label="Jenis entri">
            {KINDS.filter(([k]) => hasAcc || k === 'IN' || k === 'OUT').map(([k, l]) => <button key={k} className={draft.kind === k ? `on ${k === 'IN' ? 'in' : 'out'}` : ''}
              onClick={() => setDraft({ ...draft, kind: k, desc: k === 'FEE' && !draft.desc ? 'Biaya transfer antar bank' : draft.desc })}>{l}</button>)}</div>
            {draft.kind === 'MOVE' && <span className="hint"><i className="ph ph-info" />Bukan pemasukan atau pengeluaran: tidak mengubah total masuk, keluar, laba, atau pajak.</span>}</div>
          {hasAcc && <div className="kform-acc">
            {draft.kind === 'MOVE' ? <>
              <AccountPick label="Dari rekening" value={moveFrom} onChange={id => setMove(m => ({ ...m, from: id }))} />
              <AccountPick label="Ke rekening" value={moveTo} onChange={id => setMove(m => ({ ...m, to: id }))} />
            </> : <AccountPick label={draft.kind === 'IN' ? 'Masuk ke rekening' : 'Keluar dari rekening'} value={entryAcc} onChange={setAcc} />}
          </div>}
          <div className="grid">
            <label className={`field ${err.amount ? 'err' : ''}`}><span>Jumlah</span><span className="money"><em>Rp</em><input inputMode="numeric" placeholder="0" value={draft.amount ? draft.amount.toLocaleString('id-ID') : ''} onChange={e => setDraft({ ...draft, amount: parseNum(e.target.value) })} /></span></label>
            <label className={`field ${err.date ? 'err' : ''}`}><span>Tanggal</span><input type="date" max={isoDate(now)} value={draft.date} onChange={e => setDraft({ ...draft, date: e.target.value })} /></label>
            <label className={`field wide ${err.desc ? 'err' : ''}`}><span>{draft.kind === 'MOVE' ? 'Catatan (opsional)' : 'Deskripsi'}</span><input maxLength={160} placeholder={draft.kind === 'MOVE' ? 'mis. Untuk bayar supplier besok' : 'mis. Refund pesanan ke pelanggan'} value={draft.desc} onChange={e => setDraft({ ...draft, desc: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') save(); }} /></label>
          </div>
          <div className="kform-foot">
            <span className="hint"><i className="ph ph-lock-simple" />Tidak bisa diubah setelah disimpan</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><button className="btn btn-ghost btn-sm" onClick={() => setForm(false)}>Batal</button><button className="btn btn-primary btn-sm" disabled={pending} onClick={save}><i className="ph ph-floppy-disk" />{pending ? 'Menyimpan…' : draft.kind === 'MOVE' ? 'Simpan pindah dana' : 'Simpan entri'}</button></span>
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
        {accounts.length > 0 && <select className="sel" aria-label="Rekening" value={accF} onChange={e => pickAcc(e.target.value)}>
          <option value="SEMUA">Semua rekening</option>
          {accounts.map(x => <option key={x.id} value={x.id}>{accountLabel(x)}</option>)}
          <option value="NONE">Belum ditandai</option>
        </select>}
        <div className="ksum"><span><b><CountUp value={total.n} format={idCount} intro={false} /></b> entri</span><span>Masuk <b className="in-t">+<CountUp value={fIn} format={rpCount} intro={false} /></b></span><span>Keluar <b className="out-t">−<CountUp value={fOut} format={rpCount} intro={false} /></b></span></div>
      </div>

      <div className="table-wrap">
        <table className="ledger">
          <thead><tr><th>Tanggal dan waktu</th><th>Sumber dana</th><th>Deskripsi</th><th className="r">Masuk</th><th className="r">Keluar</th><th className="r">{oneAcc ? `Saldo ${oneAcc.name}` : 'Saldo berjalan'}<Info>{oneAcc ? `Saldo rekening ini dari saldo awalnya per tanggal mulai.` : 'Dihitung dari semua entri, tidak ikut filter.'} Entri tidak bisa diubah atau dihapus: koreksi dan refund dicatat sebagai entri baru.</Info></th></tr></thead>
          <tbody key={swap} className={loading ? 'loading' : undefined}>
            {shown.length === 0 && <tr><td colSpan={6}><div className="empty"><i className="ph ph-tray" />Tidak ada entri pada rentang dan sumber ini.</div></td></tr>}
            {shown.map((c, i) => {
              const fresh = c.at < freshBefore, sw = !fresh && swap > 0 && i < 14, fi = fresh ? { '--i': Math.min(i - firstFresh, 14) } as React.CSSProperties : sw ? { '--i': i } as React.CSSProperties : undefined;
              const day = startOfDay(c.at), head = i === 0 || day !== startOfDay(shown[i - 1].at); const s = byDay.get(isoDate(c.at)) ?? { in: 0, out: 0 }, st = SRC[c.source];
              return (
                <Fragment key={c.id}>
                  {head && <tr className={`day-h ${fresh ? 'fresh' : sw ? 'swap' : ''}`} style={fi}><td colSpan={6}><CalHead t={day} now={now} /><span className="dsum">{s.in ? <span className="in-t">+{rp(s.in)}</span> : ''}{s.in && s.out ? ' · ' : ''}{s.out ? <span className="out-t">−{rp(s.out)}</span> : ''}</span></td></tr>}
                  <tr className={fresh ? 'fresh' : sw ? 'swap' : ''} style={fi}>
                    <td className="c-time when small num">{hm(c.at)}</td>
                    <td className="c-src"><span className="src-tag" style={{ background: st.bg, color: st.fg }}><i className={`ph ${st.icon}`} />{c.source}</span>
                      {c.account ? <span className="acc-tag"><i className="ph ph-bank" />{accOf(c.account)}</span>
                        : hasAcc && c.at >= firstOpen && (tagging === c.id
                          ? <select className="sel acc-tagsel" autoFocus aria-label="Pilih rekening" defaultValue="" disabled={pending} onBlur={() => setTagging(null)} onChange={e => e.target.value && tag(c.id, e.target.value)}>
                              <option value="" disabled>Pilih rekening…</option>
                              {active.filter(x => x.openingAt <= c.at).map(x => <option key={x.id} value={x.id}>{accountLabel(x)}</option>)}</select>
                          : <button className="acc-tagbtn" onClick={() => setTagging(c.id)}><i className="ph ph-plus" />Rekening</button>)}</td>
                    <td className="c-desc"><div className="ds"><Desc c={c} /></div>{['Manual', 'Pindah Dana', 'Biaya Bank'].includes(c.source) && <div className="by">{c.by}</div>}</td>
                    {c.type === 'IN'
                      ? <><td className="c-in r num in-v">+{rp(c.amount)}</td><td className="r empty-amt"><span className="dash">—</span></td></>
                      : <><td className="r empty-amt"><span className="dash">—</span></td><td className="c-out r num out-v">−{rp(c.amount)}</td></>}
                    {(() => { const v = oneAcc ? c.accBalance ?? undefined : c.balance; return v === undefined ? <td className="c-bal r num bal muted">—</td>
                      : <td className={`c-bal r num bal ${v < 0 ? 'loss' : ''}`}>{v < 0 ? '−' + rp(-v) : rp(v)}</td>; })()}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {dayList.length > days && <button className="more-big" disabled={loading} onClick={moreDays}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(7, dayList.length - days)} hari sebelumnya<span className="muted">{days} dari {dayList.length} hari</span></button>}
      </div>
    </>
  );
}

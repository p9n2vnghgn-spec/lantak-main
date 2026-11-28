'use client';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motionNow, reducedMotion } from '@/lib/motion';
import { STATUS, STATUS_KEYS, CHIP_LABEL, type SlimOrder, type Shop, type Status } from '@/lib/domain';
import type { OrderPage, StatusCounts } from '@/lib/data';
import { fetchOrders, fetchPaidSince } from '@/app/queries';
import { downloadZip } from '@/components/invoice/render';
import { rp, startOfDay, todayISO } from '@/lib/format';
import { When, useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import CountUp, { intCount, shortIn } from '@/components/CountUp';

function Deadline({ o }: { o: SlimOrder }) {
  const now = useNow();
  if (!o.sourcingDeadline || now === null) return null;
  const diff = o.sourcingDeadline - now;
  if (diff <= 0) return <div className="dl late"><i className="ph ph-warning" />Lewat tenggat, pertimbangkan refund</div>;
  const h = Math.floor(diff / 36e5);
  return <div className="dl"><i className="ph ph-hourglass-medium" />{h >= 24 ? `Tenggat ${Math.round(h / 24)} hari lagi` : h >= 1 ? `Tenggat ${h} jam lagi` : 'Tenggat < 1 jam'}</div>;
}

const PAGE = 25;

/** The order list. Filtering, searching and paging happen in the database: the page holds only the rows
 *  it shows, however many orders there are. */
export default function PesananList({ initial, counts: initialCounts, shop, initialStatus, initialQuery }: {
  initial: OrderPage; counts: StatusCounts; shop: Shop; initialStatus: string; initialQuery: string;
}) {
  const toast = useToast();
  const [status, setStatus] = useState<'SEMUA' | Status>(STATUS[initialStatus as Status] ? initialStatus as Status : 'SEMUA');
  const [q, setQ] = useState(initialQuery);
  // A new ?q= from the global search replaces the local query (state adjusted during render, not in an effect).
  const [seenQuery, setSeenQuery] = useState(initialQuery);
  if (seenQuery !== initialQuery) { setSeenQuery(initialQuery); setQ(initialQuery); }
  const [rows, setRows] = useState<SlimOrder[]>(initial.rows);
  const [total, setTotal] = useState(initial.total);
  const [counts, setCounts] = useState<StatusCounts>(initialCounts);
  const [loading, setLoading] = useState(false);
  const [freshFrom, setFreshFrom] = useState(Infinity); // rows from this index were just revealed
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const nowT = useNow();
  const waiting = counts.MENUNGGU_PEMBAYARAN ?? { n: 0, total: 0 };
  const term = q.trim();

  // Ask the database whenever the status or the search changes (search waits for a pause in typing).
  // Answers are kept for the visit: going back to a filter shows it at once, then refreshes quietly.
  const asked = useRef(`${status}|${initialQuery}`), seq = useRef(0);
  const memo = useRef(new Map<string, { rows: SlimOrder[]; total: number; counts: StatusCounts }>([[`${status}|${initialQuery.trim()}`, { rows: initial.rows, total: initial.total, counts: initialCounts }]]));
  useEffect(() => {
    const key = `${status}|${term}`;
    if (key === asked.current) return;
    const id = setTimeout(async () => {
      asked.current = key; const my = ++seq.current;
      const hit = memo.current.get(key);
      if (hit) { setRows(hit.rows); setTotal(hit.total); setCounts(hit.counts); setFreshFrom(Infinity); } else setLoading(true);
      try {
        const r = await fetchOrders({ status, q: term, offset: 0, limit: PAGE });
        memo.current.set(key, { rows: r.page.rows, total: r.page.total, counts: r.counts });
        if (my !== seq.current) return;
        setRows(r.page.rows); setTotal(r.page.total); setCounts(r.counts); setFreshFrom(Infinity);
      } catch { toast('Daftar pesanan gagal dimuat. Coba lagi.', 'ph-warning'); }
      finally { if (my === seq.current) setLoading(false); }
    }, term === asked.current.split('|')[1] ? 0 : 300);
    return () => clearTimeout(id);
  }, [status, term, toast]);

  const more = async () => {
    setLoading(true);
    try {
      const r = await fetchOrders({ status, q: term, offset: rows.length, limit: PAGE });
      setFreshFrom(rows.length); setRows(rs => [...rs, ...r.page.rows]); setTotal(r.page.total); setCounts(r.counts);
    } catch { toast('Pesanan berikutnya gagal dimuat.', 'ph-warning'); }
    finally { setLoading(false); }
  };

  // Flip: rows that stay slide to their new place when the status filter changes; new rows fade in.
  // Only the first 60 rows take part, so a long list stays cheap.
  const tbody = useRef<HTMLTableSectionElement>(null);
  const flip = useRef<unknown>(null);
  useLayoutEffect(() => {
    const m = motionNow(), state = flip.current, tb = tbody.current;
    if (!m || !state || !tb) return;
    flip.current = null;
    const table = tb.closest('table');
    table?.classList.add('flipping');
    m.Flip.from(state as Parameters<typeof m.Flip.from>[0], {
      targets: [...tb.querySelectorAll('tr[data-flip-id]')].slice(0, 60), duration: .5, ease: 'power3.out',
      onEnter: els => m.gsap.fromTo(els, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .35, stagger: .012, ease: 'power2.out' }),
      onComplete: () => table?.classList.remove('flipping'),
    });
  }, [rows]);

  const pick = (s: 'SEMUA' | Status) => {
    const m = motionNow();
    if (m && !reducedMotion() && tbody.current && s !== status) flip.current = m.Flip.getState([...tbody.current.querySelectorAll('tr[data-flip-id]')].slice(0, 60));
    setStatus(s);
    const u = new URL(location.href);
    if (s === 'SEMUA') u.searchParams.delete('status'); else u.searchParams.set('status', s);
    history.replaceState(null, '', u);
  };

  // PSN-3/4: render every invoice paid today into one ZIP, one by one with progress
  async function bulk(kind: 'pelanggan' | 'pajak') {
    if (nowT === null) return;
    setBusy(kind); setProgress('Memuat pesanan…');
    try {
      const todayPaid = await fetchPaidSince(startOfDay(nowT));
      if (!todayPaid.length) { toast('Tidak ada pesanan yang dibayar hari ini.', 'ph-info'); return; }
      const file = await downloadZip(kind, todayPaid, shop, todayISO(), n => setProgress(`Merender ${n} dari ${todayPaid.length}`));
      toast(`${file} diunduh (${todayPaid.length} ${kind === 'pajak' ? 'PDF A4' : 'PNG'})`, 'ph-file-zip');
    } catch { toast('Invoice gagal dibuat. Coba lagi.', 'ph-warning'); }
    finally { setBusy(null); setProgress(''); }
  }

  return (
    <>
      <div className="head">
        <div><h1>Pesanan</h1></div>
        <div className="actions">
          <button className="btn btn-line" disabled={!!busy} onClick={() => bulk('pelanggan')}><i className="ph ph-file-image" />{busy === 'pelanggan' ? progress : 'Invoice pelanggan hari ini'}</button>
          <button className="btn btn-line" disabled={!!busy} onClick={() => bulk('pajak')}><i className="ph ph-file-pdf" />{busy === 'pajak' ? progress : 'Invoice pajak hari ini'}</button>
          <Link className="btn btn-line" href="/pesanan/impor"><i className="ph ph-download-simple" />Impor perincian</Link>
          <Link className="btn btn-primary" href="/pesanan/baru"><i className="ph ph-plus" />Pesanan baru</Link>
        </div>
      </div>

      {waiting.n > 0 && status !== 'MENUNGGU_PEMBAYARAN' && (
        <button className="wait-bar" onClick={() => pick('MENUNGGU_PEMBAYARAN')}>
          <span><b className="num"><CountUp value={waiting.n} format={intCount} intro={false} /></b> pesanan menunggu pembayaran</span>
          <span className="amt num" title={rp(waiting.total)}><CountUp value={waiting.total} format={shortIn(waiting.total)} intro={false} /></span>
          <i className="ph ph-caret-right" aria-hidden="true" />
        </button>
      )}

      <div className="toolbar">
        <div className="filters" role="tablist" aria-label="Filter status">
          <button className={`chip ${status === 'SEMUA' ? 'on' : ''}`} role="tab" aria-selected={status === 'SEMUA'} onClick={() => pick('SEMUA')}>Semua</button>
          {STATUS_KEYS.map(s => <button key={s} className={`chip ${status === s ? 'on' : ''}`} role="tab" aria-selected={status === s} title={STATUS[s].label} onClick={() => pick(s)}>{CHIP_LABEL[s] ?? STATUS[s].label}{s === 'MENUNGGU_PEMBAYARAN' && waiting.n > 0 && <span className="c">{waiting.n}</span>}</button>)}
        </div>
        <label className="search"><i className="ph ph-magnifying-glass" /><input placeholder="Cari kode, nama, atau No HP" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" /></label>
      </div>

      <div className={`table-wrap ${loading ? 'loading' : ''}`} aria-busy={loading}>
        <table className="orders">
          <thead><tr><th>Kode</th><th>Pelanggan</th><th className="r">Total</th><th>Status</th><th className="c-when">Waktu</th><th className="r">Aksi</th></tr></thead>
          <tbody ref={tbody}>
            {rows.length === 0 && <tr><td colSpan={6}><div className="empty"><i className="ph ph-tray" />{term ? 'Tidak ada pesanan yang cocok dengan pencarian.' : 'Belum ada pesanan dengan status ini.'}</div></td></tr>}
            {rows.map((o, i) => (
              <tr key={o.id} data-flip-id={o.id} className={`${o.status === 'MENUNGGU_PEMBAYARAN' ? 'await' : ''} ${i >= freshFrom ? 'fresh' : ''}`} style={i >= freshFrom ? { '--i': Math.min(i - freshFrom, 14) } as React.CSSProperties : undefined}>
                <td className="c-code"><Link className="code-link" href={`/pesanan/${o.id}`}>{o.code}</Link></td>
                <td className="c-name"><div className="cust">{o.name}</div><div className="src"><i className={`ph ${o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil'}`} />{o.source === 'wa' ? 'Dari WhatsApp' : 'Input manual'}</div></td>
                <td className="c-total r num">{rp(o.total)}</td>
                <td className="c-status"><span className={`pill t-${STATUS[o.status].tone}`}>{STATUS[o.status].label}</span>{o.status === 'SOURCING' && <Deadline o={o} />}</td>
                <td className="c-when when"><When t={o.createdAt} />{o.status !== 'MENUNGGU_PEMBAYARAN' && <i className="ph ph-caret-right row-go" aria-hidden="true" />}</td>
                <td className="c-act r">{o.status === 'MENUNGGU_PEMBAYARAN'
                  ? <Link className="btn btn-primary btn-sm" href={`/pesanan/${o.id}?bayar=1`}><i className="ph ph-check-circle" />Konfirmasi bayar</Link>
                  : <Link className="btn btn-ghost btn-sm" href={`/pesanan/${o.id}`}>Kelola<i className="ph ph-caret-right" /></Link>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length < total && <button className="more-big" disabled={loading} onClick={more}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(PAGE, total - rows.length)} pesanan berikutnya<span className="muted">{rows.length} dari {total.toLocaleString('id-ID')}</span></button>}
    </>
  );
}

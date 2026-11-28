'use client';
import Link from 'next/link';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motionNow, reducedMotion } from '@/lib/motion';
import { STATUS, STATUS_KEYS, CHIP_LABEL, PAID, type Order, type Shop, type Status } from '@/lib/domain';
import { downloadZip } from '@/components/invoice/render';
import { rp, startOfDay, todayISO } from '@/lib/format';
import { When, useNow } from '@/components/time';
import { useToast } from '@/components/ui';
import CountUp, { intCount, shortIn } from '@/components/CountUp';

function Deadline({ o }: { o: Order }) {
  const now = useNow();
  if (!o.sourcingDeadline || now === null) return null;
  const diff = o.sourcingDeadline - now;
  if (diff <= 0) return <div className="dl late"><i className="ph ph-warning" />Lewat tenggat, pertimbangkan refund</div>;
  const h = Math.floor(diff / 36e5);
  return <div className="dl"><i className="ph ph-hourglass-medium" />{h >= 24 ? `Tenggat ${Math.round(h / 24)} hari lagi` : h >= 1 ? `Tenggat ${h} jam lagi` : 'Tenggat < 1 jam'}</div>;
}

export default function PesananList({ orders, shop, initialStatus, initialQuery }: { orders: Order[]; shop: Shop; initialStatus: string; initialQuery: string }) {
  const toast = useToast();
  const [status, setStatus] = useState<'SEMUA' | Status>(STATUS[initialStatus as Status] ? initialStatus as Status : 'SEMUA');
  const [q, setQ] = useState(initialQuery);
  // A new ?q= from the global search replaces the local query (state adjusted during render, not in an effect).
  const [seenQuery, setSeenQuery] = useState(initialQuery);
  if (seenQuery !== initialQuery) { setSeenQuery(initialQuery); setQ(initialQuery); }
  const [limit, setLimit] = useState(25);
  const [freshFrom, setFreshFrom] = useState(Infinity); // rows from this index were just revealed
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const nowT = useNow();
  const today0 = nowT === null ? null : startOfDay(nowT);

  const counts = useMemo(() => Object.fromEntries(STATUS_KEYS.map(s => [s, orders.filter(o => o.status === s).length])), [orders]);
  const waiting = orders.filter(o => o.status === 'MENUNGGU_PEMBAYARAN');
  const waitTotal = waiting.reduce((s, o) => s + o.total, 0);
  const todayPaid = today0 === null ? [] : orders.filter(o => o.createdAt >= today0 && PAID.includes(o.status));
  const term = q.trim().toLowerCase();
  const matched = orders.filter(o => (status === 'SEMUA' || o.status === status) &&
    (!term || o.code.toLowerCase().includes(term) || o.customer.name.toLowerCase().includes(term) || o.customer.phone.includes(term)));
  const list = matched.slice(0, limit);

  // Flip: rows that stay slide to their new place when the status filter changes; new rows fade in.
  // Only the first 60 rows take part, so a 200-row list stays cheap.
  const tbody = useRef<HTMLTableSectionElement>(null);
  const flip = useRef<unknown>(null);
  useLayoutEffect(() => {
    const m = motionNow(), state = flip.current, tb = tbody.current;
    flip.current = null;
    if (!m || !state || !tb) return;
    const table = tb.closest('table');
    table?.classList.add('flipping');
    m.Flip.from(state as Parameters<typeof m.Flip.from>[0], {
      targets: [...tb.querySelectorAll('tr[data-flip-id]')].slice(0, 60), duration: .5, ease: 'power3.out',
      onEnter: els => m.gsap.fromTo(els, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .35, stagger: .012, ease: 'power2.out' }),
      onComplete: () => table?.classList.remove('flipping'),
    });
  }, [status]);

  const pick = (s: 'SEMUA' | Status) => {
    const m = motionNow();
    if (m && !reducedMotion() && tbody.current && s !== status) flip.current = m.Flip.getState([...tbody.current.querySelectorAll('tr[data-flip-id]')].slice(0, 60));
    setStatus(s);
    setLimit(25); setFreshFrom(Infinity);
    const u = new URL(location.href);
    if (s === 'SEMUA') u.searchParams.delete('status'); else u.searchParams.set('status', s);
    history.replaceState(null, '', u);
  };

  // PSN-3/4: render every paid invoice created today into one ZIP, one by one with progress
  async function bulk(kind: 'pelanggan' | 'pajak') {
    if (!todayPaid.length) { toast('Tidak ada pesanan dibayar yang dibuat hari ini.', 'ph-info'); return; }
    setBusy(kind);
    try {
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

      {waiting.length > 0 && status !== 'MENUNGGU_PEMBAYARAN' && (
        <button className="wait-bar" onClick={() => pick('MENUNGGU_PEMBAYARAN')}>
          <span><b className="num"><CountUp value={waiting.length} format={intCount} intro={false} /></b> pesanan menunggu pembayaran</span>
          <span className="amt num" title={rp(waitTotal)}><CountUp value={waitTotal} format={shortIn(waitTotal)} intro={false} /></span>
          <i className="ph ph-caret-right" aria-hidden="true" />
        </button>
      )}

      <div className="toolbar">
        <div className="filters" role="tablist" aria-label="Filter status">
          <button className={`chip ${status === 'SEMUA' ? 'on' : ''}`} role="tab" aria-selected={status === 'SEMUA'} onClick={() => pick('SEMUA')}>Semua</button>
          {STATUS_KEYS.map(s => <button key={s} className={`chip ${status === s ? 'on' : ''}`} role="tab" aria-selected={status === s} title={STATUS[s].label} onClick={() => pick(s)}>{CHIP_LABEL[s] ?? STATUS[s].label}{s === 'MENUNGGU_PEMBAYARAN' && counts[s] > 0 && <span className="c">{counts[s]}</span>}</button>)}
        </div>
        <label className="search"><i className="ph ph-magnifying-glass" /><input placeholder="Cari kode, nama, atau No HP" value={q} onChange={e => { setQ(e.target.value); setLimit(25); }} autoComplete="off" /></label>
      </div>

      <div className="table-wrap">
        <table className="orders">
          <thead><tr><th>Kode</th><th>Pelanggan</th><th className="r">Total</th><th>Status</th><th className="c-when">Waktu</th><th className="r">Aksi</th></tr></thead>
          <tbody ref={tbody}>
            {list.length === 0 && <tr><td colSpan={6}><div className="empty"><i className="ph ph-tray" />{term ? 'Tidak ada pesanan yang cocok dengan pencarian.' : 'Belum ada pesanan dengan status ini.'}</div></td></tr>}
            {list.map((o, i) => (
              <tr key={o.id} data-flip-id={o.id} className={`${o.status === 'MENUNGGU_PEMBAYARAN' ? 'await' : ''} ${i >= freshFrom ? 'fresh' : ''}`} style={i >= freshFrom ? { '--i': Math.min(i - freshFrom, 14) } as React.CSSProperties : undefined}>
                <td className="c-code"><Link className="code-link" href={`/pesanan/${o.id}`}>{o.code}</Link></td>
                <td className="c-name"><div className="cust">{o.customer.name}</div><div className="src"><i className={`ph ${o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil'}`} />{o.source === 'wa' ? 'Dari WhatsApp' : 'Input manual'}</div></td>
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
      {matched.length > limit && <button className="more-big" onClick={() => { setFreshFrom(limit); setLimit(limit + 25); }}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(25, matched.length - limit)} pesanan berikutnya<span className="muted">{limit} dari {matched.length}</span></button>}
    </>
  );
}

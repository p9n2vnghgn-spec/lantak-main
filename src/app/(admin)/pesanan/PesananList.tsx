'use client';
import Link from 'next/link';
import CountUp, { intCount, rpCount } from '@/components/CountUp';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motionNow, reducedMotion } from '@/lib/motion';
import { STATUS, STATUS_KEYS, CHIP_LABEL, PAID, type Order, type Shop, type Status } from '@/lib/domain';
import { downloadZip } from '@/components/invoice/render';
import { rp, startOfDay, todayISO } from '@/lib/format';
import { When, useNow } from '@/components/time';
import { useToast } from '@/components/ui';

function Deadline({ o }: { o: Order }) {
  const now = useNow();
  if (!o.sourcingDeadline || now === null) return null;
  const diff = o.sourcingDeadline - now;
  if (diff <= 0) return <div className="dl late"><i className="ph ph-warning" />Lewat tenggat, pertimbangkan refund</div>;
  const h = Math.floor(diff / 36e5), m = Math.floor(diff % 36e5 / 6e4);
  return <div className="dl"><i className="ph ph-hourglass-medium" />Tenggat {h ? `${h} jam ` : ''}{m} mnt lagi</div>;
}

export default function PesananList({ orders, shop, initialStatus, initialQuery }: { orders: Order[]; shop: Shop; initialStatus: string; initialQuery: string }) {
  const toast = useToast();
  const [status, setStatus] = useState<'SEMUA' | Status>(STATUS[initialStatus as Status] ? initialStatus as Status : 'SEMUA');
  const [q, setQ] = useState(initialQuery);
  // A new ?q= from the global search replaces the local query (state adjusted during render, not in an effect).
  const [seenQuery, setSeenQuery] = useState(initialQuery);
  if (seenQuery !== initialQuery) { setSeenQuery(initialQuery); setQ(initialQuery); }
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState('');
  const nowT = useNow();
  const today0 = nowT === null ? null : startOfDay(nowT);

  const counts = useMemo(() => Object.fromEntries(STATUS_KEYS.map(s => [s, orders.filter(o => o.status === s).length])), [orders]);
  const waiting = orders.filter(o => o.status === 'MENUNGGU_PEMBAYARAN');
  const active = orders.filter(o => !['SELESAI', 'DIBATALKAN', 'MENUNGGU_PEMBAYARAN'].includes(o.status));
  const todayPaid = today0 === null ? [] : orders.filter(o => o.createdAt >= today0 && PAID.includes(o.status));
  const term = q.trim().toLowerCase();
  const list = orders.filter(o => (status === 'SEMUA' || o.status === status) &&
    (!term || o.code.toLowerCase().includes(term) || o.customer.name.toLowerCase().includes(term) || o.customer.phone.includes(term)));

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
        <div><h1>Pesanan</h1><p>{orders.length} pesanan terbaru, semua diinput admin (manual atau dari teks WhatsApp)</p></div>
        <div className="actions">
          <button className="btn btn-line" disabled={!!busy} onClick={() => bulk('pelanggan')}><i className="ph ph-file-image" />{busy === 'pelanggan' ? progress : 'Unduh Semua Invoice Pelanggan Hari Ini'}</button>
          <button className="btn btn-line" disabled={!!busy} onClick={() => bulk('pajak')}><i className="ph ph-file-pdf" />{busy === 'pajak' ? progress : 'Unduh Semua Invoice Pajak Hari Ini'}</button>
          <Link className="btn btn-primary" href="/pesanan/baru"><i className="ph ph-plus" />Pesanan baru</Link>
        </div>
      </div>

      <div className="strip">
        <button onClick={() => pick('MENUNGGU_PEMBAYARAN')}>
          <span className="k">Menunggu pembayaran</span>
          <span className="v split"><span className="cnt"><span className="num"><CountUp value={waiting.length} format={intCount} /></span><small>pesanan</small></span><span className="amt num"><span className="hl"><CountUp value={waiting.reduce((s, o) => s + o.total, 0)} format={rpCount} /></span></span></span>
        </button>
        <button onClick={() => pick('SEMUA')}>
          <span className="k">Dalam proses</span>
          <span className="v"><span className="num"><CountUp value={active.length} format={intCount} /></span><small>dibayar sampai dikirim</small></span>
        </button>
        <div>
          <span className="k">Invoice siap diunduh hari ini</span>
          <span className="v"><span className="num">{todayPaid.length}</span><small>pesanan dibayar, dibuat hari ini</small></span>
        </div>
      </div>

      <div className="toolbar">
        <div className="filters" role="tablist" aria-label="Filter status">
          <button className={`chip ${status === 'SEMUA' ? 'on' : ''}`} role="tab" aria-selected={status === 'SEMUA'} onClick={() => pick('SEMUA')}>Semua <span className="c">{orders.length}</span></button>
          {STATUS_KEYS.map(s => <button key={s} className={`chip ${status === s ? 'on' : ''}`} role="tab" aria-selected={status === s} title={STATUS[s].label} onClick={() => pick(s)}>{CHIP_LABEL[s] ?? STATUS[s].label} <span className="c">{counts[s]}</span></button>)}
        </div>
        <label className="search"><i className="ph ph-magnifying-glass" /><input placeholder="Cari kode, nama, atau No HP" value={q} onChange={e => setQ(e.target.value)} autoComplete="off" /></label>
      </div>

      <div className="table-wrap">
        <table className="orders">
          <thead><tr><th>Kode</th><th>Pelanggan</th><th>No HP</th><th className="r">Total</th><th>Status</th><th>Waktu</th><th className="r">Aksi</th></tr></thead>
          <tbody ref={tbody}>
            {list.length === 0 && <tr><td colSpan={7}><div className="empty"><i className="ph ph-tray" />{term ? 'Tidak ada pesanan yang cocok dengan pencarian.' : 'Belum ada pesanan dengan status ini.'}</div></td></tr>}
            {list.map(o => (
              <tr key={o.id} data-flip-id={o.id} className={o.status === 'MENUNGGU_PEMBAYARAN' ? 'await' : ''}>
                <td className="c-code"><Link className="code-link" href={`/pesanan/${o.id}`}>{o.code}</Link></td>
                <td className="c-name"><div className="cust">{o.customer.name}</div><div className="src"><i className={`ph ${o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil'}`} />{o.source === 'wa' ? 'Input WA' : 'Input manual'} · {o.items.reduce((s, i) => s + i.qty, 0)} keping</div></td>
                <td className="c-phone mono small">{o.customer.phone}</td>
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
      <div className="foot-note"><i className="ph ph-info" />Menampilkan maksimal 200 pesanan terbaru. &quot;Hari ini&quot; mengikuti zona waktu browser.</div>
    </>
  );
}

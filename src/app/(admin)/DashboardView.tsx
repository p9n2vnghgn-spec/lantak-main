'use client';
import Link from 'next/link';
import CountUp, { intCount, shortIn } from '@/components/CountUp';
import { Fragment, useMemo, useState } from 'react';
import { STATUS, STATUS_KEYS, DOT, type CashEntry, type DashData, type SlimOrder } from '@/lib/domain';
import { MONTHS, rp, rpShort, startOfDay, monthStart, when, ago } from '@/lib/format';
import { useNow } from '@/components/time';

function dayBuckets(n: number, now: number) {
  const s0 = startOfDay(now);
  return Array.from({ length: n }, (_, i) => {
    const start = s0 - (n - 1 - i) * 864e5, d = new Date(start);
    return { start, end: start + 864e5, day: d.getDate(), sun: d.getDay() === 0, today: i === n - 1,
      wd: d.toLocaleDateString('id-ID', { weekday: 'short' }),
      long: d.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' }) };
  });
}
function prevPeriod(now: number) {
  const d = new Date(now), s = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const e = Math.min(new Date(d.getFullYear(), d.getMonth() - 1, d.getDate(), d.getHours(), d.getMinutes()).getTime(), monthStart());
  const ed = new Date(e - 1);
  return { s, e, label: `dari 1–${ed.getDate()} ${MONTHS[ed.getMonth()]}` };
}
function Delta({ cur, prev }: { cur: number; prev: number }) {
  if (!prev) return <span className="delta">belum ada pembanding</span>;
  const p = (cur - prev) / Math.abs(prev) * 100;
  if (Math.abs(p) < 0.05) return <span className="delta">sama</span>;
  return <span className="delta">{p >= 0 ? 'naik' : 'turun'} <span className="num">{Math.abs(p).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%</span></span>;
}

type Act = { at: number; icon: string; tone?: 'IN' | 'OUT'; t: string; s: string; href: string; src?: string; amt?: number; codes: string[]; n?: number; sum?: number };

function compute({ orders, margins, cash, saldo }: DashData, now: number) {
  const recent = orders.slice(0, 100), ms = monthStart(), prev = prevPeriod(now);
  const isOmzet = (c: CashEntry) => c.type === 'IN' && c.source === 'Pembayaran Pesanan';
  const sum = (f: (c: CashEntry) => boolean) => cash.filter(f).reduce((s, c) => s + c.amount, 0);
  const mIn = (a: number, b: number) => margins.filter(m => m.paidAt >= a && m.paidAt < b).reduce((s, m) => s + m.margin, 0);
  const d14 = dayBuckets(14, now);
  return {
    recent, prev,
    omzet: sum(c => isOmzet(c) && c.at >= ms), omzetPrev: sum(c => isOmzet(c) && c.at >= prev.s && c.at < prev.e),
    margin: mIn(ms, Infinity), marginPrev: mIn(prev.s, prev.e),
    marginCount: margins.filter(m => m.paidAt >= ms).length,
    saldo, cash,
    active: recent.filter(o => !['SELESAI', 'DIBATALKAN'].includes(o.status)),
    flow: d14.map(d => ({ ...d, in: sum(c => c.type === 'IN' && c.at >= d.start && c.at < d.end), out: sum(c => c.type === 'OUT' && c.at >= d.start && c.at < d.end) })),
    overdue: orders.filter(o => o.status === 'SOURCING' && o.sourcingDeadline && o.sourcingDeadline < now),
    waiting: orders.filter(o => o.status === 'MENUNGGU_PEMBAYARAN'),
  };
}

export default function DashboardView({ data, demo }: { data: DashData; demo: boolean }) {
  const now = useNow();
  const [asTable, setAsTable] = useState(false);
  const D = useMemo(() => now === null ? null : compute(data, now), [data, now]);
  if (!D || now === null) return <div className="head"><div><h1>Dashboard</h1><p>Menyiapkan…</p></div></div>;

  const nd = new Date(now);
  const groups = [
    { icon: 'ph-hourglass-high', title: 'Sourcing lewat tenggat', list: D.overdue, more: '/pesanan?status=SOURCING',
      row: (o: SlimOrder) => <Link key={o.id} className="attn-i" href={`/pesanan/${o.id}`}><span className="a">{o.code}</span><span className="b">{o.name}</span><span className="c late">lewat {ago(o.sourcingDeadline!)}</span></Link> },
    { icon: 'ph-credit-card', title: 'Menunggu pembayaran', list: D.waiting, more: '/pesanan?status=MENUNGGU_PEMBAYARAN',
      row: (o: SlimOrder) => <Link key={o.id} className="attn-i" href={`/pesanan/${o.id}?bayar=1`}><span className="a">{o.code}</span><span className="b">{o.name}</span><span className="c num">{rpShort(o.total)}</span></Link> },
  ].filter(g => g.list.length);
  const attnTotal = groups.reduce((s, g) => s + g.list.length, 0);
  const waitingCount = D.active.filter(o => o.status === 'MENUNGGU_PEMBAYARAN').length;
  const tIn = D.flow.reduce((s, d) => s + d.in, 0), tOut = D.flow.reduce((s, d) => s + d.out, 0);
  const max = Math.max(...D.flow.map(d => Math.max(d.in, d.out)), 1);
  const counts = STATUS_KEYS.map(s => ({ s, n: D.recent.filter(o => o.status === s).length }));
  const maxN = Math.max(...counts.map(c => c.n), 1);

  // DSB-6: merged activity, consecutive outflows of one source grouped, max 10
  const all: Act[] = [
    ...D.recent.map(o => ({ at: o.createdAt, icon: o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil', t: `Pesanan ${o.code}`, s: `${o.name} · ${rp(o.total)}`, href: `/pesanan/${o.id}`, codes: [] })),
    ...D.cash.slice(0, 40).map(c => ({ at: c.at, icon: c.type === 'IN' ? 'ph-arrow-down-left' : 'ph-arrow-up-right', tone: c.type, t: `${c.type === 'IN' ? 'Kas masuk' : 'Kas keluar'} ${rp(c.amount)}`, s: `${c.source} · ${c.desc}`, href: '/kas', src: c.source, amt: c.amount, codes: [(c.desc.match(/EMS-[\w-]+/) || [''])[0]] })),
  ].sort((a, b) => b.at - a.at);
  const grouped: Act[] = [];
  for (const a of all) {
    const last = grouped[grouped.length - 1];
    if (last && a.tone === 'OUT' && last.tone === 'OUT' && last.src === a.src) {
      last.n = (last.n || 1) + 1; last.sum = (last.sum || last.amt!) + a.amt!; last.codes.push(...a.codes);
      last.t = `${last.n}× ${a.src!.toLowerCase()} keluar · ${rp(last.sum)}`;
      last.s = last.codes.filter(Boolean).slice(0, 3).join(', ') + (last.n > 3 ? ', …' : '');
      continue;
    }
    grouped.push({ ...a, codes: [...a.codes] });
  }
  const acts = grouped.slice(0, 10);
  const today0 = startOfDay(now);

  return (
    <>
      <div className="head"><div>
        <h1 className="dayline">{nd.toLocaleDateString('id-ID', { weekday: 'long' }).toUpperCase()} <em>{nd.getDate()}</em> {nd.toLocaleDateString('id-ID', { month: 'long' }).toUpperCase()}</h1>
        <p>Dashboard · kondisi usaha dan hal yang perlu ditindak hari ini{demo && <> · <span className="sample">data contoh</span></>}</p>
      </div></div>

      <div className={`bento-dash ${groups.length ? '' : 'no-attn'}`}>
        {groups.length > 0 && (
          <section className="card attn" aria-label="Perlu perhatian">
            <div className="attn-h"><h2>Perlu perhatian</h2><span className="n">{attnTotal}</span></div>
            <div className="attn-cols" style={{ gridTemplateColumns: `repeat(${groups.length},minmax(0,1fr))` }}>
              {groups.map(g => (
                <div className="attn-col" key={g.title}>
                  <div className="attn-t"><span className="ico" style={{ background: '#FBE9E7', color: '#B3180F' }}><i className={`ph ${g.icon}`} /></span>{g.title}<span className="cnt">{g.list.length}</span></div>
                  {g.list.slice(0, 3).map(g.row)}
                  <Link className="attn-more" href={g.more}>Lihat semua<i className="ph ph-arrow-right" /></Link>
                </div>
              ))}
            </div>
          </section>
        )}

        <div className="kpis">
          <div className="card kpi">
            <div className="k">Omzet bulan ini</div>
            <div className="v num"><CountUp value={D.omzet} format={shortIn(D.omzet)} /></div>
            <div className="full num">{rp(D.omzet)}</div>
            <div className="row"><Delta cur={D.omzet} prev={D.omzetPrev} /><span>{D.prev.label}</span></div>
          </div>
          <div className="card kpi">
            <div className="k">Margin bulan ini</div>
            <div className="v num"><CountUp value={D.margin} format={shortIn(D.margin)} /></div>
            <div className="full">{D.marginCount} pesanan dikirim dan selesai</div>
            <div className="row"><Delta cur={D.margin} prev={D.marginPrev} /><span>{D.prev.label}</span></div>
          </div>
          <Link className="card kpi" href="/kas">
            <div className="k">Saldo kas<i className="ph ph-arrow-up-right go" /></div>
            <div className="v num"><span className="hl"><CountUp value={D.saldo} format={shortIn(D.saldo)} /></span></div>
            <div className="full num">{rp(D.saldo)}</div>
            <div className="foot"><i className="ph ph-book-open" />Semua masuk dikurangi semua keluar, di Buku Kas</div>
          </Link>
          <Link className="card kpi" href="/pesanan">
            <div className="k">Pesanan aktif<i className="ph ph-arrow-up-right go" /></div>
            <div className="v num"><CountUp value={D.active.length} format={intCount} /></div>
            <div className="full">belum selesai atau dibatalkan</div>
            <div className="foot"><span className="note">{waitingCount ? <><b className="num hl red">{waitingCount}</b> masih menunggu bayar</> : 'tidak ada yang menunggu bayar'}</span></div>
          </Link>
        </div>

        <section className="card flow viz">
          <div className="card-h"><h2>Kas masuk dan keluar</h2><span className="sub">14 hari terakhir</span>
            <div className="end"><div className="seg" role="group" aria-label="Tampilan">
              <button className={asTable ? '' : 'on'} onClick={() => setAsTable(false)}>Kalender</button>
              <button className={asTable ? 'on' : ''} onClick={() => setAsTable(true)}>Tabel</button>
            </div></div>
          </div>
          <div className="legend">
            <span className="it"><span className="key" style={{ background: 'var(--in)' }} />Kas masuk <span className="val">{rpShort(tIn)}</span></span>
            <span className="it"><span className="key" style={{ background: 'var(--out)' }} />Kas keluar <span className="val">{rpShort(tOut)}</span></span>
            <span className="it" style={{ marginLeft: 'auto', color: 'var(--ink-3)' }}>Neto <span className="val">{tIn - tOut >= 0 ? '+' : '−'}{rpShort(Math.abs(tIn - tOut))}</span></span>
          </div>
          {asTable ? (
            <div className="tw"><table className="flow-table"><thead><tr><th>Tanggal</th><th>Kas masuk</th><th>Kas keluar</th><th>Neto</th></tr></thead><tbody>
              {D.flow.slice().reverse().map(d => <tr key={d.start}><td>{d.long}</td><td className="num">{rp(d.in)}</td><td className="num">{rp(d.out)}</td><td className={`num ${d.in - d.out >= 0 ? 'pos' : 'neg'}`}>{rp(d.in - d.out)}</td></tr>)}
            </tbody></table></div>
          ) : (
            <div className="kal" role="table" aria-label="Kas masuk dan keluar per hari, 14 hari terakhir">
              {D.flow.map(d => (
                <div key={d.start} className={`kd ${d.today ? 'today' : ''} ${d.sun ? 'sun' : ''}`} role="row" title={`${d.long}: masuk ${rp(d.in)}, keluar ${rp(d.out)}`}>
                  <div className="kd-h"><span className="kd-n">{d.day}</span><span className="kd-w">{d.today ? 'hari ini' : d.wd}</span></div>
                  <div className="kd-v num"><span>+{rpShort(d.in).replace('Rp', '')}</span><span className="o">−{rpShort(d.out).replace('Rp', '')}</span></div>
                  <div className="kd-b"><i style={{ width: `${d.in / max * 100}%` }} /><b style={{ width: `${d.out / max * 100}%` }} /></div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card acts">
          <div className="card-h" style={{ paddingBottom: 10 }}><h2>Aktivitas terbaru</h2><span className="sub">pesanan dan kas</span></div>
          {acts.map((a, i) => (
            <Fragment key={i}>
              {(i === 0 || startOfDay(a.at) !== startOfDay(acts[i - 1].at)) && <div className="act-day">{startOfDay(a.at) === today0 ? 'Hari ini' : new Date(a.at).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</div>}
              <Link className="act" href={a.href}>
                <span className="ic" style={a.tone === 'IN' ? { background: '#F1EFEA', color: '#161616' } : a.tone === 'OUT' ? { background: '#E8E5DF', color: '#3F3C37' } : undefined}><i className={`ph ${a.icon}`} /></span>
                <span style={{ minWidth: 0 }}><div className="t1">{a.t}</div><div className="t2">{a.s}</div></span>
                <span className="w">{when(a.at).replace('Hari ini, ', '')}</span>
              </Link>
            </Fragment>
          ))}
        </section>

        <section className="card dist">
          <div className="card-h"><h2>Distribusi status pesanan</h2><span className="sub">{D.recent.length} pesanan terakhir</span></div>
          <div className="dist-list">
            {counts.map(c => (
              <Link key={c.s} className="dist-row" href={`/pesanan?status=${c.s}`} aria-label={`${STATUS[c.s].label}: ${c.n} pesanan`}>
                <span className="nm"><span className="sw" style={{ background: DOT[STATUS[c.s].tone] }} />{STATUS[c.s].label}</span>
                <span className="track"><span className="fill" style={{ width: `${c.n / maxN * 100}%`, background: DOT[STATUS[c.s].tone] }} /></span>
                <span className="num">{c.n}</span><i className="ph ph-caret-right" />
              </Link>
            ))}
          </div>
        </section>
      </div>
      <div className="foot-note"><i className="ph ph-info" />Distribusi dan aktivitas dari 100 pesanan terakhir; omzet, margin, dan kas dari 70 hari terakhir; saldo dari seluruh entri kas. Omzet memakai waktu entri kas, margin memakai tanggal bayar.</div>
    </>
  );
}

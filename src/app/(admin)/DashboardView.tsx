'use client';
import Link from 'next/link';
import CountUp, { shortIn, rpSignedCount } from '@/components/CountUp';
import { Fragment, useMemo, useState } from 'react';
import { accountLabel, isTransfer, type CashEntry, type DashData, type SlimOrder } from '@/lib/domain';
import { useActiveAccounts } from '@/components/accounts';
import { MONTHS, rp, rpShort, rpSigned, tone, startOfDay, monthStart, when, ago, rpMinus } from '@/lib/format';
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
  if (!prev) return null;
  const p = (cur - prev) / Math.abs(prev) * 100;
  if (Math.abs(p) < 0.5) return <span className="delta">sama seperti bulan lalu</span>;
  return <span className={`delta ${tone(p)}`}><span aria-hidden="true">{p > 0 ? '↑' : '↓'}</span><span className="num">{Math.round(Math.abs(p))}%</span> dari bulan lalu</span>;
}

type Act = { at: number; icon: string; tone?: 'IN' | 'OUT'; t: string; s: string; href: string; src?: string; amt?: number; codes: string[]; n?: number; sum?: number };

function compute({ orders, margins, cash, saldo }: DashData, now: number) {
  // Moving money between own accounts is not money in or out of the business.
  cash = cash.filter(c => !isTransfer(c));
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
  const accs = useActiveAccounts(), accTotal = accs.reduce((t, a) => t + (data.balances[a.id] ?? a.opening), 0);
  if (!D || now === null) return <div className="head"><div><h1>Dashboard</h1><p>Menyiapkan…</p></div></div>;

  const nd = new Date(now);
  const groups = [
    { icon: 'ph-hourglass-high', title: 'Sourcing lewat tenggat', list: D.overdue, more: '/pesanan?status=SOURCING',
      row: (o: SlimOrder) => <Link key={o.id} className="attn-i" href={`/pesanan/${o.id}`}><span className="a">{o.code}</span><span className="b">{o.name}</span><span className="c late">lewat {ago(o.sourcingDeadline!)}</span></Link> },
    { icon: 'ph-credit-card', title: 'Menunggu pembayaran', list: D.waiting, more: '/pesanan?status=MENUNGGU_PEMBAYARAN',
      row: (o: SlimOrder) => <Link key={o.id} className="attn-i" href={`/pesanan/${o.id}?bayar=1`}><span className="a">{o.code}</span><span className="b">{o.name}</span><span className="c num">{rpShort(o.total)}</span></Link> },
  ].filter(g => g.list.length);
  const attnTotal = groups.reduce((s, g) => s + g.list.length, 0);
  const tIn = D.flow.reduce((s, d) => s + d.in, 0), tOut = D.flow.reduce((s, d) => s + d.out, 0);
  const maxNet = Math.max(...D.flow.map(d => Math.abs(d.in - d.out)), 1);

  // DSB-6: merged activity, consecutive outflows of one source grouped, max 10
  const all: Act[] = [
    ...D.recent.map(o => ({ at: o.createdAt, icon: o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil', t: `Pesanan ${o.code}`, s: o.name, href: `/pesanan/${o.id}`, codes: [] })),
    ...D.cash.slice(0, 40).map(c => ({ at: c.at, icon: c.type === 'IN' ? 'ph-arrow-down-left' : 'ph-arrow-up-right', tone: c.type, t: `${c.type === 'IN' ? 'Kas masuk' : 'Kas keluar'} ${rpShort(c.amount)}`, s: c.source, href: '/kas', src: c.source, amt: c.amount, codes: [(c.desc.match(/EMS-[\w-]+/) || [''])[0]] })),
  ].sort((a, b) => b.at - a.at);
  const grouped: Act[] = [];
  for (const a of all) {
    const last = grouped[grouped.length - 1];
    if (last && a.tone === 'OUT' && last.tone === 'OUT' && last.src === a.src) {
      last.n = (last.n || 1) + 1; last.sum = (last.sum || last.amt!) + a.amt!; last.codes.push(...a.codes);
      last.t = `${last.n}× ${a.src!.toLowerCase()} keluar · ${rpShort(last.sum)}`;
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
        {demo && <p><span className="sample">data contoh</span></p>}
      </div></div>

      <div className={`dash ${groups.length ? '' : 'no-attn'}`}>
        {accs.length ? (
          <Link className="card kpi hero" href="/kas" title={rp(accTotal)}>
            <div className="k">Saldo di rekening<i className="ph ph-arrow-up-right go" /></div>
            <div className={`v num hero-full ${accTotal < 0 ? 'loss' : ''}`}><CountUp value={accTotal} format={rpSignedCount} /></div>
            <ul className="hero-acc">{accs.map(a => { const v = data.balances[a.id] ?? a.opening; return <li key={a.id}><span>{accountLabel(a)}</span><b className={`num ${v < 0 ? 'loss' : ''}`}>{rpMinus(v)}</b></li>; })}</ul>
          </Link>
        ) : (
          <Link className="card kpi hero" href="/kas" title={rp(D.saldo)}>
            <div className="k">Saldo kas<i className="ph ph-arrow-up-right go" /></div>
            <div className={`v num ${D.saldo < 0 ? 'loss' : ''}`}><CountUp value={D.saldo} format={shortIn(D.saldo)} /></div>
            <div className="foot">{D.saldo < 0 ? 'Kas minus, periksa Buku Kas' : 'Uang yang ada sekarang'}</div>
          </Link>
        )}
        <div className="card kpi" title={rp(D.margin)}>
          <div className="k">Laba bulan ini</div>
          <div className={`v num ${tone(D.margin)}`}><CountUp value={D.margin} format={shortIn(D.margin)} /></div>
          <div className="row"><Delta cur={D.margin} prev={D.marginPrev} /></div>
        </div>
        <div className="card kpi" title={rp(D.omzet)}>
          <div className="k">Omzet bulan ini</div>
          <div className="v num"><CountUp value={D.omzet} format={shortIn(D.omzet)} /></div>
          <div className="row"><Delta cur={D.omzet} prev={D.omzetPrev} /></div>
        </div>

        {groups.length > 0 && (
          <section className="card attn" aria-label="Perlu perhatian">
            <div className="attn-h"><h2>Perlu perhatian</h2><span className="n">{attnTotal}</span></div>
            <div className="attn-cols" style={{ gridTemplateColumns: `repeat(${groups.length},minmax(0,1fr))` }}>
              {groups.map(g => (
                <div className="attn-col" key={g.title}>
                  <div className="attn-t">{g.title}</div>
                  {g.list.slice(0, 3).map(g.row)}
                  {g.list.length > 3 && <Link className="attn-more" href={g.more}>{g.list.length - 3} lainnya<i className="ph ph-arrow-right" /></Link>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="card flow viz">
          <div className="card-h"><h2>Kas 14 hari terakhir</h2>
            <span className={`sub net ${tone(tIn - tOut)}`} title={`Masuk ${rp(tIn)}, keluar ${rp(tOut)}`}>{rpSigned(tIn - tOut)}</span>
            <div className="end"><div className="seg" role="group" aria-label="Tampilan">
              <button className={asTable ? '' : 'on'} onClick={() => setAsTable(false)}>Grafik</button>
              <button className={asTable ? 'on' : ''} onClick={() => setAsTable(true)}>Tabel</button>
            </div></div>
          </div>
          <div className="flow-sum">
            <span>Masuk <b className="num" title={rp(tIn)}>{rpShort(tIn)}</b></span>
            <span>Keluar <b className="num" title={rp(tOut)}>{rpShort(tOut)}</b></span>
          </div>
          {asTable ? (
            <div className="tw"><table className="flow-table"><thead><tr><th>Tanggal</th><th>Kas masuk</th><th>Kas keluar</th><th>Neto</th></tr></thead><tbody>
              {D.flow.slice().reverse().map(d => <tr key={d.start}><td>{d.long}</td><td className="num">{rp(d.in)}</td><td className="num">{rp(d.out)}</td><td className={`num ${tone(d.in - d.out)}`}>{rpSigned(d.in - d.out)}</td></tr>)}
            </tbody></table></div>
          ) : (
            <div className="netbars" role="img" aria-label={`Kas bersih per hari, 14 hari terakhir. Total ${rpSigned(tIn - tOut)}.`}>
              {D.flow.map(d => {
                const n = d.in - d.out;
                return (
                  <div key={d.start} className={`nb ${d.today ? 'today' : ''}`} title={`${d.long}: ${n ? rpSigned(n) : 'tidak ada transaksi'} (masuk ${rp(d.in)}, keluar ${rp(d.out)})`}>
                    <span className="up">{n > 0 && <i className="gain" style={{ height: `${n / maxNet * 100}%` }} />}</span>
                    <span className="dn">{n < 0 && <i className="loss" style={{ height: `${-n / maxNet * 100}%` }} />}</span>
                  </div>
                );
              })}
              <div className="nb-axis"><span>{D.flow[0].day} {MONTHS[new Date(D.flow[0].start).getMonth()]}</span><span>{D.flow[7].day} {MONTHS[new Date(D.flow[7].start).getMonth()]}</span><span className="t">Hari ini</span></div>
            </div>
          )}
        </section>

        <section className="card acts">
          <div className="card-h" style={{ paddingBottom: 10 }}><h2>Aktivitas terbaru</h2></div>
          {acts.map((a, i) => (
            <Fragment key={i}>
              {(i === 0 || startOfDay(a.at) !== startOfDay(acts[i - 1].at)) && <div className="act-day">{startOfDay(a.at) === today0 ? 'Hari ini' : new Date(a.at).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })}</div>}
              <Link className="act" href={a.href}>
                <span className="ic"><i className={`ph ${a.icon}`} /></span>
                <span style={{ minWidth: 0 }}><div className="t1">{a.t}</div><div className="t2">{a.s}</div></span>
                <span className="w">{when(a.at).replace('Hari ini, ', '')}</span>
              </Link>
            </Fragment>
          ))}
        </section>
      </div>
    </>
  );
}

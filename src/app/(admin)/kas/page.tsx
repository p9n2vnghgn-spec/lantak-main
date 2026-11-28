import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { connection } from 'next/server';
import { BIZ_TZ, bizDaysAgo, bizMonthStart, cashDays, cashRows, cashSaldo, currentAdmin, loadAccountBalances, loadClosings, untaggedCount } from '@/lib/data';
import KasView from './KasView';

export const metadata: Metadata = { title: 'Buku Kas' };

async function Data() {
  await connection(); // "this month" and the newest days depend on the request time
  // Shown first: every entry, newest 7 days, in the business's time zone (the browser asks again if it is elsewhere).
  const all = { from: null, to: null, source: null, account: null, untagged: false, tz: BIZ_TZ };
  const wib = (day: string) => Date.parse(`${day}T00:00:00+07:00`);
  const monthStart = bizMonthStart();
  // Everything at once; the newest 7 calendar days of entries are usually exactly the 7 days shown.
  const guess = bizDaysAgo(6);
  const [days, recent, month, saldo, untagged, me, balances, closings] = await Promise.all([cashDays(all), cashRows(all, guess), cashDays({ ...all, from: monthStart }), cashSaldo(), untaggedCount(),
    currentAdmin(), loadAccountBalances(), loadClosings()]);
  const need = days.length ? wib(days[Math.min(7, days.length) - 1].day) : guess;
  const rows = need < guess ? [...recent, ...await cashRows({ ...all, to: guess }, need)] : recent.filter(c => c.at >= need);
  const m = month.reduce((t, d) => ({ in: t.in + d.in, out: t.out + d.out }), { in: 0, out: 0 });
  return <KasView initial={{ days, rows, month: m, saldo, untagged, tz: BIZ_TZ }} admin={me?.email ?? ''} balances={balances} closings={closings} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Buku Kas" />}><Data /></Suspense>;
}

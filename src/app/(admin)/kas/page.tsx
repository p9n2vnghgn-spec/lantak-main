import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadCash, currentAdmin, loadAccountBalances, loadClosings } from '@/lib/data';
import KasView from './KasView';

export const metadata: Metadata = { title: 'Buku Kas' };

async function Data() {
  const [cash, me, balances, closings] = await Promise.all([loadCash(5000), currentAdmin(), loadAccountBalances(), loadClosings()]);
  return <KasView cash={cash} admin={me?.email ?? ''} balances={balances} closings={closings} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Buku Kas" />}><Data /></Suspense>;
}

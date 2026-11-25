import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadCash, currentAdmin } from '@/lib/data';
import KasView from './KasView';

export const metadata: Metadata = { title: 'Buku Kas' };

async function Data() {
  const [cash, me] = await Promise.all([loadCash(5000), currentAdmin()]);
  return <KasView cash={cash} admin={me?.email ?? ''} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Buku Kas" />}><Data /></Suspense>;
}

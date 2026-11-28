import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { recentOrders } from '@/lib/data';
import LaporanView from './LaporanView';

export const metadata: Metadata = { title: 'Laporan Laba' };

async function Data() { const r = await recentOrders(); return <LaporanView orders={r.orders} since={r.since} />; }
export default function Page() {
  return <Suspense fallback={<Skeleton title="Laporan Laba" />}><Data /></Suspense>;
}

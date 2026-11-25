import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadOrders } from '@/lib/data';
import LaporanView from './LaporanView';

export const metadata: Metadata = { title: 'Laporan Margin' };

async function Data() { return <LaporanView orders={await loadOrders(500)} />; } // LAP-1: 500 newest
export default function Page() {
  return <Suspense fallback={<Skeleton title="Laporan Margin" />}><Data /></Suspense>;
}

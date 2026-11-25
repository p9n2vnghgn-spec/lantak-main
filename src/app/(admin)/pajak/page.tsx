import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadTaxRows } from '@/lib/data';
import PajakView from './PajakView';

export const metadata: Metadata = { title: 'Pembukuan Pajak' };

async function Data() { return <PajakView rows={await loadTaxRows()} />; }
export default function Page() {
  return <Suspense fallback={<Skeleton title="Pembukuan Pajak" />}><Data /></Suspense>;
}

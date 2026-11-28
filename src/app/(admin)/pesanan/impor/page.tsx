import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { isDemo, loadCustomers, loadProducts, loadSuppliers } from '@/lib/data';
import ImportView from './ImportView';

export const metadata: Metadata = { title: 'Impor perincian' };

async function Data() {
  const [customers, products, suppliers] = await Promise.all([loadCustomers(), loadProducts(), loadSuppliers()]);
  return <ImportView customers={customers} products={products} suppliers={suppliers} demo={isDemo()} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Impor perincian" />}><Data /></Suspense>;
}

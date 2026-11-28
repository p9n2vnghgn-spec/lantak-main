import type { Metadata } from 'next';
import { Suspense } from 'react';
import Skeleton from '@/components/Skeleton';
import { isDemo, loadCustomers, loadProducts } from '@/lib/data';
import NewOrderForm from './NewOrderForm';

export const metadata: Metadata = { title: 'Pesanan baru' };
async function Data() {
  const [products, customers] = await Promise.all([loadProducts(), loadCustomers()]);
  return <NewOrderForm demo={isDemo()} products={products} customers={customers} />;
}
export default function Page() { return <Suspense fallback={<Skeleton title="Pesanan baru" />}><Data /></Suspense>; }

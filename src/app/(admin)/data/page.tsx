import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { isDemo, loadCustomers, loadProducts, loadSuppliers } from '@/lib/data';
import DataView from './DataView';

export const metadata: Metadata = { title: 'Data master' };

async function Data({ searchParams }: PageProps<'/data'>) {
  const [sp, products, suppliers, customers] = await Promise.all([searchParams, loadProducts(), loadSuppliers(), loadCustomers()]);
  const tab = sp.tab === 'supplier' || sp.tab === 'pelanggan' ? sp.tab : 'barang';
  return <DataView products={products} suppliers={suppliers} customers={customers} initialTab={tab} demo={isDemo()} />;
}
export default function Page(props: PageProps<'/data'>) {
  return <Suspense fallback={<Skeleton title="Data master" />}><Data {...props} /></Suspense>;
}

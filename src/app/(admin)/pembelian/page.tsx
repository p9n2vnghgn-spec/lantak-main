import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadSuppliers, ordersWithoutPurchase, recentPurchases } from '@/lib/data';
import PembelianView from './PembelianView';

export const metadata: Metadata = { title: 'Pembelian' };

async function Data() {
  // Paid orders (not cancelled) with no supplier purchase yet: laba and tax still guess their cost.
  const [recent, suppliers, missing] = await Promise.all([recentPurchases(), loadSuppliers(), ordersWithoutPurchase()]);
  return <PembelianView purchases={recent.purchases} since={recent.since} suppliers={suppliers} missing={missing} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Pembelian" />}><Data /></Suspense>;
}

import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadOrders, loadPurchases, loadSuppliers } from '@/lib/data';
import { PAID, slim } from '@/lib/domain';
import PembelianView from './PembelianView';

export const metadata: Metadata = { title: 'Pembelian' };

async function Data() {
  const [purchases, suppliers, orders] = await Promise.all([loadPurchases(5000), loadSuppliers(), loadOrders(500)]);
  // Paid orders (not cancelled) with no supplier purchase yet: laba and tax still guess their cost.
  const missing = orders.filter(o => PAID.includes(o.status) && !o.purchases.length).map(slim);
  return <PembelianView purchases={purchases} suppliers={suppliers} missing={missing} />;
}
export default function Page() {
  return <Suspense fallback={<Skeleton title="Pembelian" />}><Data /></Suspense>;
}

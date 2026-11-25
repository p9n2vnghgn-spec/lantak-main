import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadOrders, loadShop } from '@/lib/data';
import PesananList from './PesananList';

export const metadata: Metadata = { title: 'Pesanan' };

type SP = Promise<{ status?: string; q?: string }>;

async function Orders({ searchParams }: { searchParams: SP }) {
  const { status = '', q = '' } = await searchParams;
  const [orders, shop] = await Promise.all([loadOrders(200), loadShop()]);
  return <PesananList orders={orders} shop={shop} initialStatus={status} initialQuery={q} />;
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<Skeleton title="Pesanan" />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

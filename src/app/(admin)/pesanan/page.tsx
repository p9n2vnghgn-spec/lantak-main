import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadShop, orderCounts, queryOrders } from '@/lib/data';
import { STATUS, type Status } from '@/lib/domain';
import PesananList from './PesananList';

export const metadata: Metadata = { title: 'Pesanan' };

type SP = Promise<{ status?: string; q?: string }>;

async function Orders({ searchParams }: { searchParams: SP }) {
  const { status = '', q = '' } = await searchParams;
  const st: Status | 'SEMUA' = STATUS[status as Status] ? status as Status : 'SEMUA';
  const [initial, counts, shop] = await Promise.all([queryOrders({ status: st, q, offset: 0, limit: 25 }), orderCounts(), loadShop()]);
  return <PesananList initial={initial} counts={counts} shop={shop} initialStatus={status} initialQuery={q} />;
}

export default function Page({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<Skeleton title="Pesanan" />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  );
}

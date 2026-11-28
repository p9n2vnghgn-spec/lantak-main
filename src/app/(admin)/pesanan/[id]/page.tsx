import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { loadOrder, loadShop, loadSuppliers, isDemo } from '@/lib/data';
import OrderDetail from './OrderDetail';

export async function generateMetadata({ params }: PageProps<'/pesanan/[id]'>): Promise<Metadata> {
  const o = await loadOrder((await params).id);
  return { title: o ? `${o.code} · Pesanan` : 'Pesanan' };
}

async function Detail({ params, searchParams }: PageProps<'/pesanan/[id]'>) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [o, shop, suppliers] = await Promise.all([loadOrder(id), loadShop(), loadSuppliers()]);
  if (!o) notFound();
  return <OrderDetail key={o.id + o.status} order={o} shop={shop} focusPay={sp.bayar === '1'} demo={isDemo()} suppliers={suppliers} />;
}

export default function Page(props: PageProps<'/pesanan/[id]'>) {
  return <Suspense fallback={<Skeleton title="Pesanan" />}><Detail {...props} /></Suspense>;
}

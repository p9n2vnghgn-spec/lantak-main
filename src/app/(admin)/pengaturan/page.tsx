import { Suspense } from 'react';
import type { Metadata } from 'next';
import Skeleton from '@/components/Skeleton';
import { isDemo, loadAccountBalances, loadShop } from '@/lib/data';
import SettingsForm from './SettingsForm';

export const metadata: Metadata = { title: 'Pengaturan' };

async function Data() {
  const [shop, balances] = await Promise.all([loadShop(), loadAccountBalances()]);
  return <SettingsForm shop={shop} balances={balances} demo={isDemo()} />;
}
export default function Page() { return <Suspense fallback={<Skeleton title="Pengaturan" />}><Data /></Suspense>; }

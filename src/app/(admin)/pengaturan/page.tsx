import { Suspense } from 'react';
import type { Metadata } from 'next';
import Skeleton from '@/components/Skeleton';
import { isDemo, loadAccountBalances, loadErrors, loadShop } from '@/lib/data';
import SettingsForm from './SettingsForm';

export const metadata: Metadata = { title: 'Pengaturan' };

async function Data() {
  const [shop, balances, errors] = await Promise.all([loadShop(), loadAccountBalances(), loadErrors()]);
  return <SettingsForm shop={shop} balances={balances} errors={errors} demo={isDemo()} />;
}
export default function Page() { return <Suspense fallback={<Skeleton title="Pengaturan" />}><Data /></Suspense>; }

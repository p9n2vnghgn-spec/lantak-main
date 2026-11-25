import Skeleton from '@/components/Skeleton';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { loadDashboard, isDemo } from '@/lib/data';
import DashboardView from './DashboardView';

export const metadata: Metadata = { title: 'Dashboard' };

async function Data() {
  // Slim rows only: 100 newest orders (+ open ones), two months of cash and margins, saldo from SQL.
  return <DashboardView data={await loadDashboard()} demo={isDemo()} />;
}

export default function Page() {
  return (
    <Suspense fallback={<Skeleton title="Dashboard" />}>
      <Data />
    </Suspense>
  );
}

import { Suspense } from 'react';
import type { Metadata } from 'next';
import Skeleton from '@/components/Skeleton';
import { isDemo, loadShop } from '@/lib/data';
import SettingsForm from './SettingsForm';

export const metadata: Metadata = { title: 'Pengaturan' };

async function Data() { return <SettingsForm shop={await loadShop()} demo={isDemo()} />; }
export default function Page() { return <Suspense fallback={<Skeleton title="Pengaturan" />}><Data /></Suspense>; }

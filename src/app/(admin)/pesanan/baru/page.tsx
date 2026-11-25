import type { Metadata } from 'next';
import { isDemo } from '@/lib/data';
import NewOrderForm from './NewOrderForm';

export const metadata: Metadata = { title: 'Pesanan baru' };
export default function Page() { return <NewOrderForm demo={isDemo()} />; }

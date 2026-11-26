import { Suspense } from 'react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { signIn } from '../actions';
import { isDemo } from '@/lib/data';
import ClearOfflineCache from '@/components/ClearOfflineCache';

export const metadata: Metadata = { title: 'Masuk' };

type SP = Promise<{ redirect?: string; error?: string }>;

export default function Masuk({ searchParams }: { searchParams: SP }) {
  if (isDemo()) redirect('/');
  return <Suspense fallback={<main className="login" />}><Form searchParams={searchParams} /></Suspense>;
}

async function Form({ searchParams }: { searchParams: SP }) {
  const { redirect: to = '/', error } = await searchParams;
  return (
    <main className="login">
      <ClearOfflineCache />
      <form action={signIn}>
        <h1>Lantak</h1>
        <p className="muted small">Masuk dengan akun admin.</p>
        <input type="hidden" name="redirect" value={to} />
        <label className="field"><span>Email</span><input name="email" type="email" autoComplete="username" required /></label>
        <label className="field"><span>Kata sandi</span><input name="password" type="password" autoComplete="current-password" required /></label>
        {error && <p className="err">Email atau kata sandi salah. Coba lagi.</p>}
        <button className="btn btn-primary" type="submit" style={{ justifyContent: 'center' }}>Masuk</button>
      </form>
    </main>
  );
}

import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import Shell from '@/components/Shell';
import { countWaiting, currentAdmin, isDemo, loadAccounts } from '@/lib/data';

// Every admin page is per-user and dynamic (session + live data), so pages may block on data.
export const instant = false;

// Server-side role check (PRD NFR-1): signed out -> /masuk; signed in but not admin -> refused.
export default function AdminLayout({ children }: LayoutProps<'/'>) {
  return <Suspense fallback={null}><Gate>{children}</Gate></Suspense>;
}

async function Gate({ children }: { children: React.ReactNode }) {
  const me = await currentAdmin();
  if (!me) redirect('/masuk');
  if (!me.isAdmin) {
    return (
      <main className="login">
        <div className="card" style={{ padding: 28, maxWidth: 440 }}>
          <h1 style={{ margin: 0, fontFamily: 'var(--display)', fontStretch: '85%', fontWeight: 700, fontSize: 'var(--fs-fig)', textTransform: 'uppercase' }}>Akses ditolak</h1>
          <p className="muted" style={{ marginTop: 10 }}>Akun {me.email} belum punya peran admin. Pemilik bisa memberikannya lewat SQL Editor Supabase:</p>
          <pre className="mono small" style={{ whiteSpace: 'pre-wrap', background: 'var(--surface-2)', padding: 12, borderRadius: 8 }}>{`update public.profiles set role = 'admin' where email = '${me.email}';`}</pre>
        </div>
      </main>
    );
  }
  const [waiting, accounts] = await Promise.all([countWaiting(), loadAccounts()]);
  return <Shell email={me.email} waiting={waiting} demo={isDemo()} accounts={accounts}>{children}</Shell>;
}

// Write an error to Lantak's own database (table app_errors), as the signed-in admin. Never throws:
// logging must not turn one failure into two. Errors of visitors who are not admins are not kept (RLS).
import 'server-only';
import { createServerClient, parseCookieHeader } from '@supabase/ssr';
import { supabaseConfigured } from '@/lib/supabase/server';

export type AppError = { kind: 'server' | 'action' | 'client'; place?: string; message: string; stack?: string; digest?: string; path?: string };

const cut = (s: string | undefined, n: number) => (s ? s.slice(0, n) : null);
const row = (e: AppError) => ({ kind: e.kind, place: cut(e.place, 200), message: cut(e.message, 2000) || '(tanpa pesan)', stack: cut(e.stack, 8000), digest: cut(e.digest, 100), path: cut(e.path, 500) });

/** From a server action or server component: uses this request's session cookies. */
export async function logError(e: AppError) {
  if (!supabaseConfigured()) return;
  try {
    const { supabaseServer } = await import('@/lib/supabase/server');
    const sb = await supabaseServer();
    await sb.from('app_errors').insert(row(e));
  } catch { /* nothing more to do */ }
}

/** From instrumentation (outside the request scope): the session comes from the request's cookie header. */
export async function logErrorWithCookies(cookieHeader: string, e: AppError) {
  if (!supabaseConfigured() || !cookieHeader) return;
  try {
    const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      cookies: { getAll: () => parseCookieHeader(cookieHeader).map(c => ({ name: c.name, value: c.value ?? '' })), setAll: () => {} },
    });
    await sb.from('app_errors').insert(row(e));
  } catch { /* nothing more to do */ }
}

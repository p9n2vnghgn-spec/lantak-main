import type { Instrumentation } from 'next';

/** Every error Next.js catches while rendering a page or running a route or action on the server. */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  const cookie = request.headers.cookie;
  const { logErrorWithCookies } = await import('@/lib/errors');
  await logErrorWithCookies(Array.isArray(cookie) ? cookie.join('; ') : cookie ?? '', {
    kind: 'server', place: `${context.routeType} ${context.routePath}`, message: e?.message ?? String(err), stack: e?.stack, digest: e?.digest, path: request.path,
  });
};

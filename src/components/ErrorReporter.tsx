'use client';
import { useEffect } from 'react';
import { reportClientError } from '@/app/actions';

let sent = 0;
/** Send a browser error to Catatan error (at most 5 per page load, so a loop cannot flood it). */
export function report(e: { message: string; stack?: string; digest?: string }) {
  if (sent >= 5 || !e.message) return;
  // Noise from the browser itself or from extensions, not from Lantak.
  if (/ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|safari-extension:/i.test(`${e.message} ${e.stack ?? ''}`)) return;
  sent++;
  reportClientError({ ...e, path: location.pathname + location.search }).catch(() => {});
}

/** Listens for errors nothing else caught: a crash in an event handler, a failed promise. */
export default function ErrorReporter() {
  useEffect(() => {
    const onError = (ev: ErrorEvent) => report({ message: ev.message, stack: ev.error instanceof Error ? ev.error.stack : `${ev.filename}:${ev.lineno}:${ev.colno}` });
    const onReject = (ev: PromiseRejectionEvent) => {
      const r = ev.reason;
      report(r instanceof Error ? { message: r.message, stack: r.stack } : { message: String(r) });
    };
    addEventListener('error', onError);
    addEventListener('unhandledrejection', onReject);
    return () => { removeEventListener('error', onError); removeEventListener('unhandledrejection', onReject); };
  }, []);
  return null;
}

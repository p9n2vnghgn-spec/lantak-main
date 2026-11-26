'use client';
import { useEffect } from 'react';

/** Registers /sw.js after the page has loaded, production only (a dev service worker would serve stale bundles). */
export default function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    const go = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
  }, []);
  return null;
}

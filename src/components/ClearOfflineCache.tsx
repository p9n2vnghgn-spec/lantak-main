'use client';
import { useEffect } from 'react';

/** On the login page nobody is signed in, so drop any admin pages the service worker kept for offline use.
 *  Covers sessions that simply expired, not only an explicit "Keluar". */
export default function ClearOfflineCache() {
  useEffect(() => { if ('caches' in window) caches.keys().then(k => k.forEach(n => caches.delete(n))).catch(() => {}); }, []);
  return null;
}

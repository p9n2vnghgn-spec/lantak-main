'use client';
import { useSyncExternalStore } from 'react';
import { when } from '@/lib/format';

// One shared clock, refreshed each minute. The server snapshot is null, so nothing date-dependent
// is rendered on the server: dates are bucketed in the viewer's time zone (PRD NFR-14).
let current: number | null = null;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
function subscribe(cb: () => void) {
  listeners.add(cb);
  timer ??= setInterval(() => { current = Date.now(); listeners.forEach(l => l()); }, 60_000);
  return () => { listeners.delete(cb); if (!listeners.size && timer) { clearInterval(timer); timer = null; } };
}
const snapshot = () => (current ??= Date.now());

export function useNow(): number | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

/** Relative time ("Hari ini, 14.05"), rendered only in the browser. */
export function When({ t }: { t: number }) {
  const now = useNow();
  return <>{now === null ? '' : when(t)}</>;
}

/** A localStorage-backed flag that stays in sync across components. */
const flagEvent = 'lantak:flag';
export function useStoredFlag(key: string, on: string): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore(
    cb => { addEventListener(flagEvent, cb); addEventListener('storage', cb); return () => { removeEventListener(flagEvent, cb); removeEventListener('storage', cb); }; },
    () => localStorage.getItem(key) === on, () => false);
  return [v, (next: boolean) => { localStorage.setItem(key, next ? on : 'open'); dispatchEvent(new Event(flagEvent)); }];
}

/** document.title, live (pages set it through metadata). */
export function useDocTitle(): string {
  return useSyncExternalStore(cb => { const mo = new MutationObserver(cb); mo.observe(document.head, { subtree: true, childList: true, characterData: true }); return () => mo.disconnect(); },
    () => document.title, () => '');
}

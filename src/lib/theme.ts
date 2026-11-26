'use client';
import { useSyncExternalStore } from 'react';

// Theme choice lives in localStorage; <html data-theme> holds the resolved value. The inline script in
// app/layout.tsx applies it before first paint, so a dark-mode reload never flashes white.
export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'lantak.theme', EVT = 'lantak:theme';

const media = () => matchMedia('(prefers-color-scheme: dark)');
const read = (): ThemeChoice => (localStorage.getItem(KEY) as ThemeChoice) || 'system';
const resolve = (c: ThemeChoice) => (c === 'system' ? (media().matches ? 'dark' : 'light') : c);

function set(c: ThemeChoice) {
  if (c === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c);
  document.documentElement.dataset.theme = resolve(c);
  dispatchEvent(new Event(EVT));
}

/** Switch theme. With a click origin, the new theme spreads out as a circle from that point
 *  (View Transitions API); browsers without it, or reduced motion, switch with a short crossfade or instantly. */
export function applyTheme(c: ThemeChoice, from?: { x: number; y: number }) {
  const root = document.documentElement;
  const changes = resolve(c) !== root.dataset.theme;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!changes || !document.startViewTransition) { set(c); return; }
  // A blurred overlay is open (menu drawer, guide, tour, dialog). View-transition snapshots are flat images and
  // drop backdrop-filter, so the blur would vanish for the length of the reveal. Cross-fade the colours in place instead.
  if (document.querySelector('.app.open, .guide-scrim, .tour-scrim, .tour, dialog[open]')) {
    if (reduce) { set(c); return; }
    root.classList.add('theme-xfade'); set(c);
    setTimeout(() => root.classList.remove('theme-xfade'), 420);
    return;
  }
  if (reduce) { root.classList.add('theme-fade'); const t = document.startViewTransition(() => set(c)); t.finished.finally(() => root.classList.remove('theme-fade')); return; }
  const x = from?.x ?? innerWidth / 2, y = from?.y ?? innerHeight / 2;
  const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  root.classList.add('theme-vt');
  const t = document.startViewTransition(() => set(c));
  t.ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 560, easing: 'cubic-bezier(.65,0,.35,1)', pseudoElement: '::view-transition-new(root)' },
  ));
  t.finished.finally(() => root.classList.remove('theme-vt'));
}

/** Centre of the element that was clicked, for applyTheme's reveal. */
export const originOf = (e: { currentTarget: Element }) => { const b = e.currentTarget.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; };

function subscribe(cb: () => void) {
  const m = media();
  const onSystem = () => { if (read() === 'system') { document.documentElement.dataset.theme = resolve('system'); cb(); } };
  m.addEventListener('change', onSystem); addEventListener(EVT, cb); addEventListener('storage', cb);
  return () => { m.removeEventListener('change', onSystem); removeEventListener(EVT, cb); removeEventListener('storage', cb); };
}

/** [stored choice, resolved theme]. Server snapshot is light/system so markup matches before hydration. */
export function useTheme(): [ThemeChoice, 'light' | 'dark'] {
  const choice = useSyncExternalStore(subscribe, read, () => 'system' as ThemeChoice);
  const resolved = useSyncExternalStore(subscribe, () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'), () => 'light' as const);
  return [choice, resolved];
}

export const THEME_SCRIPT = `try{var c=localStorage.getItem('${KEY}')||'system';document.documentElement.dataset.theme=c==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):c}catch(e){}`;

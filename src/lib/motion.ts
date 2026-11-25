'use client';
// GSAP, loaded lazily: never in the first bundle. The shell preloads it when the browser is idle,
// so by the time an admin interacts it is usually ready. Everything here respects reduced motion.
import type { gsap as GsapType } from 'gsap';
import type { Flip as FlipType } from 'gsap/Flip';

type Motion = { gsap: typeof GsapType; Flip: typeof FlipType };
let loaded: Motion | null = null;
let loading: Promise<Motion> | null = null;

export const reducedMotion = () => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function loadMotion(): Promise<Motion> {
  if (loaded) return Promise.resolve(loaded);
  return loading ??= Promise.all([import('gsap'), import('gsap/Flip')]).then(([g, f]) => {
    g.gsap.registerPlugin(f.Flip);
    // A busy main thread (React committing a page) must not make an animation skip its start:
    // any gap over 100ms between frames counts as a single 16ms frame.
    g.gsap.ticker.lagSmoothing(100, 16);
    loaded = { gsap: g.gsap, Flip: f.Flip };
    return loaded;
  });
}

/** Already loaded (synchronous), for work that must happen in the same frame, like capturing Flip state. */
export const motionNow = () => loaded;

/** Warm the chunk when the browser is idle. */
export function preloadMotion() {
  if (loaded || reducedMotion()) return;
  const go = () => { loadMotion().catch(() => {}); };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 2500 }); else setTimeout(go, 1200);
}

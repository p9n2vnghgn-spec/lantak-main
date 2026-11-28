'use client';
import { useLayoutEffect, useRef } from 'react';
import { loadMotion, motionNow, reducedMotion } from '@/lib/motion';

/** A figure that animates with GSAP writing straight to the text node (no React renders).
 *  - First mount: counts up from zero once (`intro`), only if GSAP is ready within 150ms.
 *  - Every later change (a new range, year or filter): rolls from the number on screen to the new one,
 *    even from partway through a running roll, so the eye sees what changed.
 *  The real value is always what React renders, so without JavaScript or with reduced motion the admin
 *  simply sees the number. */
export default function CountUp({ value, format, className, intro = true }: { value: number; format: (n: number) => string; className?: string; intro?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Only a new value restarts the roll; a re-render with a fresh formatter function must not.
  const fmt = useRef(format);
  useLayoutEffect(() => { fmt.current = format; });
  const shown = useRef<number | null>(null); // the number on screen right now; null before the first run
  useLayoutEffect(() => {
    const f = (n: number) => fmt.current(n);
    const el = ref.current;
    if (!el) return;
    const first = shown.current === null;
    const from = first ? (intro ? 0 : value) : shown.current!;
    shown.current = value;
    // GSAP replaces the text node, so React can no longer update it: always write the final value ourselves.
    el.textContent = f(value);
    if (reducedMotion() || from === value) return;
    let tween: { kill: () => void } | undefined, dead = false;
    const run = (gsap: NonNullable<ReturnType<typeof motionNow>>['gsap']) => {
      const o = { v: from };
      el.textContent = f(from);
      tween = gsap.to(o, { v: value, duration: first ? 1.1 : .6, ease: 'power3.out',
        onUpdate: () => { shown.current = o.v; el.textContent = f(o.v); },
        onComplete: () => { shown.current = value; el.textContent = f(value); } });
    };
    const m = motionNow();
    if (m) run(m.gsap); // same frame as the change, so the new number never flashes first
    else if (first) {
      const t0 = performance.now();
      loadMotion().then(({ gsap }) => { if (!dead && performance.now() - t0 <= 150) run(gsap); }).catch(() => {});
    }
    // A first run cancelled before its intro started (React's dev double-mount) still counts as first.
    return () => { dead = true; tween?.kill(); if (first && !tween) shown.current = null; };
  }, [value, intro]);
  return <span ref={ref} className={className}>{format(value)}</span>;
}

/** Format partway numbers in the unit of the final one, so "Rp3,38 M" never passes through "rb" and "jt". */
export function shortIn(final: number) {
  const a = Math.abs(final);
  const [div, unit, dec] = a >= 1e9 ? [1e9, ' M', 2] : a >= 1e6 ? [1e6, ' jt', a >= 1e8 ? 0 : 1] : a >= 1e3 ? [1e3, ' rb', 0] : [1, '', 0];
  return (n: number) => `${n < 0 ? '-' : ''}Rp${(Math.abs(n) / div).toLocaleString('id-ID', { minimumFractionDigits: n === final ? 0 : dec as number, maximumFractionDigits: dec as number })}${unit}`;
}
export const rpCount = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID');
/** Like rpCount, with a real minus sign for losses (matches rpMinus). */
export const rpSignedCount = (n: number) => (Math.round(n) < 0 ? '−' : '') + 'Rp' + Math.abs(Math.round(n)).toLocaleString('id-ID');
export const intCount = (n: number) => String(Math.round(n));
/** Whole number with Indonesian thousands separators (1.742). */
export const idCount = (n: number) => Math.round(n).toLocaleString('id-ID');

'use client';
import { useEffect, useRef } from 'react';
import { loadMotion, reducedMotion } from '@/lib/motion';

/** A figure that counts up from zero once, with GSAP writing straight to the text node (no React renders).
 *  The final value is rendered first, so without JavaScript, with reduced motion, or if GSAP is not ready
 *  within 150ms, the admin simply sees the real number. */
export default function CountUp({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Only a new value restarts the count; a re-render with a fresh formatter function must not.
  const fmt = useRef(format);
  useEffect(() => { fmt.current = format; });
  useEffect(() => {
    const format = (n: number) => fmt.current(n);
    const el = ref.current;
    if (!el || reducedMotion() || !value) return;
    let tween: { kill: () => void } | undefined, dead = false;
    const t0 = performance.now();
    loadMotion().then(({ gsap }) => {
      if (dead || performance.now() - t0 > 150) return;
      const o = { v: 0 };
      el.textContent = format(0);
      tween = gsap.to(o, { v: value, duration: 1.1, ease: 'power3.out', onUpdate: () => { el.textContent = format(o.v); }, onComplete: () => { el.textContent = format(value); } });
    }).catch(() => {});
    return () => { dead = true; tween?.kill(); el.textContent = format(value); };
  }, [value]);
  return <span ref={ref} className={className}>{format(value)}</span>;
}

/** Format partway numbers in the unit of the final one, so "Rp3,38 M" never passes through "rb" and "jt". */
export function shortIn(final: number) {
  const a = Math.abs(final);
  const [div, unit, dec] = a >= 1e9 ? [1e9, ' M', 2] : a >= 1e6 ? [1e6, ' jt', a >= 1e8 ? 0 : 1] : a >= 1e3 ? [1e3, ' rb', 0] : [1, '', 0];
  return (n: number) => `${n < 0 ? '-' : ''}Rp${(Math.abs(n) / div).toLocaleString('id-ID', { minimumFractionDigits: n === final ? 0 : dec as number, maximumFractionDigits: dec as number })}${unit}`;
}
export const rpCount = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID');
export const intCount = (n: number) => String(Math.round(n));

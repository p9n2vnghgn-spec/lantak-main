'use client';
import { GUIDE_EVENT } from '@/lib/onboard';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { TourStep } from './tours';

// Loaded only when a welcome or a tour is needed (next/dynamic in Shell), so returning admins never
// download it. A spotlight box follows the target; the bubble sits below it, above it, or beside it.
export type TourEnd = 'done' | 'skip' | 'guide' | 'none'; // none: nothing on screen to show, so nothing is marked seen

function find(sel: string[]) {
  for (const s of sel) {
    const el = document.querySelector<HTMLElement>(s);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden') return el;
  }
  return null;
}

const BUBBLE = 240, GAP = 18;
// Safe band between the sticky top bar and the mobile tab bar.
function band() {
  const tabbar = document.querySelector('.tabbar');
  return { top: 76, bottom: innerHeight - (tabbar && tabbar.getBoundingClientRect().height ? 96 : 16) };
}
// Scrolls the target into the safe band, leaving room for the bubble below it when the target is short enough.
function reveal(el: HTMLElement) {
  const r = el.getBoundingClientRect(), { top, bottom } = band(), room = bottom - top;
  const inView = r.top >= top && r.bottom <= bottom;
  const fits = r.bottom + GAP + BUBBLE <= bottom || r.top - GAP - BUBBLE >= top;
  if (inView && fits) return;
  const dy = r.height + GAP + BUBBLE <= room ? r.top - top
    : r.height < room ? r.top - top - (room - r.height) / 2 : r.top - top;
  if (Math.abs(dy) < 2) return;
  // Long jumps (a far "load more" button) go straight there; a long smooth scroll would leave the spotlight chasing it.
  const smooth = Math.abs(dy) < innerHeight * 1.5 && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollBy({ top: dy, behavior: smooth ? 'smooth' : 'instant' });
}

export default function Tour({ welcome, steps, label, onDone }: { welcome: boolean; steps: TourStep[]; label?: string; onDone: (how: TourEnd) => void }) {
  const [step, setStep] = useState(welcome ? -1 : 0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const [bh, setBh] = useState(220); // measured bubble height, so placement never pushes it off screen
  const bubble = useRef<HTMLDivElement>(null);
  // Resolved once the page has rendered (no loading skeleton): only steps whose target is on screen,
  // e.g. no "Konfirmasi pembayaran" on an order that is already paid. Null while waiting.
  const [list, setList] = useState<TourStep[] | null>(null);
  useEffect(() => {
    if (step < 0 || list) return;
    // Waits as long as the loading skeleton is up, then a few more ticks for late cards.
    let n = 0;
    const id = setInterval(() => {
      if (document.querySelector('.skel')) return;
      const l = steps.filter(x => find(x.sel));
      if (l.length || ++n > 20) { clearInterval(id); setList(l); }
    }, 150);
    return () => clearInterval(id);
  }, [step, list, steps]);

  const place = useCallback(() => {
    if (step < 0) return;
    const el = list?.[step] && find(list[step].sel);
    if (!el) { setBox(null); return; }
    setBox(el.getBoundingClientRect());
    if (bubble.current) setBh(bubble.current.offsetHeight);
  }, [step, list]);

  useLayoutEffect(() => {
    if (step < 0 || !list || step >= list.length) return;
    const el = find(list[step].sel);
    if (el) reveal(el);
    const id = requestAnimationFrame(() => { place(); bubble.current?.focus({ preventScroll: true }); });
    return () => cancelAnimationFrame(id);
  }, [step, list, place]);
  useEffect(() => {
    addEventListener('resize', place); addEventListener('scroll', place, { passive: true });
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place); };
  }, [place]);
  useEffect(() => { if (list && step >= list.length) onDone(list.length ? 'done' : 'none'); }, [step, list, onDone]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone('done'); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [onDone]);

  if (step >= 0 && (!list || step >= list.length)) return null;

  if (step < 0) return (
    <div className="tour-scrim" role="dialog" aria-modal="true" aria-labelledby="welcome-h">
      <div className="welcome" ref={bubble} tabIndex={-1}>
        <div className="welcome-mark" aria-hidden="true">L</div>
        <h2 id="welcome-h">Selamat datang di Lantak</h2>
        <p>Semua pesanan, kas, margin, dan pajak jasa titip ada di sini. Mau lihat tur singkat dulu? Sekitar satu menit.</p>
        <div className="welcome-act">
          <button className="btn btn-primary" onClick={() => setStep(0)} autoFocus><i className="ph ph-play" />Mulai tur</button>
          <button className="btn btn-line" onClick={() => { onDone('guide'); dispatchEvent(new Event(GUIDE_EVENT)); }}><i className="ph ph-book-open" />Baca panduan</button>
        </div>
        <button className="welcome-skip" onClick={() => onDone('skip')}>Lewati semua tur, saya sudah paham</button>
      </div>
    </div>
  );

  const s = list![step], pad = 8, gap = pad + 10, edge = 12;
  // Below the target if it fits, else above, else beside it (tall targets like the sidebar), else centred.
  // Every option is clamped so the bubble and its buttons always stay on screen.
  const clampTop = (t: number) => Math.min(Math.max(edge, t), innerHeight - bh - edge);
  const below = !!box && box.bottom + gap + bh + edge <= innerHeight;
  const above = !!box && !below && box.top - gap - bh >= edge;
  const beside = !!box && !below && !above && box.right + 350 < innerWidth;
  const left = box ? (beside ? box.right + pad + 14 : Math.min(Math.max(edge, box.left), innerWidth - 332)) : 12;
  const pos: React.CSSProperties = !box ? { left: '50%', top: '40%' }
    : below ? { left, top: box.bottom + gap }
    : above ? { left, top: box.top - gap - bh }
    : beside ? { left, top: clampTop(box.top) }
    : { left, top: clampTop(band().bottom - bh) }; // target taller than the screen: keep its top in view
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-h">
      <div className="tour-spot" style={box ? { left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 } : undefined} />
      <div className="tour-bubble" ref={bubble} tabIndex={-1}
        style={pos}>
        <div className="tour-n">{label && <>{label} · </>}{step + 1} / {list!.length}</div>
        <h3 id="tour-h">{s.title}</h3>
        <p>{s.body}</p>
        <div className="tour-act">
          <button className="btn btn-ghost btn-sm" onClick={() => onDone('done')}>Tutup</button>
          {step > 0 && <button className="btn btn-line btn-sm" onClick={() => setStep(step - 1)}>Kembali</button>}
          <button className="btn btn-primary btn-sm" onClick={() => setStep(step + 1)}>{step === list!.length - 1 ? 'Selesai' : 'Lanjut'}</button>
        </div>
      </div>
    </div>
  );
}

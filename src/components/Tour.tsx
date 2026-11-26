'use client';
import { GUIDE_EVENT } from '@/lib/onboard';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

// Loaded only when the welcome or a replay is needed (next/dynamic in Shell), so returning admins never
// download it. A spotlight box follows the target; the bubble sits below it, or above when there is no room.
type Step = { sel: string[]; title: string; body: string };
const STEPS: Step[] = [
  { sel: ['.side .nav', '.tabbar'], title: 'Menu utama', body: 'Dashboard, Pesanan, Buku Kas, Laporan Margin, dan Pajak. Angka merah di Pesanan = pesanan yang menunggu bayar.' },
  { sel: ['.gsearch'], title: 'Cari apa saja', body: 'Kode pesanan, nama, atau No HP. Dari halaman mana pun, tekan / untuk langsung mengetik.' },
  { sel: ['.attn', '.dash .hero'], title: 'Mulai hari dari sini', body: 'Perlu perhatian berisi pesanan yang menunggu bayar dan sourcing yang lewat tenggat. Kosong berarti aman.' },
  { sel: ['.side .nav a[href="/pesanan"]', '.tabbar a[href="/pesanan"]'], title: 'Pesanan', body: 'Buat pesanan dengan menempel teks WhatsApp. Langkah berikutnya (bayar, sourcing, kirim) muncul sendiri di halaman pesanan.' },
  { sel: ['.help-btn'], title: 'Lupa sesuatu?', body: 'Semua aturan, istilah, arti warna, dan tips ada di Panduan (atau tekan ?). Tur ini juga bisa diulang dari sana.' },
];

function find(sel: string[]) {
  for (const s of sel) {
    const el = document.querySelector<HTMLElement>(s);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < innerWidth && getComputedStyle(el).visibility !== 'hidden') return el;
  }
  return null;
}

export default function Tour({ welcome, onDone }: { welcome: boolean; onDone: () => void }) {
  const [step, setStep] = useState(welcome ? -1 : 0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  // Only steps whose target exists on this page (e.g. no "Perlu perhatian" when nothing needs attention).
  const visible = () => STEPS.filter(x => find(x.sel));
  const [list, setList] = useState<Step[]>(() => (welcome ? [] : visible()));
  const start = () => { setList(visible()); setStep(0); };

  const place = useCallback(() => {
    if (step < 0) return;
    const el = list[step] && find(list[step].sel);
    if (!el) { setBox(null); return; }
    el.scrollIntoView({ block: 'nearest' });
    setBox(el.getBoundingClientRect());
  }, [step, list]);

  useLayoutEffect(() => {
    if (step < 0 || step >= list.length) return;
    const id = requestAnimationFrame(() => { place(); bubble.current?.focus(); });
    return () => cancelAnimationFrame(id);
  }, [step, list, place]);
  useEffect(() => {
    addEventListener('resize', place); addEventListener('scroll', place, { passive: true });
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place); };
  }, [place]);
  useEffect(() => { if (step >= 0 && step >= list.length) onDone(); }, [step, list, onDone]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onDone(); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [onDone]);

  if (step >= 0 && step >= list.length) return null;

  if (step < 0) return (
    <div className="tour-scrim" role="dialog" aria-modal="true" aria-labelledby="welcome-h">
      <div className="welcome" ref={bubble} tabIndex={-1}>
        <div className="welcome-mark" aria-hidden="true">L</div>
        <h2 id="welcome-h">Selamat datang di Lantak</h2>
        <p>Semua pesanan, kas, margin, dan pajak jasa titip ada di sini. Mau lihat tur singkat dulu? Kurang dari satu menit.</p>
        <div className="welcome-act">
          <button className="btn btn-primary" onClick={start} autoFocus><i className="ph ph-play" />Mulai tur</button>
          <button className="btn btn-line" onClick={() => { onDone(); dispatchEvent(new Event(GUIDE_EVENT)); }}><i className="ph ph-book-open" />Baca panduan</button>
        </div>
        <button className="welcome-skip" onClick={onDone}>Lewati, saya sudah paham</button>
      </div>
    </div>
  );

  const s = list[step], pad = 8;
  // Below the target if it fits, else beside it (tall targets like the sidebar), else above.
  const below = box ? box.bottom + 250 < innerHeight : true;
  const beside = !!box && !below && box.right + 350 < innerWidth;
  const left = box ? (beside ? box.right + pad + 14 : Math.min(Math.max(12, box.left), innerWidth - 332)) : 12;
  return (
    <div className="tour" role="dialog" aria-modal="true" aria-labelledby="tour-h">
      <div className="tour-spot" style={box ? { left: box.left - pad, top: box.top - pad, width: box.width + pad * 2, height: box.height + pad * 2 } : undefined} />
      <div className="tour-bubble" ref={bubble} tabIndex={-1}
        style={box ? (below ? { left, top: box.bottom + pad + 10 } : beside ? { left, top: Math.max(12, box.top) } : { left, bottom: innerHeight - box.top + pad + 10 }) : { left: '50%', top: '40%' }}>
        <div className="tour-n">{step + 1} / {list.length}</div>
        <h3 id="tour-h">{s.title}</h3>
        <p>{s.body}</p>
        <div className="tour-act">
          <button className="btn btn-ghost btn-sm" onClick={onDone}>Tutup</button>
          {step > 0 && <button className="btn btn-line btn-sm" onClick={() => setStep(step - 1)}>Kembali</button>}
          <button className="btn btn-primary btn-sm" onClick={() => setStep(step + 1)}>{step === list.length - 1 ? 'Selesai' : 'Lanjut'}</button>
        </div>
      </div>
    </div>
  );
}

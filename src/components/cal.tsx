'use client';
import { useEffect, useRef, useState } from 'react';
import { startOfDay } from '@/lib/format';

/** Pocket-calendar day heading: big date numeral (red on Sunday/today), weekday and month beside it. */
export function CalHead({ t, now }: { t: number; now: number }) {
  const d = new Date(t), sun = d.getDay() === 0, today = startOfDay(t) === startOfDay(now);
  return (
    <span className="dh"><span className={`dh-n ${sun ? 'sun' : ''} ${today ? 'today' : ''}`}>{d.getDate()}</span>
      <span className="dh-t"><b>{d.toLocaleDateString('id-ID', { weekday: 'long' })}</b>{d.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })}</span></span>
  );
}

/** Semicolon CSV, UTF-8 with BOM so Excel (id-ID) opens it correctly. */
export function downloadCsv(name: string, header: string[], rows: (string | number)[][]) {
  // Text cells that start like a formula (= + - @, tab, CR) get a leading apostrophe so Excel shows them as text,
  // not as a formula: customer names and descriptions come from pasted WhatsApp text. Numbers stay numbers.
  const q = (v: string | number) => {
    let s = String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(['﻿' + [header, ...rows].map(r => r.map(q).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/** Width of an element, tracked with ResizeObserver (charts redraw to fit). */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null); const [w, setW] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  return [ref, w] as const;
}

export type TipRow = { c: string; v: string; l: string };
export type TipState = { title: string; rows: TipRow[]; foot?: { v: string; l: string }; x: number; y: number } | null;
/** The single chart tooltip; positioned beside the pointer and kept on screen. */
export function Tip({ tip }: { tip: TipState }) {
  const ref = useRef<HTMLDivElement>(null); const [pos, setPos] = useState({ x: 0, y: 0 });
  useEffect(() => {
    if (!tip || !ref.current) return;
    const w = ref.current.offsetWidth || 190, h = ref.current.offsetHeight || 90;
    let left = tip.x + 14, top = tip.y - h - 12;
    if (left + w > innerWidth - 8) left = tip.x - w - 14;
    if (top < 8) top = tip.y + 16;
    setPos({ x: left, y: top });
  }, [tip]);
  return (
    <div id="tip" ref={ref} role="tooltip" style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, opacity: tip ? 1 : 0 }}>
      {tip && <>
        <div className="tt">{tip.title}</div>
        {tip.rows.map((r, i) => <div className="tr" key={i}><span className="lk" style={{ background: r.c }} /><span className="tv">{r.v}</span><span className="tl">{r.l}</span></div>)}
        {tip.foot && <><div className="sep" /><div className="tr"><span /><span className="tv">{tip.foot.v}</span><span className="tl">{tip.foot.l}</span></div></>}
      </>}
    </div>
  );
}

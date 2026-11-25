'use client';
// Render an invoice off-screen and turn it into a PNG or a one-page A4 PDF (JPEG 92%, PRD section 5).
// Libraries load only when the admin actually downloads something.
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { Order, Shop } from '@/lib/domain';
import { CustomerInvoice, TaxInvoice } from './Invoices';

export type Kind = 'pelanggan' | 'pajak';
export const fileName = (kind: Kind, o: Order, ext: 'png' | 'pdf', brand: string) =>
  kind === 'pelanggan' ? `Invoice-${brand}-${o.code}.${ext}` : `Invoice-Pajak-${o.code}.${ext}`;

async function capture(kind: Kind, o: Order, shop: Shop, ext: 'png' | 'pdf'): Promise<Blob> {
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;pointer-events:none';
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(kind === 'pelanggan' ? <CustomerInvoice o={o} shop={shop} /> : <TaxInvoice o={o} shop={shop} />));
    await document.fonts.ready;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const node = host.firstElementChild as HTMLElement;
    const { toPng, toJpeg } = await import('html-to-image');
    const opts = { pixelRatio: 2, backgroundColor: '#ffffff', cacheBust: false };
    if (ext === 'png') return await (await fetch(await toPng(node, opts))).blob();
    const jpg = await toJpeg(node, { ...opts, quality: 0.92 });
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const W = 210, H = 297, m = 8, ratio = node.offsetHeight / node.offsetWidth;
    let w = W - m * 2, h = w * ratio;
    if (h > H - m * 2) { h = H - m * 2; w = h / ratio; }
    pdf.addImage(jpg, 'JPEG', (W - w) / 2, m, w, h, undefined, 'FAST');
    return pdf.output('blob');
  } finally { root.unmount(); host.remove(); }
}

export function save(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export async function downloadOne(kind: Kind, o: Order, shop: Shop, ext: 'png' | 'pdf') {
  save(await capture(kind, o, shop, ext), fileName(kind, o, ext, shop.brand));
}

/** PSN-3/4: every paid order created today, one by one with progress, into a single ZIP. */
export async function downloadZip(kind: Kind, orders: Order[], shop: Shop, day: string, onProgress: (n: number) => void) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip(), ext = kind === 'pelanggan' ? 'png' : 'pdf';
  for (let i = 0; i < orders.length; i++) {
    onProgress(i + 1);
    const o = orders[i];
    zip.file(kind === 'pelanggan' ? `Invoice-${o.code}.png` : `Invoice-Pajak-${o.code}.pdf`, await capture(kind, o, shop, ext));
  }
  const name = kind === 'pelanggan' ? `Invoice-Hari-Ini-${day}.zip` : `Invoice-Pajak-Hari-Ini-${day}.zip`;
  save(await zip.generateAsync({ type: 'blob' }), name);
  return name;
}

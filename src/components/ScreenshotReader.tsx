'use client';
import { useEffect, useRef, useState } from 'react';
import { parseContact, type ReadContact } from '@/lib/contact';
import { useToast } from '@/components/ui';

/** "Baca dari screenshot": pick (or paste, or drop) a screenshot of the customer's WhatsApp contact info or
 *  of a chat where they typed their details, and fill the form from it. The picture is read on this device
 *  with the OCR engine Lantak serves itself; it is never uploaded. */
export default function ScreenshotReader({ onRead, pasteTarget }: { onRead: (c: ReadContact) => void; pasteTarget?: React.RefObject<HTMLElement | null> }) {
  const toast = useToast();
  const pick = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [thumb, setThumb] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  async function read(file: File | Blob | null | undefined) {
    if (!file || !file.type.startsWith('image/')) { if (file) toast('Pilih gambar (screenshot).', 'ph-warning'); return; }
    setThumb(t => { if (t) URL.revokeObjectURL(t); return URL.createObjectURL(file); });
    setBusy('Menyiapkan pembaca…');
    try {
      const { readImage } = await import('@/lib/ocr');
      const lines = await readImage(file, (p, status) => setBusy(/recogniz/i.test(status) ? `Membaca gambar ${Math.round(p * 100)}%` : 'Menyiapkan pembaca…'));
      const c = parseContact(lines);
      const found = [c.name && 'nama', c.phone && 'No HP', c.address && 'alamat', c.postal && 'kode pos'].filter(Boolean);
      if (!found.length) { toast('Tidak ada nama atau nomor yang terbaca. Coba screenshot yang lebih jelas.', 'ph-warning'); return; }
      onRead(c);
      toast(`Terbaca: ${found.join(', ')}. Periksa sebelum menyimpan.`, 'ph-scan');
    } catch { toast('Gambar tidak bisa dibaca. Coba lagi.', 'ph-warning'); }
    finally { setBusy(null); }
  }

  // Paste a screenshot (Ctrl/Cmd+V) anywhere in the customer card.
  useEffect(() => {
    const el = pasteTarget?.current;
    if (!el) return;
    const onPaste = (e: ClipboardEvent) => {
      const img = [...(e.clipboardData?.items ?? [])].find(i => i.type.startsWith('image/'))?.getAsFile();
      if (img) { e.preventDefault(); read(img); }
    };
    el.addEventListener('paste', onPaste);
    return () => el.removeEventListener('paste', onPaste);
  });
  useEffect(() => () => { if (thumb) URL.revokeObjectURL(thumb); }, [thumb]);

  return (
    <div className={`shot ${over ? 'over' : ''} ${busy ? 'busy' : ''}`}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); read(e.dataTransfer.files[0]); }}>
      <input ref={pick} type="file" accept="image/*" hidden onChange={e => { read(e.target.files?.[0]); e.target.value = ''; }} />
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview of the picked screenshot */}
      {thumb && <img className="shot-thumb" src={thumb} alt="" />}
      <div className="shot-t">
        <b>{busy ?? 'Isi dari screenshot WhatsApp'}</b>
        <span className="small muted">{busy ? 'Gambar dibaca di perangkat ini, tidak diunggah.' : 'Info kontak atau chat berisi nama, No HP, dan alamat. Bisa juga ditempel atau diseret ke sini.'}</span>
      </div>
      <button type="button" className="btn btn-line btn-sm" disabled={!!busy} onClick={() => pick.current?.click()} onMouseEnter={() => import('@/lib/ocr').then(m => m.warmOcr())}>
        {busy ? 'Membaca…' : thumb ? 'Ganti gambar' : 'Pilih screenshot'}</button>
    </div>
  );
}

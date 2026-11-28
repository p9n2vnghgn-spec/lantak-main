// Read text from a picture in the browser with Tesseract (open source, WebAssembly). The engine, its
// language models (Indonesian + English) and the picture all stay on this device: the files are served
// from Lantak's own /ocr folder (scripts/copy-ocr.mjs) and nothing is uploaded anywhere.
import type { Worker } from 'tesseract.js';
import type { OcrLine } from './contact';

let worker: Promise<Worker> | null = null;
let onProgress: ((p: number, status: string) => void) | null = null;

function getWorker() {
  return worker ??= import('tesseract.js').then(T => T.createWorker(['ind', 'eng'], 1, {
    workerPath: '/ocr/worker.min.js', corePath: '/ocr/core', langPath: '/ocr/lang', gzip: true, cacheMethod: 'write',
    logger: m => onProgress?.(m.progress, m.status),
  }).then(async w => { await w.setParameters({ preserve_interword_spaces: '1' }); return w; }));
}
/** Start loading the engine early (e.g. when the reader opens), so reading feels quick. */
export const warmOcr = () => { getWorker().catch(() => { worker = null; }); };

/** Screenshots are large and sharp but often dark or small: scale small ones up, grey them, and flip dark
 *  mode to dark-on-light, which is what the recogniser reads best. */
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  // Around 1600px wide gives body text the size the recogniser was trained on; huge captures are scaled down.
  const scale = bmp.width < 1500 ? Math.min(3, 1600 / bmp.width) : bmp.width > 2400 ? 2400 / bmp.width : 1;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const img = g.getImageData(0, 0, c.width, c.height), d = img.data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = y; sum += y; }
  // Dark mode: flip to dark text on a light page. No contrast clipping: in a chat, the letters are a tiny
  // share of the pixels and clipping by percentile would wash them out.
  if (sum / (d.length / 4) < 110) for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255 - d[i];
  g.putImageData(img, 0, 0);
  return c;
}

/** The lines of text in a picture, with their size and position (the name is the largest line). */
export async function readImage(file: Blob, progress?: (p: number, status: string) => void): Promise<OcrLine[]> {
  onProgress = progress ?? null;
  try {
    const [w, canvas] = await Promise.all([getWorker(), prepare(file)]);
    const { data } = await w.recognize(canvas, {}, { blocks: true });
    const lines: OcrLine[] = [];
    for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
      // Height from real words only: button outlines read as "|" are as tall as the button.
      const real = l.words.filter(x => (x.text.match(/[\p{L}\d]/gu) ?? []).length >= 2);
      const hs = (real.length ? real : l.words).map(x => x.bbox.y1 - x.bbox.y0).sort((a, z) => a - z);
      lines.push({ text: l.text.trim(), h: hs[Math.floor(hs.length / 2)] ?? (l.bbox.y1 - l.bbox.y0), y: l.bbox.y0, conf: l.confidence });
    }
    return lines.sort((a, z) => a.y - z.y);
  } finally { onProgress = null; }
}

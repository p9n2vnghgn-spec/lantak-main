// Copy the OCR engine and its language models into public/ocr, so the browser loads them from Lantak
// itself (no CDN). Runs before `next dev` and `next build`. The copies are not committed (see .gitignore).
import { cpSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules'), out = join(root, 'public', 'ocr');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });
cpSync(join(nm, 'tesseract.js', 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
// Only the LSTM builds are used (OEM 1); tesseract.js picks SIMD or plain at run time.
for (const f of readdirSync(join(nm, 'tesseract.js-core')).filter(f => /-lstm\.wasm\.js$/.test(f))) cpSync(join(nm, 'tesseract.js-core', f), join(out, 'core', f));
// "best_int" models: accurate and small (Indonesian 1.2 MB, English 2.9 MB gzipped).
for (const lang of ['ind', 'eng']) {
  const src = join(nm, '@tesseract.js-data', lang, '4.0.0_best_int', `${lang}.traineddata.gz`);
  if (!existsSync(src)) throw new Error(`Missing OCR model ${src}. Run npm install.`);
  cpSync(src, join(out, 'lang', `${lang}.traineddata.gz`));
}
console.log('OCR files copied to public/ocr');

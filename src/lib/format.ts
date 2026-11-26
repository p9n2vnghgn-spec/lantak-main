// Indonesian formatting (NFR-14): Rupiah without decimals, id-ID dates, "today" in the viewer's time zone.

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

export const rp = (n: number) => 'Rp' + Math.round(n).toLocaleString('id-ID');
export function rpShort(n: number) {
  const a = Math.abs(n), sign = n < 0 ? '-' : '';
  const f = (v: number, d: number) => v.toLocaleString('id-ID', { maximumFractionDigits: d });
  if (a >= 1e9) return `${sign}Rp${f(a / 1e9, 2)} M`;
  if (a >= 1e6) return `${sign}Rp${f(a / 1e6, a >= 1e8 ? 0 : 1)} jt`;
  if (a >= 1e3) return `${sign}Rp${f(a / 1e3, 0)} rb`;
  return `${sign}Rp${f(a, 0)}`;
}
export function axisLabel(n: number) {
  if (!n) return '0';
  if (n >= 1e9) return (n / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 }) + ' M';
  if (n >= 1e6) return Math.round(n / 1e6) + ' jt';
  return Math.round(n / 1e3) + ' rb';
}
export function niceStep(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
}
export function startOfDay(t = Date.now()) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function monthStart() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
export const hm = (t: number) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
export function when(t: number) {
  const d0 = startOfDay();
  if (t >= d0) return 'Hari ini, ' + hm(t);
  if (t >= d0 - 864e5) return 'Kemarin, ' + hm(t);
  return new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }) + ', ' + hm(t);
}
export const full = (t: number) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const gramTxt = (g: number) => String(g).replace('.', ',') + ' gr';
export const waNum = (p: string) => p.replace(/^0/, '62');
export function isoDate(t: number) { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export function fromIso(s: string) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }
export const todayISO = () => isoDate(Date.now());
export function ago(t: number) {
  const m = Math.max(1, Math.round((Date.now() - t) / 6e4));
  if (m < 60) return m + ' mnt';
  const h = Math.round(m / 60);
  if (h < 48) return h + ' jam';
  return Math.round(h / 24) + ' hari';
}
export const parseNum = (s: string) => parseInt(String(s).replace(/[^\d]/g, ''), 10) || 0;

/** Signed short Rupiah for money that can go either way: "+Rp1,2 jt", "−Rp300 rb". */
export const rpSigned = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '') + rpShort(Math.abs(n));
/** Profit/loss tone: green when the money is healthy, red when it is a loss, none at zero. */
export const tone = (n: number) => (n > 0 ? 'gain' : n < 0 ? 'loss' : '');
/** Full Rupiah with a real minus sign: "−Rp1.250.000". */
export const rpMinus = (n: number) => (n < 0 ? '−' : '') + rp(Math.abs(n));

// Money checks the server actions run before writing. Pure functions, no I/O, so they can be tested.
import type { SplitLeg } from './domain';

const ACC_ID = /^\d+$/;

/** A payment split over several accounts: every leg a known account id and a positive whole rupiah amount,
 *  no account twice, and the legs adding up to exactly the total. An empty split means "not split". */
export function checkSplit(split: SplitLeg[], total: number): string | null {
  if (!split.length) return null;
  for (const l of split) if (!ACC_ID.test(l.accountId) || !Number.isInteger(l.amount) || l.amount <= 0) return 'Rekening dan jumlah per rekening wajib diisi.';
  if (new Set(split.map(l => l.accountId)).size !== split.length) return 'Satu rekening hanya boleh muncul sekali.';
  if (split.reduce((s, l) => s + l.amount, 0) !== total) return 'Jumlah per rekening harus sama dengan totalnya.';
  return null;
}

/** Today's calendar day in the business's time zone (WIB), as YYYY-MM-DD. The server itself runs in UTC. */
export const bizToday = (now = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

/** Dates from the form are WIB calendar days; today keeps the current time, earlier days are stamped at noon WIB. */
export const stamp = (date: string, now = Date.now()) => date === bizToday(now) ? new Date(now).toISOString() : `${date}T05:00:00Z`;

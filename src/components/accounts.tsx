'use client';
import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { accountLabel, type Account, type SplitLeg } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';

// Accounts reach every admin page through the shell (loaded once per request in the admin layout).
const Ctx = createContext<Account[]>([]);
export function AccountsProvider({ accounts, children }: { accounts: Account[]; children: ReactNode }) {
  return <Ctx.Provider value={accounts}>{children}</Ctx.Provider>;
}
export const useAccounts = () => useContext(Ctx);
export const useActiveAccounts = () => useContext(Ctx).filter(a => a.active);

// The last account used for money in and for money out, per device: the next form starts there.
type Dir = 'in' | 'out';
const KEY = (d: Dir) => `lantak.acc.${d}`;
const EVT = 'lantak:acc';
const subscribe = (cb: () => void) => { addEventListener(EVT, cb); addEventListener('storage', cb); return () => { removeEventListener(EVT, cb); removeEventListener('storage', cb); }; };
export function rememberAccount(d: Dir, id: string) { try { localStorage.setItem(KEY(d), id); dispatchEvent(new Event(EVT)); } catch { /* private mode */ } }
/** The account a new form should start on: the last one used in this direction, else the first active one. */
export function useDefaultAccount(d: Dir): string {
  const active = useActiveAccounts();
  const last = useSyncExternalStore(subscribe, () => localStorage.getItem(KEY(d)), () => null);
  return active.find(a => a.id === last)?.id ?? active[0]?.id ?? '';
}

/** One account, as a row of chips. Renders nothing until accounts are set up in Pengaturan. */
export function AccountPick({ value, onChange, label = 'Rekening' }: { value: string; onChange: (id: string) => void; label?: string }) {
  const active = useActiveAccounts();
  if (!active.length) return null;
  return (
    <div className="field acc-field"><span>{label}</span>
      <div className="acc-chips" role="radiogroup" aria-label={label}>
        {active.map(a => (
          <button type="button" key={a.id} role="radio" aria-checked={value === a.id} className={`chip acc-chip ${value === a.id ? 'on' : ''}`} onClick={() => onChange(a.id)}>
            <i className="ph ph-bank" aria-hidden="true" />{accountLabel(a)}
          </button>
        ))}
      </div>
    </div>
  );
}

// A payment through one account, or split across several (the same transaction, different accounts).
export type SplitState = { pick: string | null; split: SplitLeg[] | null }; // pick null = the default; split null = one account
export const NO_SPLIT: SplitState = { pick: null, split: null };

/** The legs to send, or a message saying what is missing. Empty legs when no accounts exist (old behaviour). */
export function legsOf(s: SplitState, total: number, def: string, hasAccounts: boolean): SplitLeg[] | string {
  if (!hasAccounts) return [];
  if (!s.split) { const id = s.pick ?? def; return id ? (total > 0 ? [{ accountId: id, amount: total }] : 'Isi nominalnya dulu.') : 'Pilih rekening.'; }
  const legs = s.split.filter(l => l.accountId && l.amount > 0);
  if (legs.length < s.split.length) return 'Lengkapi rekening dan jumlah di setiap baris.';
  const sum = legs.reduce((t, l) => t + l.amount, 0);
  if (sum !== total) return sum < total ? `Masih kurang ${rp(total - sum)}.` : `Lebih ${rp(sum - total)}.`;
  if (new Set(legs.map(l => l.accountId)).size !== legs.length) return 'Satu rekening hanya boleh dipakai sekali.';
  return legs;
}

/** Account picker that can split one amount across several accounts. */
export function AccountSplit({ dir, total, value, onChange, label }: { dir: Dir; total: number; value: SplitState; onChange: (s: SplitState) => void; label: string }) {
  const active = useActiveAccounts();
  const def = useDefaultAccount(dir);
  if (!active.length) return null;
  const pick = value.pick ?? def;
  if (!value.split) return (
    <div className="acc-split">
      <AccountPick label={label} value={pick} onChange={id => onChange({ ...value, pick: id })} />
      {active.length > 1 && <button type="button" className="acc-more" onClick={() => onChange({ ...value, split: [{ accountId: pick, amount: total }, { accountId: '', amount: 0 }] })}>
        <i className="ph ph-git-fork" aria-hidden="true" />Dibagi ke beberapa rekening</button>}
    </div>
  );
  const legs = value.split, sum = legs.reduce((t, l) => t + l.amount, 0), left = total - sum;
  const set = (k: number, p: Partial<SplitLeg>) => onChange({ ...value, split: legs.map((l, j) => j === k ? { ...l, ...p } : l) });
  // Typing an amount gives the remainder to one other row (the last one, or the first when editing the last),
  // so a two-account payment needs only one number typed.
  const setAmount = (k: number, amount: number) => {
    const other = k === legs.length - 1 ? 0 : legs.length - 1;
    const rest = total - legs.reduce((t, l, j) => t + (j === k || j === other ? 0 : l.amount), 0) - amount;
    onChange({ ...value, split: legs.map((l, j) => j === k ? { ...l, amount } : j === other ? { ...l, amount: Math.max(0, rest) } : l) });
  };
  return (
    <div className="acc-split on">
      <div className="acc-split-h"><span>{label}: dibagi</span>
        <button type="button" className="acc-more" onClick={() => onChange({ ...value, split: null })}>Satu rekening saja</button></div>
      {legs.map((l, k) => (
        <div className="acc-leg" key={k}>
          <select className="sel" aria-label={`Rekening ${k + 1}`} value={l.accountId} onChange={e => set(k, { accountId: e.target.value })}>
            <option value="">Pilih rekening</option>
            {active.map(a => <option key={a.id} value={a.id} disabled={a.id !== l.accountId && legs.some(x => x.accountId === a.id)}>{accountLabel(a)}</option>)}
          </select>
          <span className="money"><em>Rp</em><input inputMode="numeric" aria-label={`Jumlah ${k + 1}`} value={l.amount ? l.amount.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setAmount(k, parseNum(e.target.value))} /></span>
          {legs.length > 2 && <button type="button" className="acc-x" aria-label="Hapus baris" onClick={() => onChange({ ...value, split: legs.filter((_, j) => j !== k) })}><i className="ph ph-x" /></button>}
        </div>
      ))}
      <div className="acc-split-f">
        {legs.length < active.length && <button type="button" className="acc-more" onClick={() => onChange({ ...value, split: [...legs, { accountId: '', amount: Math.max(0, left) }] })}><i className="ph ph-plus" aria-hidden="true" />Tambah rekening</button>}
        <span className={`acc-left num ${left === 0 ? 'ok' : 'bad'}`}>{left === 0 ? 'Pas dengan total' : left > 0 ? `Kurang ${rp(left)}` : `Lebih ${rp(-left)}`}</span>
      </div>
    </div>
  );
}

/** "BCA ··4821" for an id, or a fallback. */
export function useAccountName() {
  const all = useAccounts();
  return (id: string | null | undefined) => { const a = id ? all.find(x => x.id === id) : undefined; return a ? accountLabel(a) : null; };
}

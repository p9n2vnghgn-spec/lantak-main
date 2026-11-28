'use client';
import { useId, useState } from 'react';
import { norm } from '@/lib/domain';

/** Names typed in a form that are not in Data yet. Each starts "save it" (checked); the admin can untick. */
export function useNewNames(names: string[], known: string[]) {
  const [off, setOff] = useState<string[]>([]);
  const have = new Set(known.map(norm));
  const fresh = [...new Map(names.map(n => n.trim()).filter(n => n && !have.has(norm(n))).map(n => [norm(n), n])).values()];
  const confirmed = fresh.filter(n => !off.includes(norm(n)));
  const toggle = (n: string) => setOff(o => o.includes(norm(n)) ? o.filter(x => x !== norm(n)) : [...o, norm(n)]);
  return { fresh, confirmed, isOn: (n: string) => !off.includes(norm(n)), toggle };
}

export type NewThing = { kind: string; name: string; on: boolean; toggle: () => void };

/** "New in this form: save to Data?" with a checkbox per new customer, product or supplier. */
export function RememberBox({ things }: { things: NewThing[] }) {
  if (!things.length) return null;
  return (
    <div className="remember" role="group" aria-label="Simpan data baru">
      <div className="remember-h"><i className="ph ph-database" aria-hidden="true" />Belum ada di Data. Simpan supaya lain kali tinggal pilih?</div>
      {things.map(t => (
        <label key={t.kind + t.name} className="remember-i">
          <input type="checkbox" checked={t.on} onChange={t.toggle} />
          <span className="remember-k">{t.kind}</span><b>{t.name}</b>
        </label>
      ))}
    </div>
  );
}

/** A text field with suggestions from Data (suppliers, products). Typing something new is allowed. */
export function Suggest({ value, onChange, options, placeholder, label, ariaLabel }: { value: string; onChange: (v: string) => void; options: string[]; placeholder?: string; label?: string; ariaLabel?: string }) {
  const id = useId();
  return (
    <>
      <input list={id} value={value} placeholder={placeholder} aria-label={ariaLabel ?? label} autoComplete="off" onChange={e => onChange(e.target.value)} />
      <datalist id={id}>{options.map(o => <option key={o} value={o} />)}</datalist>
    </>
  );
}

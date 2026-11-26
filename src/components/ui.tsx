'use client';
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';

// ---------- toasts ----------
type ToastAction = { label: string; onClick: () => void };
type Toast = { id: number; msg: string; icon: string; audit?: string; action?: ToastAction };
type ToastOpts = { action?: ToastAction; ms?: number };
const ToastCtx = createContext<(msg: string, icon?: string, audit?: string, opts?: ToastOpts) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

// ---------- confirm / prompt dialog ----------
type AskOpts = { icon: string; tone?: 'red'; title: string; body: string; confirm: string; danger?: boolean; input?: string; check?: string };
/** With `check`, the dialog resolves to { text, checked }; otherwise to the text (with `input`) or true; false when dismissed. */
export type AskResult = string | boolean | { text: string; checked: boolean };
const AskCtx = createContext<(o: AskOpts) => Promise<AskResult>>(async () => false);
export const useAsk = () => useContext(AskCtx);

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = useCallback((msg: string, icon = 'ph-check-circle', audit?: string, opts?: ToastOpts) => {
    const id = Date.now() + Math.random();
    const action = opts?.action && { label: opts.action.label, onClick: () => { setToasts(t => t.filter(x => x.id !== id)); opts.action!.onClick(); } };
    setToasts(t => [...t, { id, msg, icon, audit, action }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), opts?.ms ?? 4000);
  }, []);

  const dlg = useRef<HTMLDialogElement>(null);
  const [ask, setAsk] = useState<(AskOpts & { resolve: (v: AskResult) => void }) | null>(null);
  const [text, setText] = useState('');
  const [checked, setChecked] = useState(true);
  const askFn = useCallback((o: AskOpts) => new Promise<AskResult>(resolve => {
    setText(''); setChecked(true); setAsk({ ...o, resolve });
    requestAnimationFrame(() => dlg.current?.showModal());
  }), []);
  const close = (v: AskResult) => { dlg.current?.close(); ask?.resolve(v); setAsk(null); };

  return (
    <ToastCtx.Provider value={toast}>
      <AskCtx.Provider value={askFn}>
        {children}
        <dialog ref={dlg} onCancel={() => close(false)}>
          {ask && (
            <form method="dialog" className="dlg" onSubmit={e => { e.preventDefault(); close(ask.check ? { text: text.trim(), checked } : ask.input ? text.trim() : true); }}>
              <div className="ic" style={{ background: ask.tone === 'red' ? 'var(--c-FBE9E7)' : 'var(--c-F1EFEA)', color: ask.tone === 'red' ? 'var(--c-B3180F)' : 'var(--c-161616)' }}><i className={`ph ${ask.icon}`} /></div>
              <h4>{ask.title}</h4><p>{ask.body}</p>
              {ask.input && <textarea placeholder={ask.input} value={text} onChange={e => setText(e.target.value)} required autoFocus />}
              {ask.check && <label className="dlg-check"><input type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />{ask.check}</label>}
              <div className="row">
                <button type="button" className="btn btn-ghost" onClick={() => close(false)}>Kembali</button>
                <button type="submit" className={`btn ${ask.danger ? 'btn-danger' : 'btn-primary'}`} disabled={!!ask.input && !text.trim()}>{ask.confirm}</button>
              </div>
            </form>
          )}
        </dialog>
        <div className="toasts" aria-live="polite">
          {toasts.map(t => <div className="toast" key={t.id}><i className={`ph ${t.icon}`} /><div>{t.msg}{t.audit && <span className="a">audit {t.audit}</span>}</div>
            {t.action && <button className="toast-act" onClick={t.action.onClick}>{t.action.label}</button>}</div>)}
        </div>
      </AskCtx.Provider>
    </ToastCtx.Provider>
  );
}

export function Pill({ status, label, tone }: { status?: string; label: string; tone: string }) {
  return <span className={`pill t-${tone}`} data-status={status}>{label}</span>;
}

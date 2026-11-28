'use client';
import { useState } from 'react';
import type { Order, SplitLeg, Supplier } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';
import { AccountSplit, NO_SPLIT, legsOf, rememberAccount, useActiveAccounts, useDefaultAccount, type SplitState } from '@/components/accounts';
import { RememberBox, Suggest, useNewNames } from '@/components/master';
import type { NewPurchase } from '@/app/actions';

type Row = { key: number; itemId: string; supplier: string; amount: number; split: SplitState };
let seq = 0;

/** Record supplier purchases on a paid order at any status (ready stock, WhatsApp orders, a late purchase).
 *  Starts with one row per item that has no purchase yet. */
export default function PurchaseForm({ order: o, suppliers, pending, onSave, onCancel }: {
  order: Order; suppliers: Supplier[]; pending: boolean; onSave: (p: NewPurchase[], newSuppliers: string[]) => void; onCancel: () => void;
}) {
  const bought = new Set(o.purchases.map(p => p.itemId));
  const start = o.items.filter(i => !bought.has(i.id));
  const [rows, setRows] = useState<Row[]>(() => (start.length ? start : o.items.slice(0, 1)).map(i => ({ key: ++seq, itemId: i.id, supplier: '', amount: 0, split: NO_SPLIT })));
  const hasAcc = useActiveAccounts().length > 0, defOut = useDefaultAccount('out');
  const names = suppliers.filter(s => s.active).map(s => s.name);
  const fresh = useNewNames(rows.map(r => r.supplier), suppliers.map(s => s.name));
  const set = (k: number, p: Partial<Row>) => setRows(rs => rs.map(r => r.key === k ? { ...r, ...p } : r));
  const legs = rows.map(r => legsOf(r.split, r.amount, defOut, hasAcc));
  const legErr = rows.every(r => r.amount > 0) ? legs.find((l): l is string => typeof l === 'string') : undefined;
  const ok = rows.length > 0 && rows.every(r => r.supplier.trim() && r.amount > 0) && !legErr;
  const total = rows.reduce((s, r) => s + r.amount, 0);

  const save = () => {
    const first = (legs[0] as SplitLeg[])[0]; if (first) rememberAccount('out', first.accountId);
    onSave(rows.map((r, k) => ({ itemId: r.itemId || null, supplier: r.supplier.trim(), amount: r.amount, split: legs[k] as SplitLeg[] })), fresh.confirmed);
  };

  return (
    <div className="pform">
      {rows.map((r, k) => (
        <div className="pform-row" key={r.key}>
          <label className="field"><span>Barang</span>
            <select value={r.itemId} onChange={e => set(r.key, { itemId: e.target.value })}>
              {o.items.map(i => <option key={i.id} value={i.id}>{i.name} × {i.qty}</option>)}
              <option value="">Seluruh pesanan</option>
            </select></label>
          <label className="field"><span>Supplier</span><Suggest value={r.supplier} onChange={v => set(r.key, { supplier: v })} options={names} placeholder="Ketik atau pilih" label="Supplier" /></label>
          <label className="field"><span>Dibayar ke supplier</span><span className="money"><em>Rp</em>
            <input inputMode="numeric" placeholder="0" value={r.amount ? r.amount.toLocaleString('id-ID') : ''} onChange={e => set(r.key, { amount: parseNum(e.target.value) })} /></span></label>
          {rows.length > 1 && <button type="button" className="acc-x pform-x" aria-label="Hapus baris" onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))}><i className="ph ph-x" /></button>}
          <AccountSplit dir="out" label="Dibayar dari" total={r.amount} value={r.split} onChange={v => set(r.key, { split: v })} />
          {k < rows.length - 1 && <hr />}
        </div>
      ))}
      <button type="button" className="acc-more" onClick={() => setRows(rs => [...rs, { key: ++seq, itemId: o.items[0]?.id ?? '', supplier: rs[rs.length - 1]?.supplier ?? '', amount: 0, split: NO_SPLIT }])}>
        <i className="ph ph-plus" aria-hidden="true" />Tambah baris pembelian</button>
      <RememberBox things={fresh.fresh.map(n => ({ kind: 'Supplier baru', name: n, on: fresh.isOn(n), toggle: () => fresh.toggle(n) }))} />
      <div className="pform-f">
        <span className="hint"><i className={`ph ${legErr ? 'ph-warning' : 'ph-lightning'}`} />{legErr ?? `Kas keluar ${rp(total)} tercatat otomatis. Status pesanan tidak berubah.`}</span>
        <span className="pform-b"><button className="btn btn-ghost btn-sm" onClick={onCancel}>Batal</button>
          <button className="btn btn-primary btn-sm" disabled={pending || !ok} onClick={save}><i className="ph ph-floppy-disk" />Simpan pembelian</button></span>
      </div>
    </div>
  );
}

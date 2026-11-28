'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { accountLabel, type Account } from '@/lib/domain';
import { rp, rpMinus, parseNum, isoDate } from '@/lib/format';
import { useToast } from '@/components/ui';
import { useAccounts } from '@/components/accounts';
import Info from '@/components/Info';
import { saveAccount } from '@/app/actions';

type Draft = { id?: string; name: string; last4: string; holder: string; opening: number; openingDate: string; active: boolean };
const blank = (): Draft => ({ name: '', last4: '', holder: '', opening: 0, openingDate: isoDate(Date.now()), active: true });
const fromAccount = (a: Account): Draft => ({ id: a.id, name: a.name, last4: a.last4 ?? '', holder: a.holder ?? '', opening: a.opening, openingDate: isoDate(a.openingAt), active: a.active });

/** Bank accounts the business uses (and "Tunai" if cash is kept). Deactivated, never deleted, so history keeps its labels. */
export default function AccountsCard({ balances, demo }: { balances: Record<string, number>; demo: boolean }) {
  const accounts = useAccounts(), router = useRouter(), toast = useToast();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, start] = useTransition();
  const set = (p: Partial<Draft>) => setDraft(d => d && { ...d, ...p });

  const save = () => draft && start(async () => {
    const sort = draft.id ? accounts.find(a => a.id === draft.id)?.sort ?? 0 : accounts.length;
    const r = await saveAccount({ ...draft, sort });
    if (!r.ok) { toast(r.message, 'ph-warning'); return; }
    toast(draft.id ? `${draft.name} disimpan.` : `${draft.name} ditambahkan.`, 'ph-bank', draft.id ? 'UBAH_REKENING' : 'TAMBAH_REKENING');
    setDraft(null); router.refresh();
  });

  const form = draft && (
    <div className="acc-form">
      <div className="acc-form-grid">
        <label className="field"><span>Bank</span><input value={draft.name} placeholder="BCA, Mandiri, Tunai…" maxLength={40} onChange={e => set({ name: e.target.value })} autoFocus /></label>
        <label className="field"><span>4 digit terakhir</span><input inputMode="numeric" maxLength={4} value={draft.last4} placeholder="4821" onChange={e => set({ last4: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="field wide"><span>Atas nama</span><input value={draft.holder} onChange={e => set({ holder: e.target.value })} /></label>
        <label className="field"><span>Saldo awal<Info>Saldo di m-banking pada awal tanggal mulai. Entri kas sebelum tanggal itu tidak ikut dihitung di rekening ini.</Info></span>
          <span className="money"><em>Rp</em><input inputMode="numeric" value={draft.opening ? draft.opening.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => set({ opening: parseNum(e.target.value) })} /></span></label>
        <label className="field"><span>Tanggal mulai</span><input type="date" value={draft.openingDate} onChange={e => set({ openingDate: e.target.value })} /></label>
      </div>
      {draft.id && <label className="nf-check"><input type="checkbox" checked={draft.active} onChange={e => set({ active: e.target.checked })} />Aktif (dipakai di pilihan rekening)</label>}
      <div className="acc-form-f">
        <button className="btn btn-line" disabled={pending} onClick={() => setDraft(null)}>Batal</button>
        <button className="btn btn-primary" disabled={pending || !draft.name.trim()} onClick={save}>{pending ? 'Menyimpan…' : draft.id ? 'Simpan' : 'Tambah rekening'}{demo && <span className="demo-tag" title="Mode demo: tidak tersimpan">Demo</span>}</button>
      </div>
    </div>
  );

  return (
    <section className="card" data-tour="rekening">
      <div className="card-h"><h2>Rekening</h2><span className="sub">{accounts.filter(a => a.active).length} aktif</span>
        {!draft && <div className="end"><button className="btn btn-line btn-sm" onClick={() => setDraft(blank())}><i className="ph ph-plus" />Tambah</button></div>}</div>
      <div className="card-b">
        {!accounts.length && !draft && <p className="muted small acc-empty">Belum ada rekening. Tambahkan rekening yang dipakai bisnis (dan Tunai bila ada), lengkap dengan saldo awalnya dari m-banking. Setelah itu setiap pembayaran, pembelian, dan ongkir mencatat rekeningnya.</p>}
        <ul className="acc-list">
          {accounts.map(a => draft?.id === a.id ? <li key={a.id}>{form}</li> : (
            <li key={a.id} className={a.active ? '' : 'off'}>
              <span className="acc-ic"><i className="ph ph-bank" /></span>
              <div className="acc-t"><b>{accountLabel(a)}</b><span className="muted small">{a.holder ? `${a.holder} · ` : ''}mulai {new Date(a.openingAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}, saldo awal {rp(a.opening)}{a.active ? '' : ' · nonaktif'}</span></div>
              <div className="acc-bal num"><span className="muted small">Saldo</span><b className={(balances[a.id] ?? 0) < 0 ? 'loss' : ''}>{rpMinus(balances[a.id] ?? a.opening)}</b></div>
              {!draft && <button className="btn btn-ghost btn-sm" onClick={() => setDraft(fromAccount(a))}>Ubah</button>}
            </li>
          ))}
          {draft && !draft.id && <li>{form}</li>}
        </ul>
      </div>
    </section>
  );
}

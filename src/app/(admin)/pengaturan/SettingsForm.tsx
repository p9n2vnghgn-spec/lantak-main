'use client';
import { applyTheme, originOf, useTheme, type ThemeChoice } from '@/lib/theme';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { AppErrorRow, Shop } from '@/lib/domain';
import { parseNum } from '@/lib/format';
import { useToast } from '@/components/ui';
import { saveSettings } from '@/app/actions';
import AccountsCard from './AccountsCard';
import ErrorsCard from './ErrorsCard';

export default function SettingsForm({ shop, balances, errors, demo }: { shop: Shop; balances: Record<string, number>; errors: AppErrorRow[]; demo: boolean }) {
  const router = useRouter(), toast = useToast();
  const [pending, start] = useTransition();
  const [v, setV] = useState({ ...shop });
  const [err, setErr] = useState('');
  const dirty = JSON.stringify(v) !== JSON.stringify(shop);
  const set = (k: keyof Shop, val: string | number) => setV(x => ({ ...x, [k]: val }));
  const waShow = v.whatsapp ? '+' + v.whatsapp.replace(/\D/g, '').replace(/^0/, '62') : '';

  const save = () => start(async () => {
    setErr('');
    const r = await saveSettings({ brand: v.brand, whatsapp: v.whatsapp, deadlineHours: v.deadlineHours, buybackSpread: v.buybackSpread,
      senderName: v.senderName, senderPhone: v.senderPhone, senderPostal: v.senderPostal, senderAddress: v.senderAddress });
    if (!r.ok) { setErr(r.message); toast(r.message, 'ph-warning'); return; }
    toast('Pengaturan disimpan.', 'ph-floppy-disk', 'UPDATE_SETTINGS'); router.refresh();
  });

  return (
    <>
      <div className="head"><div><h1>Pengaturan</h1></div>
</div>
      {err && <p className="nf-err" role="alert" style={{ marginBottom: 14 }}>{err}</p>}

      <div className="grid-d">
        <div className="col">
          <section className="card" data-tour="kop">
            <div className="card-h"><h2>Kop invoice</h2></div>
            <div className="card-b nf">
              <label className="field"><span>Nama merek</span><input value={v.brand} onChange={e => set('brand', e.target.value)} /></label>
              <label className="field"><span>WhatsApp admin</span><input inputMode="tel" value={v.whatsapp} placeholder="62812…" onChange={e => set('whatsapp', e.target.value)} />
                {waShow && <em className="nf-help">Tampil sebagai {waShow}</em>}</label>
              <label className="field"><span>Alamat pengirim</span><textarea rows={3} value={v.senderAddress} onChange={e => set('senderAddress', e.target.value)} /></label>
              <div className="nf-two">
                <label className="field"><span>Kode pos</span><input inputMode="numeric" maxLength={5} value={v.senderPostal} onChange={e => set('senderPostal', e.target.value.replace(/\D/g, ''))} /></label>
                <label className="field"><span>Nama penanda tangan</span><input value={v.senderName} placeholder="Admin Toko" onChange={e => set('senderName', e.target.value)} /></label>
              </div>
              <label className="field"><span>Telepon pengirim</span><input inputMode="tel" value={v.senderPhone} onChange={e => set('senderPhone', e.target.value)} /></label>
            </div>
          </section>
          <AccountsCard balances={balances} demo={demo} />
        </div>
        <div className="col">
          <section className="card" data-tour="ops">
            <div className="card-h"><h2>Operasional</h2></div>
            <div className="card-b nf">
              <label className="field"><span>Tenggat sourcing (jam)</span><input inputMode="numeric" value={v.deadlineHours || ''} onChange={e => set('deadlineHours', parseInt(e.target.value, 10) || 0)} />
                <em className="nf-help">Dihitung sejak sourcing dimulai. Minimal 1 jam.</em></label>
              <label className="field"><span>Selisih beli-balik per gram</span><span className="money"><em>Rp</em><input inputMode="numeric" value={v.buybackSpread ? v.buybackSpread.toLocaleString('id-ID') : '0'} onChange={e => set('buybackSpread', parseNum(e.target.value))} /></span></label>
            </div>
          </section>
          <section className="card" data-tour="tampilan">
            <div className="card-h"><h2>Tampilan</h2></div>
            <div className="card-b"><ThemePick /></div>
          </section>
          <section className="card" data-tour="pratinjau">
            <div className="card-h"><h2>Pratinjau kop</h2></div>
            <div className="card-b kop-prev">
              <b>{v.brand || 'Lantak'}</b><span>Jasa titip logam mulia</span>
              {(v.senderAddress || v.senderPostal) && <span>{[v.senderAddress, v.senderPostal].filter(Boolean).join(' ')}</span>}
              {waShow && <span>WhatsApp {waShow}</span>}
            </div>
          </section>
          {!demo && <ErrorsCard errors={errors} />}
        </div>
      </div>
      {dirty && (
        <div className="save-bar" role="region" aria-label="Perubahan belum disimpan">
          <span><i className="ph ph-info" />Ada perubahan yang belum disimpan</span>
          <button className="btn btn-line" disabled={pending} onClick={() => { setV({ ...shop }); setErr(''); }}>Batal</button>
          <button className="btn btn-primary" disabled={pending} onClick={save}><i className="ph ph-floppy-disk" />{pending ? 'Menyimpan…' : 'Simpan'}{demo && <span className="demo-tag" title="Mode demo: tidak benar-benar disimpan">Demo</span>}</button>
        </div>
      )}
    </>
  );
}

function ThemePick() {
  const [choice] = useTheme();
  const opts: [ThemeChoice, string, string][] = [['system', 'Ikuti sistem', 'ph-desktop'], ['light', 'Terang', 'ph-sun'], ['dark', 'Gelap', 'ph-moon']];
  return (
    <div className="seg theme-seg" role="radiogroup" aria-label="Tema">
      {opts.map(([k, l, ic]) => <button key={k} role="radio" aria-checked={choice === k} className={choice === k ? 'on' : ''} onClick={e => applyTheme(k, originOf(e))}><i className={`ph ${ic}`} />{l}</button>)}
    </div>
  );
}

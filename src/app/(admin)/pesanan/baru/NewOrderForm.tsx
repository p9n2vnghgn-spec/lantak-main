'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { tariff, type GoldType, type TxType } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';
import { parseWa } from '@/lib/wa';
import { useToast } from '@/components/ui';
import { createOrder, type NewItem } from '@/app/actions';

type Row = NewItem & { key: number; ujrohTouched: boolean };
let seq = 0;
const blank = (): Row => ({ key: ++seq, name: '', gram: 0, qty: 1, price: 0, goldType: 'ANYAR', ujroh: 0, needsSourcing: false, ujrohTouched: false });

export default function NewOrderForm({ demo }: { demo: boolean }) {
  const router = useRouter(), toast = useToast();
  const [pending, start] = useTransition();
  const [source, setSource] = useState<'manual' | 'wa'>('manual');
  const [txType, setTx] = useState<TxType>('TITIP_BELI');
  const [cust, setCust] = useState({ name: '', phone: '', address: '', postal: '', note: '' });
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [paste, setPaste] = useState('');
  const [err, setErr] = useState('');

  const auto = (r: Row, tx = txType): Row => r.ujrohTouched ? r : { ...r, ujroh: r.gram > 0 ? tariff(r.goldType, r.gram, tx) ?? 0 : 0 };
  const setRow = (key: number, patch: Partial<Row>) => setRows(rs => rs.map(r => r.key === key ? auto({ ...r, ...patch }) : r));
  const setTxType = (tx: TxType) => { setTx(tx); setRows(rs => rs.map(r => auto({ ...r, ujrohTouched: false }, tx))); };
  const total = rows.reduce((s, r) => s + r.price * r.qty, 0);

  const fill = () => {
    const p = parseWa(paste);
    setSource('wa');
    setCust(c => ({ name: p.name || c.name, phone: p.phone || c.phone, address: p.address || c.address, postal: p.postal || c.postal, note: p.note || c.note }));
    if (p.items.length) setRows(p.items.map(i => auto({ ...blank(), ...i })));
    toast(p.items.length ? `Terbaca: ${p.items.length} barang${p.name ? `, ${p.name}` : ''}. Periksa sebelum menyimpan.` : 'Barang tidak terbaca dari teks. Isi manual di bawah.', p.items.length ? 'ph-magic-wand' : 'ph-warning');
  };
  const save = () => {
    setErr('');
    start(async () => {
      const r = await createOrder({ source, txType, customer: cust, items: rows.map(r => ({ name: r.name, gram: r.gram, qty: r.qty, price: r.price, goldType: r.goldType, ujroh: r.ujroh, needsSourcing: r.needsSourcing })) });
      if (!r.ok) { setErr(r.message); toast(r.message, 'ph-warning'); return; }
      toast('Pesanan dibuat. Menunggu pembayaran.', 'ph-check-circle', 'BUAT_PESANAN');
      router.push(`/pesanan/${r.id}`);
    });
  };

  return (
    <>
      <Link className="back" href="/pesanan"><i className="ph ph-arrow-left" />Semua pesanan</Link>
      <div className="head"><div><h1>Pesanan baru</h1><p>Tempel teks WhatsApp untuk mengisi otomatis, atau isi manual. Total dikunci saat disimpan.</p></div></div>
      {demo && <div className="notice" role="note"><i className="ph ph-flask" /><div>Mode demo: pesanan tidak akan tersimpan.</div></div>}

      <div className="grid-d no-form">
        <div className="col">
          <section className="card">
            <div className="card-h"><h2>Tempel dari WhatsApp</h2><span className="sub">opsional</span></div>
            <div className="card-b nf">
              <textarea className="nf-paste" rows={6} value={paste} onChange={e => setPaste(e.target.value)}
                placeholder={'Nama: Bu Endang\nHP: 0812 3456 7890\nAlamat: Jl. Dago No. 88, Bandung\nKode pos: 40135\n- Antam 5 gr x2 @ 13.450.000'} />
              <div className="nf-row"><button className="btn btn-line" disabled={!paste.trim()} onClick={fill}><i className="ph ph-magic-wand" />Isi otomatis</button>
                <span className="hint"><i className="ph ph-info" />Hasilnya bisa diubah sebelum disimpan.</span></div>
            </div>
          </section>

          <section className="card">
            <div className="card-h"><h2>Barang</h2><span className="sub">{rows.length} item</span>
              <div className="end"><div className="seg" role="group" aria-label="Jenis transaksi">
                <button className={txType === 'TITIP_BELI' ? 'on' : ''} onClick={() => setTxType('TITIP_BELI')}>Titip Beli</button>
                <button className={txType === 'TITIP_JUAL' ? 'on' : ''} onClick={() => setTxType('TITIP_JUAL')}>Titip Jual</button>
              </div></div>
            </div>
            <div className="card-b nf">
              {rows.map((r, i) => (
                <div className="nf-item" key={r.key}>
                  <label className="field wide"><span>Barang {rows.length > 1 ? i + 1 : ''}</span><input value={r.name} placeholder="Logam Mulia Antam 5 gr" onChange={e => setRow(r.key, { name: e.target.value })} /></label>
                  <label className="field"><span>Gram</span><input inputMode="decimal" value={r.gram || ''} placeholder="5" onChange={e => setRow(r.key, { gram: parseFloat(e.target.value.replace(',', '.')) || 0 })} /></label>
                  <label className="field"><span>Jumlah</span><input inputMode="numeric" value={r.qty || ''} onChange={e => setRow(r.key, { qty: parseInt(e.target.value, 10) || 0 })} /></label>
                  <label className="field"><span>Harga / keping</span><span className="money"><em>Rp</em><input inputMode="numeric" value={r.price ? r.price.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setRow(r.key, { price: parseNum(e.target.value) })} /></span></label>
                  <label className="field"><span>Tipe emas</span><select value={r.goldType} onChange={e => setRow(r.key, { goldType: e.target.value as GoldType })}><option value="ANYAR">Anyar</option><option value="RANDOM">Random</option></select></label>
                  <label className="field"><span>Ujroh / keping</span><span className="money"><em>Rp</em><input inputMode="numeric" value={r.ujroh ? r.ujroh.toLocaleString('id-ID') : ''} placeholder={txType === 'TITIP_JUAL' ? 'isi manual' : '0'} onChange={e => setRows(rs => rs.map(x => x.key === r.key ? { ...x, ujroh: parseNum(e.target.value), ujrohTouched: true } : x))} /></span></label>
                  {source === 'manual' && <label className="nf-check"><input type="checkbox" checked={r.needsSourcing} onChange={e => setRow(r.key, { needsSourcing: e.target.checked })} />Perlu sourcing ke supplier</label>}
                  <div className="nf-sub"><span className="num">{rp(r.price * r.qty)}</span>
                    {rows.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))}><i className="ph ph-trash" />Hapus</button>}</div>
                </div>
              ))}
              <button className="btn btn-line" onClick={() => setRows(rs => [...rs, blank()])}><i className="ph ph-plus" />Tambah barang</button>
            </div>
          </section>
        </div>

        <div className="col sticky">
          <section className="card">
            <div className="card-h"><h2>Pelanggan</h2>
              <div className="end"><div className="seg" role="group" aria-label="Sumber">
                <button className={source === 'manual' ? 'on' : ''} onClick={() => setSource('manual')}>Manual</button>
                <button className={source === 'wa' ? 'on' : ''} onClick={() => setSource('wa')}>WA</button>
              </div></div>
            </div>
            <div className="card-b nf">
              <label className="field"><span>Nama</span><input value={cust.name} onChange={e => setCust({ ...cust, name: e.target.value })} autoComplete="off" /></label>
              <label className="field"><span>No HP</span><input inputMode="tel" value={cust.phone} placeholder="08…" onChange={e => setCust({ ...cust, phone: e.target.value })} /></label>
              <label className="field"><span>Alamat</span><textarea rows={3} value={cust.address} onChange={e => setCust({ ...cust, address: e.target.value })} /></label>
              <label className="field"><span>Kode pos</span><input inputMode="numeric" maxLength={5} value={cust.postal} onChange={e => setCust({ ...cust, postal: e.target.value.replace(/\D/g, '') })} /></label>
              <label className="field"><span>Catatan</span><input value={cust.note} onChange={e => setCust({ ...cust, note: e.target.value })} /></label>
            </div>
          </section>
          <section className="card total-card">
            <div className="card-b">
              <div className="small muted">Total transfer</div>
              <div className="big num"><span className={total ? 'hl' : ''} key={total}>{rp(total)}</span></div>
              <span className="lock"><i className="ph ph-lock-simple" />Dikunci saat disimpan</span>
              {err && <p className="nf-err" role="alert">{err}</p>}
              <button className="btn btn-primary nf-save" disabled={pending} onClick={save}><i className="ph ph-check-circle" />{pending ? 'Menyimpan…' : 'Simpan pesanan'}</button>
              <span className="hint"><i className="ph ph-info" />{source === 'wa' ? 'Pesanan WA langsung selesai setelah dibayar.' : 'Status awal: menunggu pembayaran.'}</span>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

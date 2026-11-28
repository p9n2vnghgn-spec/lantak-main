'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { norm, tariff, type CustomerRec, type GoldType, type Product, type TxType } from '@/lib/domain';
import { rp, parseNum } from '@/lib/format';
import { matchProduct, normPhone, parseWa } from '@/lib/wa';
import { RememberBox, Suggest, useNewNames } from '@/components/master';
import ScreenshotReader from '@/components/ScreenshotReader';
import type { ReadContact } from '@/lib/contact';
import { useToast } from '@/components/ui';
import { createOrder, type NewItem } from '@/app/actions';

type Row = NewItem & { key: number; ujrohTouched: boolean };
let seq = 0;
const blank = (): Row => ({ key: ++seq, name: '', gram: 0, qty: 1, price: 0, goldType: 'ANYAR', ujroh: 0, needsSourcing: false, ujrohTouched: false });

export default function NewOrderForm({ demo, products, customers }: { demo: boolean; products: Product[]; customers: CustomerRec[] }) {
  const router = useRouter(), toast = useToast();
  const [pending, start] = useTransition();
  const [source, setSource] = useState<'manual' | 'wa'>('manual');
  const [txType, setTx] = useState<TxType>('TITIP_BELI');
  const [cust, setCust] = useState({ name: '', phone: '', address: '', postal: '', note: '' });
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [paste, setPaste] = useState('');
  const [unread, setUnread] = useState<string[]>([]);
  const [err, setErr] = useState('');
  // Customer from Data: picked from the suggestions (or matched from pasted text). The snapshot tells
  // whether the admin changed their details, so the form can offer to update Data.
  const [picked, setPicked] = useState<CustomerRec | null>(null);
  const custCard = useRef<HTMLElement>(null);
  const [hitsOpen, setHitsOpen] = useState(false);
  const [saveCust, setSaveCust] = useState(true);
  const q = norm(cust.name), digits = cust.phone.replace(/\D/g, '');
  const hits = !hitsOpen || picked ? [] : customers.filter(c => (q.length >= 2 && norm(c.name).includes(q)) || (digits.length >= 6 && (c.phone ?? '').includes(digits))).slice(0, 6);
  const byPhone = !picked && digits.length >= 9 ? customers.find(c => c.phone && normPhone(c.phone) === normPhone(cust.phone)) : undefined;
  const pickCustomer = (c: CustomerRec) => { setPicked(c); setHitsOpen(false); setSaveCust(true);
    setCust(x => ({ name: c.name, phone: c.phone ?? '', address: c.address ?? '', postal: c.postal ?? '', note: x.note })); }; // the note belongs to this order
  const changed = !!picked && (cust.name !== picked.name || cust.phone !== (picked.phone ?? '') || cust.address !== (picked.address ?? '') || cust.postal !== (picked.postal ?? ''));
  // Same name, another phone: maybe the same person with a new number, maybe not. Offer, never assume.
  const byName = !picked && !byPhoneMatch() && q.length >= 3 ? customers.find(c => norm(c.name) === q) : undefined;
  function byPhoneMatch() { return digits.length >= 9 && customers.some(c => c.phone && normPhone(c.phone) === normPhone(cust.phone)); }
  const custThing = picked ? (changed ? { kind: 'Perbarui pelanggan', name: picked.name } : null) : cust.name.trim() ? { kind: 'Pelanggan baru', name: cust.name.trim() } : null;
  const freshProducts = useNewNames(rows.map(r => r.name), products.map(p => p.name));
  const productNames = products.filter(p => p.active).map(p => p.name);
  /** A screenshot was read: a known phone number brings the saved customer; otherwise the read details fill in. */
  const fromShot = (r: ReadContact) => {
    const known = r.phone ? customers.find(c => c.phone && normPhone(c.phone) === r.phone) : undefined;
    if (known) { pickCustomer(known); setCust(c => ({ ...c, address: c.address || r.address, postal: c.postal || r.postal })); return; }
    setPicked(null);
    setCust(c => ({ name: r.name || c.name, phone: r.phone || c.phone, address: r.address || c.address, postal: r.postal || c.postal, note: c.note || r.note }));
  };
  /** Typing or picking a known product fills its gram, type and last price. */
  const setName = (key: number, name: string) => {
    const p = products.find(x => x.active && norm(x.name) === norm(name));
    setRows(rs => rs.map(r => r.key !== key ? r : auto(p ? { ...r, name, gram: p.gram, goldType: p.goldType, price: r.price || (p.lastPrice ?? 0) } : { ...r, name })));
  };

  const auto = (r: Row, tx = txType): Row => r.ujrohTouched ? r : { ...r, ujroh: r.gram > 0 ? tariff(r.goldType, r.gram, tx) ?? 0 : 0 };
  const setRow = (key: number, patch: Partial<Row>) => setRows(rs => rs.map(r => r.key === key ? auto({ ...r, ...patch }) : r));
  const setTxType = (tx: TxType) => { setTx(tx); setRows(rs => rs.map(r => auto({ ...r, ujrohTouched: false }, tx))); };
  const total = rows.reduce((s, r) => s + r.price * r.qty, 0);

  const fill = () => {
    const p = parseWa(paste);
    setSource('wa'); setUnread(p.unread);
    // A customer we already know by phone brings their saved address. A name alone is only offered (below the form).
    const known = (p.phone && customers.find(c => c.phone && normPhone(c.phone) === p.phone)) || (!p.phone && p.name && customers.find(c => norm(c.name) === norm(p.name))) || null;
    if (known) { setPicked(known); setSaveCust(true); } else setPicked(null);
    setCust(c => ({ name: p.name || known?.name || c.name, phone: p.phone || known?.phone || c.phone, address: p.address || known?.address || c.address,
      postal: p.postal || known?.postal || c.postal, note: p.note || c.note }));
    if (p.items.length) setRows(p.items.map(i => { const m = matchProduct(i.name, i.gram, products);
      return auto({ ...blank(), ...i, name: m?.name ?? i.name, goldType: m?.goldType ?? i.goldType, price: i.price || (m?.lastPrice ?? 0) }); }));
    toast(p.items.length ? `Terbaca: ${p.items.length} barang${p.name ? `, ${p.name}` : ''}. Periksa sebelum menyimpan.` : 'Barang tidak terbaca dari teks. Isi manual di bawah.', p.items.length ? 'ph-magic-wand' : 'ph-warning');
  };
  const save = () => {
    setErr('');
    start(async () => {
      const r = await createOrder({ source, txType, customer: cust, items: rows.map(r => ({ name: r.name, gram: r.gram, qty: r.qty, price: r.price, goldType: r.goldType, ujroh: r.ujroh, needsSourcing: r.needsSourcing })),
        customerId: picked?.id ?? null, saveCustomer: !!custThing && saveCust, newProducts: freshProducts.confirmed });
      if (!r.ok) { setErr(r.message); toast(r.message, 'ph-warning'); return; }
      toast('Pesanan dibuat. Menunggu pembayaran.', 'ph-check-circle', 'BUAT_PESANAN');
      router.push(`/pesanan/${r.id}`);
    });
  };

  return (
    <>
      <Link className="back" href="/pesanan"><i className="ph ph-arrow-left" />Semua pesanan</Link>
      <div className="head"><div><h1>Pesanan baru</h1></div></div>

      <div className="grid-d no-form">
        <div className="col">
          <section className="card" data-tour="paste">
            <div className="card-h"><h2>Tempel dari WhatsApp</h2></div>
            <div className="card-b nf">
              <textarea className="nf-paste" rows={6} value={paste} onChange={e => setPaste(e.target.value)}
                placeholder={'Nama: Bu Endang\nHP: 0812 3456 7890\nAlamat: Jl. Dago No. 88, Bandung\nKode pos: 40135\n- Antam 5 gr x2 @ 13.450.000'} />
              <div className="nf-row"><button className="btn btn-line" disabled={!paste.trim()} onClick={fill}><i className="ph ph-magic-wand" />Isi otomatis</button>
                <span className="hint"><i className="ph ph-shield-check" />Dibaca di aplikasi ini saja</span></div>
              {unread.length > 0 && <div className="nf-unread"><b>Tidak terbaca, isi manual bila perlu:</b>{unread.map(l => <code key={l}>{l}</code>)}</div>}
            </div>
          </section>

          <section className="card" data-tour="barang">
            <div className="card-h"><h2>Barang</h2><span className="sub">{rows.length} item</span>
              <div className="end"><div className="seg" role="group" aria-label="Jenis transaksi">
                <button className={txType === 'TITIP_BELI' ? 'on' : ''} onClick={() => setTxType('TITIP_BELI')}>Titip Beli</button>
                <button className={txType === 'TITIP_JUAL' ? 'on' : ''} onClick={() => setTxType('TITIP_JUAL')}>Titip Jual</button>
              </div></div>
            </div>
            <div className="card-b nf">
              {rows.map((r, i) => (
                <div className="nf-item" key={r.key}>
                  <label className="field wide"><span>Barang {rows.length > 1 ? i + 1 : ''}</span><Suggest value={r.name} placeholder="Ketik atau pilih dari Data" label="Barang" options={productNames} onChange={v => setName(r.key, v)} /></label>
                  <label className="field"><span>Gram</span><input inputMode="decimal" value={r.gram || ''} placeholder="5" onChange={e => setRow(r.key, { gram: parseFloat(e.target.value.replace(',', '.')) || 0 })} /></label>
                  <label className="field"><span>Jumlah</span><input inputMode="numeric" value={r.qty || ''} onChange={e => setRow(r.key, { qty: parseInt(e.target.value, 10) || 0 })} /></label>
                  <label className="field"><span>Harga / keping</span><span className="money"><em>Rp</em><input inputMode="numeric" value={r.price ? r.price.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => setRow(r.key, { price: parseNum(e.target.value) })} /></span></label>
                  <label className="field"><span>Tipe emas</span><select value={r.goldType} onChange={e => setRow(r.key, { goldType: e.target.value as GoldType })}><option value="ANYAR">Anyar</option><option value="RANDOM">Random</option></select></label>
                  <label className="field"><span>Ujroh / keping</span><span className="money"><em>Rp</em><input inputMode="numeric" value={r.ujroh ? r.ujroh.toLocaleString('id-ID') : ''} placeholder={txType === 'TITIP_JUAL' ? 'isi manual' : '0'} onChange={e => setRows(rs => rs.map(x => x.key === r.key ? { ...x, ujroh: parseNum(e.target.value), ujrohTouched: true } : x))} /></span></label>
                  {source === 'manual' && <label className="nf-check"><input type="checkbox" checked={r.needsSourcing} onChange={e => setRow(r.key, { needsSourcing: e.target.checked })} />Perlu sourcing ke supplier</label>}
                  <div className="nf-sub"><span className="nf-sub-l">Subtotal <b className="num">{rp(r.price * r.qty)}</b></span>
                    {rows.length > 1 && <button className="btn btn-ghost btn-sm" onClick={() => setRows(rs => rs.filter(x => x.key !== r.key))}><i className="ph ph-trash" />Hapus</button>}</div>
                </div>
              ))}
              <button className="btn btn-line" onClick={() => setRows(rs => [...rs, blank()])}><i className="ph ph-plus" />Tambah barang</button>
            </div>
          </section>
        </div>

        <div className="col sticky">
          <section className="card" data-tour="pelanggan" ref={custCard}>
            <div className="card-h"><h2>Pelanggan</h2>
              <div className="end"><div className="seg" role="group" aria-label="Sumber">
                <button className={source === 'manual' ? 'on' : ''} onClick={() => setSource('manual')}>Manual</button>
                <button className={source === 'wa' ? 'on' : ''} onClick={() => setSource('wa')}>WA</button>
              </div></div>
            </div>
            <div className="card-b nf">
              <ScreenshotReader onRead={fromShot} pasteTarget={custCard} />
              {picked && <div className="cust-picked"><i className="ph ph-user-check" /><span>Pelanggan lama · {picked.orders} pesanan</span>
                <button className="acc-more" onClick={() => { setPicked(null); setCust({ name: '', phone: '', address: '', postal: '', note: '' }); }}>Ganti</button></div>}
              <div className="field cust-field"><span>Nama</span>
                <input value={cust.name} placeholder="Ketik nama atau No HP pelanggan lama" onChange={e => { setCust({ ...cust, name: e.target.value }); setHitsOpen(true); }}
                  onFocus={() => setHitsOpen(true)} onBlur={() => setTimeout(() => setHitsOpen(false), 150)} autoComplete="off" aria-autocomplete="list" />
                {hits.length > 0 && <ul className="cust-hits" role="listbox">{hits.map(c => (
                  <li key={c.id} role="option" aria-selected={false}><button type="button" onMouseDown={e => e.preventDefault()} onClick={() => pickCustomer(c)}>
                    <b>{c.name}</b><span className="mono small">{c.phone ?? 'tanpa No HP'}</span><span className="small muted">{c.address ?? ''}</span></button></li>))}</ul>}
              </div>
              <label className="field"><span>No HP</span><input inputMode="tel" value={cust.phone} placeholder="08…" onChange={e => setCust({ ...cust, phone: e.target.value })} /></label>
              {byPhone && <button type="button" className="cust-phone-hit" onClick={() => pickCustomer(byPhone)}><i className="ph ph-user-circle" />No HP ini milik <b>{byPhone.name}</b>. Pakai datanya</button>}
              {byName && !byPhone && <button type="button" className="cust-phone-hit" onClick={() => { const phone = cust.phone, addr = cust.address, postal = cust.postal; pickCustomer(byName); if (phone) setCust(c => ({ ...c, phone, address: addr || c.address, postal: postal || c.postal })); }}>
                <i className="ph ph-user-circle" />Ada pelanggan lama bernama <b>{byName.name}</b>{byName.phone ? ` (${byName.phone})` : ''}. Orang yang sama?</button>}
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
              <RememberBox things={[
                ...(custThing ? [{ ...custThing, on: saveCust, toggle: () => setSaveCust(v => !v) }] : []),
                ...freshProducts.fresh.map(n => ({ kind: 'Barang baru', name: n, on: freshProducts.isOn(n), toggle: () => freshProducts.toggle(n) })),
              ]} />
              {err && <p className="nf-err" role="alert">{err}</p>}
              <button className="btn btn-primary nf-save" disabled={pending} onClick={save}><i className="ph ph-check-circle" />{pending ? 'Menyimpan…' : 'Simpan pesanan'}{demo && <span className="demo-tag" title="Mode demo: tidak benar-benar disimpan">Demo</span>}</button>
              <span className="hint"><i className="ph ph-info" />{source === 'wa' ? 'Pesanan WA langsung selesai setelah dibayar.' : 'Status awal: menunggu pembayaran.'}</span>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}

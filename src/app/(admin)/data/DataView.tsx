'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { norm, type CustomerRec, type GoldType, type Product, type Supplier } from '@/lib/domain';
import { rp, parseNum, gramTxt, when } from '@/lib/format';
import { useToast } from '@/components/ui';
import { saveCustomer, saveProduct, saveSupplier, type Result } from '@/app/actions';
import ScreenshotReader from '@/components/ScreenshotReader';

type Tab = 'barang' | 'supplier' | 'pelanggan';
const TABS: [Tab, string, string][] = [['barang', 'Barang', 'ph-coins'], ['supplier', 'Supplier', 'ph-storefront'], ['pelanggan', 'Pelanggan', 'ph-users']];

/** Products, suppliers and customers the order forms fill themselves in from. Edited here; nothing is deleted
 *  (products and suppliers are deactivated), so old orders keep their names. */
export default function DataView({ products, suppliers, customers, initialTab, demo }: { products: Product[]; suppliers: Supplier[]; customers: CustomerRec[]; initialTab: Tab; demo: boolean }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [q, setQ] = useState('');
  const pick = (t: Tab) => { setTab(t); setQ(''); const u = new URL(location.href); u.searchParams.set('tab', t); history.replaceState(null, '', u); };
  const counts: Record<Tab, number> = { barang: products.length, supplier: suppliers.length, pelanggan: customers.length };
  return (
    <>
      <div className="head"><div><h1>Data master</h1></div></div>
      <div className="ktools">
        <div className="seg" role="tablist" aria-label="Jenis data">
          {TABS.map(([k, l, ic]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => pick(k)}><i className={`ph ${ic}`} />{l}<span className="muted small"> {counts[k]}</span></button>)}
        </div>
        <label className="search"><i className="ph ph-magnifying-glass" /><input placeholder={tab === 'pelanggan' ? 'Cari nama atau No HP' : 'Cari nama'} value={q} onChange={e => setQ(e.target.value)} autoComplete="off" /></label>
      </div>
      {tab === 'barang' && <Products list={products} q={q} demo={demo} key="b" />}
      {tab === 'supplier' && <Suppliers list={suppliers} q={q} demo={demo} key="s" />}
      {tab === 'pelanggan' && <Customers list={customers} q={q} demo={demo} key="p" />}
    </>
  );
}

/** Save through a server action, toast, refresh. */
function useSave() {
  const router = useRouter(), toast = useToast();
  const [pending, start] = useTransition();
  const save = (fn: () => Promise<Result>, done: string, audit: string, after: () => void) => start(async () => {
    const r = await fn();
    if (!r.ok) { toast(r.message, 'ph-warning'); return; }
    toast(done, 'ph-check-circle', audit); after(); router.refresh();
  });
  return { pending, save };
}
const DemoTag = ({ demo }: { demo: boolean }) => demo ? <span className="demo-tag" title="Mode demo: tidak tersimpan">Demo</span> : null;

// ---------- products ----------
type PDraft = { id?: string; name: string; gram: number; goldType: GoldType; lastPrice: number; active: boolean };
function Products({ list, q, demo }: { list: Product[]; q: string; demo: boolean }) {
  const [d, setD] = useState<PDraft | null>(null);
  const { pending, save } = useSave();
  const shown = list.filter(p => !q || norm(p.name).includes(norm(q)));
  const set = (p: Partial<PDraft>) => setD(x => x && { ...x, ...p });
  const form = d && (
    <tr className="md-edit"><td colSpan={5}><div className="md-form">
      <label className="field wide"><span>Nama barang</span><input value={d.name} placeholder="Logam Mulia Antam 5 gr 2024" onChange={e => set({ name: e.target.value })} autoFocus /></label>
      <label className="field"><span>Gram</span><input inputMode="decimal" value={d.gram || ''} placeholder="5" onChange={e => set({ gram: parseFloat(e.target.value.replace(',', '.')) || 0 })} /></label>
      <label className="field"><span>Tipe emas</span><select value={d.goldType} onChange={e => set({ goldType: e.target.value as GoldType })}><option value="ANYAR">Anyar</option><option value="RANDOM">Random</option></select></label>
      <label className="field"><span>Harga terakhir / keping</span><span className="money"><em>Rp</em><input inputMode="numeric" value={d.lastPrice ? d.lastPrice.toLocaleString('id-ID') : ''} placeholder="0" onChange={e => set({ lastPrice: parseNum(e.target.value) })} /></span></label>
      {d.id && <label className="nf-check"><input type="checkbox" checked={d.active} onChange={e => set({ active: e.target.checked })} />Aktif (muncul di pilihan barang)</label>}
      <div className="md-f"><button className="btn btn-line btn-sm" onClick={() => setD(null)}>Batal</button>
        <button className="btn btn-primary btn-sm" disabled={pending || !d.name.trim() || !(d.gram > 0)} onClick={() => save(() => saveProduct({ ...d, lastPrice: d.lastPrice || null }), d.id ? 'Barang disimpan.' : 'Barang ditambahkan.', d.id ? 'UBAH_BARANG' : 'TAMBAH_BARANG', () => setD(null))}>{pending ? 'Menyimpan…' : 'Simpan'}<DemoTag demo={demo} /></button></div>
    </div></td></tr>
  );
  return (
    <div className="table-wrap md">
      <div className="md-head"><span className="muted small">Harga terakhir terisi otomatis dari pesanan terakhir; dipakai sebagai harga awal di Pesanan baru.</span>
        {!d && <button className="btn btn-line btn-sm" onClick={() => setD({ name: '', gram: 0, goldType: 'ANYAR', lastPrice: 0, active: true })}><i className="ph ph-plus" />Tambah barang</button>}</div>
      <table className="md-t">
        <thead><tr><th>Nama barang</th><th className="r">Gram</th><th>Tipe</th><th className="r">Harga terakhir</th><th /></tr></thead>
        <tbody>
          {d && !d.id && form}
          {shown.map(p => d?.id === p.id ? <FragmentRow key={p.id}>{form}</FragmentRow> : (
            <tr key={p.id} className={p.active ? '' : 'off'}>
              <td><b>{p.name}</b>{!p.active && <span className="tag md-off">nonaktif</span>}</td>
              <td className="r num">{gramTxt(p.gram)}</td><td>{p.goldType === 'ANYAR' ? 'Anyar' : 'Random'}</td>
              <td className="r num">{p.lastPrice ? rp(p.lastPrice) : '—'}</td>
              <td className="r">{!d && <button className="btn btn-ghost btn-sm" onClick={() => setD({ id: p.id, name: p.name, gram: p.gram, goldType: p.goldType, lastPrice: p.lastPrice ?? 0, active: p.active })}>Ubah</button>}</td>
            </tr>))}
          {!shown.length && !d && <tr><td colSpan={5}><div className="empty"><i className="ph ph-coins" />{q ? 'Tidak ada barang yang cocok.' : 'Belum ada barang. Barang baru juga tersimpan dari Pesanan baru.'}</div></td></tr>}
        </tbody>
      </table>
    </div>
  );
}
const FragmentRow = ({ children }: { children: React.ReactNode }) => <>{children}</>;

// ---------- suppliers ----------
type SDraft = { id?: string; name: string; phone: string; note: string; active: boolean };
function Suppliers({ list, q, demo }: { list: Supplier[]; q: string; demo: boolean }) {
  const [d, setD] = useState<SDraft | null>(null);
  const { pending, save } = useSave();
  const shown = list.filter(s => !q || norm(s.name).includes(norm(q)));
  const set = (p: Partial<SDraft>) => setD(x => x && { ...x, ...p });
  const form = d && (
    <tr className="md-edit"><td colSpan={4}><div className="md-form">
      <label className="field wide"><span>Nama supplier</span><input value={d.name} placeholder="Toko Mas Sinar" onChange={e => set({ name: e.target.value })} autoFocus /></label>
      <label className="field"><span>No HP / WA</span><input inputMode="tel" value={d.phone} onChange={e => set({ phone: e.target.value })} /></label>
      <label className="field wide"><span>Catatan</span><input value={d.note} placeholder="mis. rekening, jam buka" onChange={e => set({ note: e.target.value })} /></label>
      {d.id && <label className="nf-check"><input type="checkbox" checked={d.active} onChange={e => set({ active: e.target.checked })} />Aktif (muncul di pilihan supplier)</label>}
      <div className="md-f"><button className="btn btn-line btn-sm" onClick={() => setD(null)}>Batal</button>
        <button className="btn btn-primary btn-sm" disabled={pending || !d.name.trim()} onClick={() => save(() => saveSupplier(d), d.id ? 'Supplier disimpan.' : 'Supplier ditambahkan.', d.id ? 'UBAH_SUPPLIER' : 'TAMBAH_SUPPLIER', () => setD(null))}>{pending ? 'Menyimpan…' : 'Simpan'}<DemoTag demo={demo} /></button></div>
    </div></td></tr>
  );
  return (
    <div className="table-wrap md">
      <div className="md-head"><span className="muted small">Supplier baru juga bisa disimpan langsung saat mencatat pembelian.</span>
        {!d && <button className="btn btn-line btn-sm" onClick={() => setD({ name: '', phone: '', note: '', active: true })}><i className="ph ph-plus" />Tambah supplier</button>}</div>
      <table className="md-t">
        <thead><tr><th>Nama</th><th>No HP / WA</th><th>Catatan</th><th /></tr></thead>
        <tbody>
          {d && !d.id && form}
          {shown.map(s => d?.id === s.id ? <FragmentRow key={s.id}>{form}</FragmentRow> : (
            <tr key={s.id} className={s.active ? '' : 'off'}>
              <td><b>{s.name}</b>{!s.active && <span className="tag md-off">nonaktif</span>}</td><td className="mono small">{s.phone ?? '—'}</td><td className="muted small">{s.note ?? ''}</td>
              <td className="r">{!d && <button className="btn btn-ghost btn-sm" onClick={() => setD({ id: s.id, name: s.name, phone: s.phone ?? '', note: s.note ?? '', active: s.active })}>Ubah</button>}</td>
            </tr>))}
          {!shown.length && !d && <tr><td colSpan={4}><div className="empty"><i className="ph ph-storefront" />{q ? 'Tidak ada supplier yang cocok.' : 'Belum ada supplier.'}</div></td></tr>}
        </tbody>
      </table>
    </div>
  );
}

// ---------- customers ----------
type CDraft = { id?: string; name: string; phone: string; address: string; postal: string; note: string };
function Customers({ list, q, demo }: { list: CustomerRec[]; q: string; demo: boolean }) {
  const [d, setD] = useState<CDraft | null>(null);
  const [limit, setLimit] = useState(50);
  const { pending, save } = useSave();
  const t = norm(q), digits = q.replace(/\D/g, '');
  const shown = list.filter(c => !q || norm(c.name).includes(t) || (!!digits && (c.phone ?? '').includes(digits)));
  const set = (p: Partial<CDraft>) => setD(x => x && { ...x, ...p });
  const form = d && (
    <tr className="md-edit"><td colSpan={5}><div className="md-form">
      <div className="md-shot"><ScreenshotReader onRead={r => set({ name: r.name || d.name, phone: r.phone || d.phone, address: r.address || d.address, postal: r.postal || d.postal })} /></div>
      <label className="field wide"><span>Nama</span><input value={d.name} onChange={e => set({ name: e.target.value })} autoFocus /></label>
      <label className="field"><span>No HP</span><input inputMode="tel" value={d.phone} placeholder="08…" onChange={e => set({ phone: e.target.value })} /></label>
      <label className="field"><span>Kode pos</span><input inputMode="numeric" maxLength={5} value={d.postal} onChange={e => set({ postal: e.target.value.replace(/\D/g, '') })} /></label>
      <label className="field wide"><span>Alamat</span><input value={d.address} onChange={e => set({ address: e.target.value })} /></label>
      <label className="field wide"><span>Catatan</span><input value={d.note} onChange={e => set({ note: e.target.value })} /></label>
      <div className="md-f"><button className="btn btn-line btn-sm" onClick={() => setD(null)}>Batal</button>
        <button className="btn btn-primary btn-sm" disabled={pending || !d.name.trim()} onClick={() => save(() => saveCustomer(d), d.id ? 'Pelanggan disimpan.' : 'Pelanggan ditambahkan.', d.id ? 'UBAH_PELANGGAN' : 'TAMBAH_PELANGGAN', () => setD(null))}>{pending ? 'Menyimpan…' : 'Simpan'}<DemoTag demo={demo} /></button></div>
    </div></td></tr>
  );
  return (
    <div className="table-wrap md">
      <div className="md-head"><span className="muted small">Data di pesanan lama tidak ikut berubah; perubahan dipakai untuk pesanan berikutnya.</span>
        {!d && <button className="btn btn-line btn-sm" onClick={() => setD({ name: '', phone: '', address: '', postal: '', note: '' })}><i className="ph ph-plus" />Tambah pelanggan</button>}</div>
      <table className="md-t">
        <thead><tr><th>Nama</th><th>No HP</th><th>Alamat</th><th className="r">Pesanan</th><th /></tr></thead>
        <tbody>
          {d && !d.id && form}
          {shown.slice(0, limit).map(c => d?.id === c.id ? <FragmentRow key={c.id}>{form}</FragmentRow> : (
            <tr key={c.id}>
              <td><b>{c.name}</b>{c.lastAt && <div className="small muted">terakhir {when(c.lastAt)}</div>}</td>
              <td className="mono small">{c.phone ?? '—'}</td>
              <td className="small md-addr">{[c.address, c.postal].filter(Boolean).join(' ') || <span className="muted">—</span>}</td>
              <td className="r num">{c.orders}</td>
              <td className="r">{!d && <button className="btn btn-ghost btn-sm" onClick={() => setD({ id: c.id, name: c.name, phone: c.phone ?? '', address: c.address ?? '', postal: c.postal ?? '', note: c.note ?? '' })}>Ubah</button>}</td>
            </tr>))}
          {!shown.length && !d && <tr><td colSpan={5}><div className="empty"><i className="ph ph-users" />{q ? 'Tidak ada pelanggan yang cocok.' : 'Belum ada pelanggan.'}</div></td></tr>}
        </tbody>
      </table>
      {shown.length > limit && <button className="more-big" onClick={() => setLimit(limit + 50)}><i className="ph ph-caret-right rot" aria-hidden="true" />Tampilkan {Math.min(50, shown.length - limit)} pelanggan berikutnya<span className="muted">{limit} dari {shown.length}</span></button>}
    </div>
  );
}

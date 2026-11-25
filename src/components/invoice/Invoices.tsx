// The two documents generated from one order (PRD section 5). Customer invoice never shows supplier prices;
// the tax invoice shows real cost, selling price and profit per gram size. Rendered off-screen at A4 width.
import { modalBreakdown, type Order, type Shop } from '@/lib/domain';
import { rp, gramTxt } from '@/lib/format';

const dateLong = (t: number) => new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
const waTxt = (n: string) => n ? '+' + n.replace(/^0/, '62') : '';

function Kop({ shop, title, code, at }: { shop: Shop; title: string; code: string; at: number }) {
  const addr = [shop.senderAddress, shop.senderPostal].filter(Boolean).join(' ');
  return (
    <header className="inv-kop">
      <div>
        <div className="inv-brand">{shop.brand}</div>
        <div className="inv-tag">Jasa titip logam mulia</div>
        {addr && <div className="inv-addr">{addr}</div>}
        {shop.whatsapp && <div className="inv-addr">WhatsApp {waTxt(shop.whatsapp)}</div>}
      </div>
      <div className="inv-meta">
        <div className="inv-title">{title}</div>
        <dl><dt>No Nota</dt><dd className="mono">{code}</dd><dt>Tanggal</dt><dd>{dateLong(at)}</dd></dl>
      </div>
    </header>
  );
}

export function CustomerInvoice({ o, shop }: { o: Order; shop: Shop }) {
  const at = o.paidAt ?? o.createdAt;
  return (
    <article className="inv">
      <Kop shop={shop} title="Invoice Jasa Titip Logam Mulia" code={o.code} at={at} />
      <section className="inv-who">
        <div><span>Pelanggan</span><b>{o.customer.name}</b></div>
        <div><span>No HP</span><b className="mono">{o.customer.phone}</b></div>
        <div><span>Jenis transaksi</span><b>{o.txType === 'TITIP_BELI' ? 'Titip Beli' : 'Titip Jual'}</b></div>
      </section>
      <table className="inv-t">
        <thead><tr><th>Barang</th><th>Gramasi</th><th>Tipe</th><th className="r">Jml</th><th className="r">Harga emas dasar</th><th className="r">Biaya jasa titip</th><th className="r">Subtotal</th></tr></thead>
        <tbody>{o.items.map(i => (
          <tr key={i.id}><td>{i.name}</td><td>{gramTxt(i.gram)}</td><td>{i.goldType === 'ANYAR' ? 'Anyar' : 'Random'}</td><td className="r">{i.qty}</td>
            <td className="r num">{rp(i.price - i.ujroh)}</td><td className="r num">{rp(i.ujroh)}</td><td className="r num">{rp(i.price * i.qty)}</td></tr>
        ))}</tbody>
      </table>
      <section className="inv-total">
        <div className="inv-stamp" aria-label="Lunas">LUNAS<small>{dateLong(at)}</small></div>
        <div className="inv-sum"><span>Total transfer</span><b className="num">{rp(o.total)}</b></div>
      </section>
      <section className="inv-notes">
        <b>Keterangan penting</b>
        <ol>
          <li>Harga dikunci saat pesanan dibuat dan tidak berubah setelah pembayaran.</li>
          <li>Biaya jasa titip (ujroh) adalah upah layanan pembelian dan pengiriman, sudah termasuk dalam subtotal.</li>
          <li>Simpan invoice ini sebagai bukti transaksi. Harga emas dasar mengikuti harga pasar pada hari pemesanan.</li>
        </ol>
      </section>
      <footer className="inv-sign"><div><span>Hormat kami,</span><b>{shop.senderName || shop.brand}</b><i>{shop.brand}</i></div></footer>
    </article>
  );
}

export function TaxInvoice({ o, shop }: { o: Order; shop: Shop }) {
  const at = o.paidAt ?? o.createdAt;
  const mb = modalBreakdown(o);
  const rows = o.items.map(i => { const modal = mb[i.id].modal, unit = Math.round(modal / i.qty); return { i, modal, unit, mode: mb[i.id].mode }; });
  const modalTotal = rows.reduce((s, r) => s + r.modal, 0);
  const suppliers = [...new Set(o.purchases.map(p => p.supplier))];
  const modes = new Set(rows.map(r => r.mode));
  return (
    <article className="inv">
      <Kop shop={shop} title="Rincian Transaksi Jasa Titip" code={o.code} at={at} />
      <section className="inv-who">
        <div><span>Pelanggan</span><b>{o.customer.name}</b></div>
        <div><span>No HP</span><b className="mono">{o.customer.phone}</b></div>
        <div><span>Pemasok</span><b>{suppliers.join(', ') || 'Belum tercatat'}</b></div>
      </section>
      <table className="inv-t inv-tax">
        <thead><tr><th>Gramasi</th><th></th><th className="r">Modal riil</th><th className="r">Harga jual</th><th className="r">Keuntungan</th></tr></thead>
        {rows.map(({ i, modal, unit, mode }) => (
          <tbody key={i.id}>
            <tr className="g"><td rowSpan={2}><b>{gramTxt(i.gram)}</b><span>{i.name}{mode !== 'riil' ? ` · modal ${mode}` : ''}</span></td>
              <td>Satuan</td><td className="r num">{rp(unit)}</td><td className="r num">{rp(i.price)}</td><td className="r num">{rp(i.price - unit)}</td></tr>
            <tr className="s"><td>× {i.qty} keping</td><td className="r num">{rp(modal)}</td><td className="r num">{rp(i.price * i.qty)}</td><td className="r num">{rp(i.price * i.qty - modal)}</td></tr>
          </tbody>
        ))}
        <tfoot><tr><td colSpan={2}>Total</td><td className="r num">{rp(modalTotal)}</td><td className="r num">{rp(o.total)}</td><td className="r num">{rp(o.total - modalTotal)}</td></tr></tfoot>
      </table>
      <section className="inv-fin">
        <b>Rincian keuangan</b>
        <dl>
          <dt>Harga beli dari pemasok</dt><dd className="num">{rp(modalTotal)}</dd>
          <dt>Ujroh (pendapatan jasa)</dt><dd className="num">{rp(o.total - modalTotal)}</dd>
          <dt className="big">Total dibayar pelanggan</dt><dd className="num big">{rp(o.total)}</dd>
        </dl>
      </section>
      <section className="inv-notes">
        <b>Keterangan model usaha</b>
        <p>{shop.brand} menjalankan jasa titip pembelian logam mulia. Pelanggan membayar harga barang beserta biaya jasa; harga barang diteruskan ke pemasok, dan yang menjadi pendapatan usaha hanya ujroh (selisih antara yang dibayar pelanggan dan harga beli dari pemasok).</p>
        {modes.has('dialokasikan') && <p>Modal &quot;dialokasikan&quot;: pembelian tercatat untuk beberapa barang sekaligus, dibagi proporsional terhadap nilai jual.</p>}
        {modes.has('estimasi') && <p>Modal &quot;estimasi&quot;: harga beli belum tercatat, diperkirakan dari total dikurangi ujroh tarif.</p>}
      </section>
    </article>
  );
}

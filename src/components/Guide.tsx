'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { TOUR_EVENT } from '@/lib/onboard';
import { PAGE_TITLE, pageOf } from './tours';

// The guide card. Loaded with next/dynamic the first time someone opens it, so it adds nothing to normal pages.
// Every entry carries a small live-styled sketch built from the app's own classes, so it reads like the real screen.

type Item = { t: string; d: string; v: ReactNode };
type Section = { id: string; title: string; icon: string; items: Item[] };

const STEPS = ['Menunggu', 'Dibayar', 'Sourcing', 'Dibeli', 'Tiba', 'Dikirim', 'Selesai'];
function Track({ at, red }: { at: number; red?: boolean }) {
  return (
    <div className="gv-track" aria-hidden="true">
      {STEPS.map((s, i) => <span key={s} className={i < at ? 'done' : i === at ? (red ? 'now red' : 'now') : ''}><i /><b>{s}</b></span>)}
    </div>
  );
}
const Money = ({ v, cls }: { v: string; cls?: string }) => <span className={`gv-money num ${cls ?? ''}`}>{v}</span>;
// A tiny window: page icon and name on top, a hint of what the page shows below.
function Screen({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="gv-screen" aria-hidden="true">
      <div className="gv-screen-top"><i className={`ph ${icon}`} /><b>{title}</b></div>
      <div className="gv-screen-body">{children}</div>
    </div>
  );
}

const SECTIONS: Section[] = [
  { id: 'halaman', title: 'Halaman', icon: 'ph-squares-four', items: [
    { t: 'Dashboard', d: 'Ringkasan bisnis: saldo kas, laba dan omzet bulan ini dibanding bulan lalu, pesanan yang perlu ditindak, arus kas harian, dan aktivitas terakhir. Buka ini dulu setiap pagi.',
      v: <Screen icon="ph-house" title="Dashboard"><div className="gv-row"><span>Saldo</span><Money v="Rp3,32 M" /><span className="delta gain">↑ 13%</span></div></Screen> },
    { t: 'Pesanan', d: 'Daftar semua pesanan. Filter per status, cari kode, nama, atau No HP, konfirmasi bayar langsung dari baris, dan unduh invoice semua pesanan yang dibayar hari ini.',
      v: <Screen icon="ph-receipt" title="Pesanan"><div className="gv-row"><span className="mono">EMS-2611-04</span><span className="pill t-amber">Menunggu</span><span className="btn btn-primary btn-sm"><i className="ph ph-check-circle" />Konfirmasi</span></div></Screen> },
    { t: 'Pesanan baru', d: 'Mencatat pesanan dari WhatsApp atau input manual. Tempel teks chat, tekan Isi otomatis, cek item dan subtotal, lalu Simpan. Pesanan masuk dengan status Menunggu pembayaran.',
      v: <Screen icon="ph-plus" title="Pesanan baru"><div className="gv-row"><span className="btn btn-line btn-sm"><i className="ph ph-magic-wand" />Isi otomatis</span><span>Subtotal</span><Money v="Rp26,9 jt" /></div></Screen> },
    { t: 'Detail pesanan', d: 'Buka dengan menekan kode pesanan. Di sini status dimajukan satu per satu, bukti transfer diunggah, pembelian supplier dan pengiriman dicatat, invoice diunduh, dan pesanan dibatalkan.',
      v: <Screen icon="ph-file-text" title="EMS-2611-04"><Track at={3} /></Screen> },
    { t: 'Impor perincian', d: 'Tempel perincian order harian dari WhatsApp. Lantak membaca supplier (🌼), pelanggan (-), dan Pass, memasangkan stok dengan pesanan, lalu membuat semua pesanan dan pembeliannya sekaligus setelah Anda periksa.',
      v: <Screen icon="ph-download-simple" title="Impor perincian"><div className="gv-row"><span>12 pesanan</span><span className="gv-arrow">→</span><span>laba</span><Money v="+Rp1,17 jt" cls="gain" /></div></Screen> },
    { t: 'Pembelian', d: 'Semua pembelian ke supplier: total per supplier, pembelian yang belum ada bukti transfernya, dan pesanan dibayar yang belum dicatat pembeliannya.',
      v: <Screen icon="ph-storefront" title="Pembelian"><div className="gv-row"><span>Toko Mas Sinar</span><Money v="Rp24,1 jt" /><span className="loss gv-small">2 tanpa bukti</span></div></Screen> },
    { t: 'Data master', d: 'Barang, supplier, dan pelanggan yang tersimpan. Pesanan baru mengisi dirinya dari sini: ketik nama pelanggan lama, alamatnya ikut terisi. Data baru ditawarkan untuk disimpan sebelum pesanan disimpan.',
      v: <Screen icon="ph-address-book" title="Data master"><div className="gv-row"><span className="chip on">Barang</span><span className="chip">Supplier</span><span className="chip">Pelanggan</span></div></Screen> },
    { t: 'Buku Kas', d: 'Semua uang masuk dan keluar per hari, saldo per rekening, dan tutup hari. Hampir semua entri tercatat otomatis dari pesanan. Entri manual, pindah dana, biaya bank, dan refund dicatat lewat tombol di atas tabel. Bisa diekspor ke CSV.',
      v: <Screen icon="ph-wallet" title="Buku Kas"><div className="gv-row"><Money v="+Rp39,2 jt" cls="in-t" /><Money v="−Rp24,1 jt" cls="out-t" /></div></Screen> },
    { t: 'Laporan Laba', d: 'Laba per pesanan: harga jual, pembelian supplier, dan laba bersih. Chip Perlu dilengkapi menyaring pesanan yang belum punya data pembelian. Bisa diekspor ke CSV.',
      v: <Screen icon="ph-chart-line-up" title="Laporan Laba"><div className="gv-row"><span>Laba</span><Money v="+Rp155 rb" cls="gain" /><span className="chip fix-chip"><i className="ph ph-warning" />Perlu dilengkapi</span></div></Screen> },
    { t: 'Pembukuan Pajak', d: 'Ujroh per bulan sepanjang tahun, sisa jatah Rp500 jt bebas PPh Final, dan pajak yang harus disetor. Ganti tahun dengan tombol di kanan atas. Unduh Excel untuk pelaporan.',
      v: <Screen icon="ph-bank" title="Pembukuan Pajak"><div className="gv-col"><div className="usage"><span style={{ width: '68%' }} /></div><span className="gv-small muted">68% jatah terpakai</span></div></Screen> },
    { t: 'Pengaturan', d: 'Rekening bisnis dan saldo awalnya, kop invoice (nama merek, WhatsApp, alamat, penanda tangan), tenggat sourcing, selisih beli-balik per gram, tampilan terang atau gelap, dan Catatan error (kesalahan yang terjadi di web, disimpan 90 hari). Tombol Simpan muncul setelah ada perubahan.',
      v: <Screen icon="ph-gear-six" title="Pengaturan"><div className="gv-row"><span>Tenggat sourcing</span><span className="gv-fake-input num">24 jam</span></div></Screen> },
  ]},
  { id: 'alur', title: 'Alur pesanan', icon: 'ph-receipt', items: [
    { t: 'Menunggu pembayaran', d: 'Pesanan baru selalu mulai di sini. Total dikunci saat disimpan, jadi cek ulang sebelum menekan Simpan.', v: <Track at={0} red /> },
    { t: 'Dibayar', d: 'Tekan Konfirmasi bayar, lalu pilih foto bukti transfer atau Bukti menyusul. Kas masuk tercatat otomatis.',
      v: <div className="gv-row"><span className="btn btn-primary btn-sm"><i className="ph ph-check-circle" />Konfirmasi bayar</span><span className="gv-arrow">→</span><Money v="+Rp39,2 jt" cls="in-t" /></div> },
    { t: 'Sourcing', d: 'Untuk barang yang dicari ke supplier. Tenggat mulai berjalan (default 24 jam, atur di Pengaturan). Lewat tenggat: pertimbangkan refund.',
      v: <div className="gv-col"><Track at={2} /><div className="dl"><i className="ph ph-hourglass-medium" />Tenggat 5 jam lagi</div></div> },
    { t: 'Dibeli → Tiba di kantor', d: 'Catat pembelian ke supplier. Kas keluar tercatat otomatis dan laba langsung terhitung. Barang ready stock dan pesanan WA juga bisa dicatat pembeliannya lewat tombol Catat pembelian di detail pesanan.',
      v: <div className="gv-row"><span className="tag">Toko Mas Sinar</span><Money v="−Rp24,1 jt" cls="out-t" /><span className="gv-arrow">→</span><span>laba</span><Money v="+Rp155 rb" cls="gain" /></div> },
    { t: 'Dikirim → Selesai', d: 'Isi kurir dan resi saat mengirim. Ongkir dibayar pelanggan langsung ke kurir: boleh dicatat sebagai info, tetapi tidak mengurangi kas dan laba.', v: <div className="gv-col"><Track at={5} /><div className="gv-row"><span>Ongkir</span><Money v="Rp40 rb" /><span className="muted gv-small">dibayar pelanggan</span></div></div> },
    { t: 'Batal', d: 'Alasan wajib diisi. Kalau sudah dibayar, centang refund agar uangnya keluar dari Buku Kas.',
      v: <label className="gv-row gv-check"><span className="gv-box"><i className="ph ph-check" /></span>Catat refund ke Buku Kas</label> },
  ]},
  { id: 'aturan', title: 'Aturan sistem', icon: 'ph-lock-simple', items: [
    { t: 'Kas tidak bisa diedit atau dihapus', d: 'Salah catat? Buat entri baru sebagai koreksi. Pengembalian dana pakai tombol Catat refund di Buku Kas.',
      v: <div className="gv-ledger"><span>12.31</span><span>Pembelian Supplier</span><Money v="−Rp2.481.000" cls="out-t" /><i className="ph ph-lock-simple" /></div> },
    { t: 'Setiap langkah bisa diurungkan 6 detik', d: 'Setelah menekan langkah berikutnya, tombol Urungkan muncul sebentar di bawah layar.',
      v: <div className="gv-toast"><span>Status jadi Dikirim</span><b>Urungkan</b><i className="gv-timer" /></div> },
    { t: 'Setiap uang punya rekening', d: 'Pembayaran, pembelian, dan entri manual mencatat rekeningnya. Satu transaksi boleh dibagi ke beberapa rekening, asal jumlahnya pas dengan totalnya. Refund keluar dari rekening yang sama dengan pembayarannya.',
      v: <div className="gv-row"><span className="acc-tag"><i className="ph ph-bank" />BCA <b className="num">Rp24 jt</b></span><span className="gv-arrow">+</span><span className="acc-tag"><i className="ph ph-bank" />Mandiri <b className="num">Rp15,2 jt</b></span></div> },
    { t: 'Pindah dana bukan pemasukan', d: 'Memindahkan uang antar rekening sendiri dicatat sebagai Pindah dana: saldo tiap rekening berubah, tetapi total masuk, keluar, laba, dan pajak tidak.',
      v: <div className="gv-row"><span className="acc-tag"><i className="ph ph-bank" />BCA</span><span className="gv-arrow">→</span><span className="acc-tag"><i className="ph ph-bank" />Mandiri</span><Money v="Rp150 jt" /></div> },
    { t: 'Tutup hari', d: 'Di Buku Kas, ketik saldo m-banking setiap rekening di akhir hari. Cocok berarti semua tercatat; selisih berarti ada uang yang belum dicatat atau salah rekening.',
      v: <div className="gv-row"><span>BCA</span><Money v="Rp418.240.000" /><span className="gain gv-small">Cocok</span></div> },
    { t: 'Semua perubahan tercatat', d: 'Konfirmasi bayar, entri kas manual, dan perubahan Pengaturan masuk audit atas nama admin yang login.',
      v: <div className="gv-log"><span className="mono">10.42</span><span>VERIFIKASI_PEMBAYARAN</span><span className="muted">admin@lantak</span></div> },
    { t: 'Saldo berjalan tidak ikut filter', d: 'Saldo selalu dihitung dari seluruh entri, walau tabel sedang difilter.',
      v: <div className="gv-row"><span className="chip on">7 hari</span><span className="gv-arrow">≠</span><span>Saldo</span><Money v="Rp3,32 M" /></div> },
  ]},
  { id: 'warna', title: 'Arti warna', icon: 'ph-palette', items: [
    { t: 'Hijau terang', d: 'Laba, atau naik dibanding bulan lalu.', v: <div className="gv-row"><Money v="+Rp45,3 jt" cls="gain" /><span className="delta gain">↑ 13%</span></div> },
    { t: 'Merah terang', d: 'Rugi, saldo minus, lewat tenggat, atau perlu ditindak (menunggu bayar, pajak harus disetor).', v: <div className="gv-row"><Money v="−Rp1,2 jt" cls="loss" /><span className="loss gv-small">lewat 6 hari</span></div> },
    { t: 'Hijau tua dan merah bata', d: 'Arus kas biasa di Buku Kas: uang masuk dan keluar. Bukan tanda masalah.', v: <div className="gv-row"><Money v="+Rp2.515.000" cls="in-t" /><Money v="−Rp39.000" cls="out-t" /></div> },
    { t: 'Hitam', d: 'Nilai transaksi: total pesanan, harga jual, modal. Bukan laba atau rugi.', v: <div className="gv-row"><Money v="Rp338.340.000" /></div> },
  ]},
  { id: 'istilah', title: 'Istilah', icon: 'ph-book-open', items: [
    { t: 'Ujroh', d: 'Upah jasa titip. Di invoice: tarif per keping. Di Pajak: keuntungan riil (total pesanan − harga beli supplier).',
      v: <div className="gv-formula"><Money v="Rp13.450.000" /><span>−</span><Money v="Rp13.400.000" /><span>=</span><Money v="Rp50.000" cls="gain" /></div> },
    { t: 'Titip Beli dan Titip Jual', d: 'Titip Beli: pelanggan membeli emas lewat kita, ujroh terisi dari tarif. Titip Jual: pelanggan menjual, ujroh diisi manual.',
      v: <div className="seg"><button className="on" tabIndex={-1}>Titip Beli</button><button tabIndex={-1}>Titip Jual</button></div> },
    { t: 'Laba bersih', d: 'Jual − pembelian supplier. Ongkir ditanggung pelanggan, jadi tidak ikut dikurangkan. Pesanan tanpa data pembelian dihitung 0 dan ditandai Perlu dilengkapi.',
      v: <div className="gv-row"><span className="chip fix-chip"><i className="ph ph-warning" />Perlu dilengkapi <span className="c">1</span></span></div> },
    { t: 'Batas Rp500 jt', d: 'Ujroh kumulatif setahun di bawah Rp500 jt bebas PPh Final. Di atasnya, 0,5% per bulan.',
      v: <div className="gv-col"><div className="usage"><span style={{ width: '68%' }} /></div><span className="gv-small muted">68% jatah terpakai</span></div> },
  ]},
  { id: 'tips', title: 'Tips cepat', icon: 'ph-lightning', items: [
    { t: 'Tekan /', d: 'Langsung ke kotak cari: kode pesanan, nama, atau No HP. Tekan ? untuk membuka panduan ini.',
      v: <div className="gv-row"><kbd className="gv-kbd">/</kbd><span className="gv-fake-search"><i className="ph ph-magnifying-glass" />EMS-2611…</span></div> },
    { t: 'Isi pelanggan dari screenshot', d: 'Di Pesanan baru atau Data master, pilih screenshot info kontak WhatsApp atau chat berisi data pelanggan. Nama, No HP, alamat, dan kode pos terbaca otomatis di perangkat Anda; gambarnya tidak dikirim ke mana pun. Selalu periksa hasilnya sebelum menyimpan.',
      v: <div className="gv-row"><span className="btn btn-line btn-sm">Pilih screenshot</span><span className="gv-arrow">→</span><span>Bu Endang · 0812…</span></div> },
    { t: 'Tempel teks WhatsApp', d: 'Di Pesanan baru, tempel teks dengan format seperti di samping, lalu tekan Isi otomatis.',
      v: <pre className="gv-wa">{'Nama: Bu Endang\nHP: 0812 3456 7890\n- Antam 5 gr x2 @ 13.450.000'}</pre> },
    { t: 'Arahkan ke ⓘ', d: 'Ikon kecil di samping label menjelaskan cara angka itu dihitung.',
      v: <div className="gv-row"><span>Saldo berjalan</span><span className="info gv-info-demo"><i className="ph ph-info" /><span className="info-pop">Dihitung dari semua entri.</span></span></div> },
    { t: 'Invoice massal', d: 'Di Pesanan, tombol Invoice pelanggan atau pajak hari ini mengunduh semua pesanan dibayar hari ini dalam satu ZIP.',
      v: <div className="gv-row"><span className="btn btn-line btn-sm"><i className="ph ph-file-zip" />Invoice pelanggan hari ini</span></div> },
    { t: 'Tur tiap halaman', d: 'Setiap halaman punya tur singkat yang muncul saat pertama dibuka. Ulangi kapan saja dengan tombol Tur halaman ini di bawah panduan.',
      v: <div className="gv-row"><span className="btn btn-ghost btn-sm">Tur halaman ini</span><span className="btn btn-ghost btn-sm">Tur menu</span></div> },
    { t: 'Pasang di layar utama HP', d: 'Android (Chrome): menu ⋮ → Instal aplikasi. iPhone (Safari): tombol Bagikan → Tambah ke Layar Utama. Lantak lalu terbuka layar penuh seperti aplikasi.',
      v: <div className="gv-row"><span className="gv-app"><span className="gv-app-ic"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M3.5 17 7 8.5h10l3.5 8.5h-17Z" fill="var(--c-F6D365)" /></svg></span>Lantak</span></div> },
    { t: 'Mode gelap', d: 'Tombol di sidebar, atau Pengaturan → Tampilan untuk mengikuti sistem.',
      v: <div className="gv-row gv-themes"><span className="gv-sw light">Aa</span><span className="gv-sw dark">Aa</span></div> },
  ]},
];

export default function Guide({ start, onClose }: { start?: string; onClose: () => void }) {
  const first = Math.max(0, SECTIONS.findIndex(s => s.id === start));
  const [i, setI] = useState(first);
  const [dir, setDir] = useState(1);
  const [closing, setClosing] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const go = (n: number) => { if (n < 0 || n >= SECTIONS.length || n === i) return; setDir(n > i ? 1 : -1); setI(n); body.current?.scrollTo({ top: 0 }); };
  const page = pageOf(usePathname());
  const tour = (kind: 'page' | 'intro') => { close(); setTimeout(() => dispatchEvent(new CustomEvent(TOUR_EVENT, { detail: kind })), 260); };
  const close = () => { setClosing(true); setTimeout(onClose, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220); };

  useEffect(() => { card.current?.focus(); }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight' && !(e.target instanceof HTMLInputElement)) go(i + 1);
      else if (e.key === 'ArrowLeft' && !(e.target instanceof HTMLInputElement)) go(i - 1);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  });

  const s = SECTIONS[i];
  return (
    <div className={`guide-scrim ${closing ? 'out' : ''}`} onMouseDown={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="guide-card" role="dialog" aria-modal="true" aria-labelledby="guide-h" ref={card} tabIndex={-1}>
        <header className="guide-top">
          <h2 id="guide-h"><i className="ph ph-question" />Panduan</h2>
          <button className="guide-x" onClick={close} aria-label="Tutup panduan"><i className="ph ph-x" /></button>
        </header>
        <nav className="guide-tabs" role="tablist" aria-label="Bagian panduan">
          {SECTIONS.map((x, n) => (
            <button key={x.id} role="tab" aria-selected={n === i} className={n === i ? 'on' : ''} onClick={() => go(n)}>
              <i className={`ph ${x.icon}`} /><span>{x.title}</span><em className="num">{x.items.length}</em>
            </button>
          ))}
        </nav>
        <div className="guide-body" ref={body}>
          <div className="guide-pane" key={s.id} style={{ '--dir': dir } as React.CSSProperties} role="tabpanel" aria-label={s.title}>
            <h3>{s.title}</h3>
            {s.items.map((it, n) => (
              <article className="guide-item" key={it.t} style={{ '--i': n } as React.CSSProperties}>
                <div className="gi-text"><h4>{it.t}</h4><p>{it.d}</p></div>
                <div className="gi-visual">{it.v}</div>
              </article>
            ))}
          </div>
        </div>
        <footer className="guide-foot">
          <span className="guide-tours">
            {page && <button className="btn btn-ghost btn-sm" onClick={() => tour('page')} title={`Tur ${PAGE_TITLE[page]}`}>Tur halaman ini</button>}
            <button className="btn btn-ghost btn-sm" onClick={() => tour('intro')}>Tur menu</button>
          </span>
          <span className="guide-dots" aria-hidden="true">{SECTIONS.map((x, n) => <i key={x.id} className={n === i ? 'on' : ''} />)}</span>
          <button className="btn btn-line btn-sm" disabled={i === 0} onClick={() => go(i - 1)} aria-label="Bagian sebelumnya"><i className="ph ph-caret-left" /></button>
          <button className="btn btn-primary btn-sm" onClick={() => (i === SECTIONS.length - 1 ? close() : go(i + 1))}>
            {i === SECTIONS.length - 1 ? 'Selesai' : <>{SECTIONS[i + 1].title}<i className="ph ph-caret-right" /></>}
          </button>
        </footer>
      </div>
    </div>
  );
}

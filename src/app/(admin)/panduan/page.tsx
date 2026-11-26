import type { Metadata } from 'next';
import Link from 'next/link';
import ReplayTour from './ReplayTour';

export const metadata: Metadata = { title: 'Panduan' };

// Static page: no data, no client state except the replay button. Every rule, tip and term in one place,
// so the working pages can stay free of footnotes and notices.
const SECTIONS = [
  { id: 'alur', title: 'Alur pesanan', items: [
    ['Menunggu pembayaran', 'Pesanan baru selalu mulai di sini. Total dikunci saat disimpan, jadi cek ulang sebelum menekan Simpan.'],
    ['Dibayar', 'Tekan Konfirmasi bayar, lalu pilih foto bukti transfer atau Bukti menyusul. Kas masuk tercatat otomatis.'],
    ['Sourcing', 'Untuk barang yang perlu dicari ke supplier. Tenggat mulai berjalan (default 24 jam, atur di Pengaturan). Lewat tenggat: pertimbangkan refund.'],
    ['Dibeli → Tiba di kantor', 'Catat pembelian ke supplier; kas keluar tercatat otomatis dan margin langsung terhitung.'],
    ['Dikirim → Selesai', 'Isi ongkir saat mengirim; ongkir juga tercatat sebagai kas keluar.'],
    ['Batal', 'Alasan wajib diisi. Kalau sudah dibayar, centang refund agar uangnya keluar dari Buku Kas.'],
  ]},
  { id: 'aturan', title: 'Aturan yang dijaga sistem', items: [
    ['Kas tidak bisa diedit atau dihapus', 'Salah catat? Buat entri baru sebagai koreksi. Pengembalian dana pakai tombol Catat refund di Buku Kas.'],
    ['Setiap langkah bisa dibatalkan 6 detik', 'Setelah menekan langkah berikutnya, tombol Urungkan muncul sebentar di bawah layar.'],
    ['Semua perubahan tercatat', 'Konfirmasi bayar, entri kas manual, dan perubahan Pengaturan masuk audit atas nama admin yang login.'],
    ['Saldo berjalan tidak ikut filter', 'Saldo selalu dihitung dari seluruh entri, walau tabel sedang difilter.'],
  ]},
  { id: 'warna', title: 'Arti warna', items: [
    ['Hijau terang', 'Untung atau naik dibanding bulan lalu.'],
    ['Merah terang', 'Rugi, saldo minus, lewat tenggat, atau perlu ditindak (menunggu bayar, pajak harus disetor).'],
    ['Hijau tua / merah bata', 'Arus kas biasa di Buku Kas: uang masuk dan uang keluar. Bukan tanda masalah.'],
    ['Hitam', 'Nilai transaksi: total pesanan, harga jual, modal. Bukan untung atau rugi.'],
  ]},
  { id: 'istilah', title: 'Istilah', items: [
    ['Ujroh', 'Upah jasa titip. Di invoice: tarif per keping. Di Pajak: keuntungan riil (total pesanan − harga beli supplier).'],
    ['Titip Beli / Titip Jual', 'Titip Beli: pelanggan membeli emas lewat kita, ujroh terisi dari tarif. Titip Jual: pelanggan menjual, ujroh diisi manual.'],
    ['Margin bersih', 'Jual − pembelian supplier − ongkir. Pesanan tanpa data pembelian dihitung 0 dan ditandai Perlu dilengkapi.'],
    ['Batas Rp500 jt', 'Ujroh kumulatif setahun di bawah Rp500 jt bebas PPh Final. Di atasnya, 0,5% per bulan.'],
  ]},
  { id: 'tips', title: 'Tips cepat', items: [
    ['Tekan /', 'Langsung ke kotak cari: kode pesanan, nama, atau No HP.'],
    ['Tempel teks WhatsApp', 'Di Pesanan baru, tempel format "Nama: … / HP: … / Alamat: … / - Antam 5 gr x2 @ 13.450.000" lalu Isi otomatis.'],
    ['Arahkan ke ⓘ', 'Ikon kecil di samping label menjelaskan cara angka itu dihitung.'],
    ['Invoice massal', 'Di Pesanan: Invoice pelanggan atau pajak hari ini mengunduh semua pesanan dibayar hari ini dalam satu ZIP.'],
    ['Mode gelap', 'Tombol di sidebar, atau Pengaturan → Tampilan untuk mengikuti sistem.'],
  ]},
] as const;

export default function Page() {
  return (
    <>
      <div className="head"><div><h1>Panduan</h1></div><div className="actions"><ReplayTour /></div></div>
      <nav className="guide-toc" aria-label="Isi panduan">{SECTIONS.map(s => <a key={s.id} href={`#${s.id}`}>{s.title}</a>)}</nav>
      <div className="guide">
        {SECTIONS.map(s => (
          <section className="card guide-sec" id={s.id} key={s.id}>
            <div className="card-h"><h2>{s.title}</h2></div>
            <dl>{s.items.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
          </section>
        ))}
      </div>
      <p className="guide-end">Masih bingung? Mulai dari <Link href="/pesanan/baru">membuat satu pesanan</Link>; setiap langkah berikutnya muncul sendiri di halaman pesanan.</p>
    </>
  );
}

// Tour steps. INTRO runs once after the welcome; each page has its own tour that runs the first time the
// page is opened (per admin, per device) and can be replayed from Panduan. A step is skipped when none of
// its selectors match a visible element, so steps for cards that only appear in some states are safe.
export type TourStep = { sel: string[]; title: string; body: string };
export type TourPage = 'dashboard' | 'pesanan' | 'pesanan-baru' | 'pesanan-detail' | 'pesanan-impor' | 'kas' | 'laporan' | 'pajak' | 'pengaturan' | 'pembelian' | 'data';

export function pageOf(path: string): TourPage | null {
  if (path === '/') return 'dashboard';
  if (path === '/pesanan/baru') return 'pesanan-baru';
  if (path === '/pesanan/impor') return 'pesanan-impor';
  if (/^\/pesanan\/[^/]+$/.test(path)) return 'pesanan-detail';
  const p = path.split('/')[1];
  return (['pesanan', 'kas', 'laporan', 'pajak', 'pengaturan', 'pembelian', 'data'] as const).find(x => x === p) ?? null;
}

const nav = (href: string) => [`.side .nav a[href="${href}"]`, `.tabbar a[href="${href}"]`];

export const INTRO: TourStep[] = [
  { sel: ['.side .nav', '.tabbar'], title: 'Menu utama', body: 'Lima halaman kerja ada di sini. Angka merah di Pesanan = pesanan yang menunggu bayar. Kita lihat satu per satu.' },
  { sel: nav('/'), title: 'Dashboard', body: 'Ringkasan bisnis: saldo kas, laba dan omzet bulan ini, pesanan yang perlu ditindak, arus kas harian, dan aktivitas terakhir.' },
  { sel: nav('/pesanan'), title: 'Pesanan', body: 'Daftar semua pesanan dan tombol Pesanan baru. Tekan kode pesanan untuk membuka detailnya: konfirmasi bayar, catat pembelian, kirim, atau batalkan.' },
  { sel: nav('/kas'), title: 'Buku Kas', body: 'Semua uang masuk dan keluar per hari, dengan saldo berjalan. Entri dari pesanan tercatat otomatis. Entri manual dan refund dicatat di sini.' },
  { sel: nav('/laporan'), title: 'Laporan Laba', body: 'Laba bersih per pesanan: harga jual dikurangi pembelian supplier. Pesanan tanpa data pembelian ditandai Perlu dilengkapi.' },
  { sel: nav('/pajak'), title: 'Pembukuan Pajak', body: 'Ujroh per bulan, sisa jatah Rp500 jt bebas PPh Final, dan pajak yang harus disetor. Unduh Excel untuk pelaporan.' },
  { sel: ['.side-set', '.menu-btn'], title: 'Pengaturan', body: 'Kop invoice, tenggat sourcing, selisih beli-balik, dan mode gelap. Di HP, Pengaturan ada di menu ini.' },
  { sel: ['.gsearch'], title: 'Cari apa saja', body: 'Kode pesanan, nama, atau No HP. Dari halaman mana pun, tekan / untuk langsung mengetik.' },
  { sel: ['.help-btn'], title: 'Panduan', body: 'Aturan, istilah, arti warna, dan tips ada di sini (atau tekan ?). Setiap halaman juga punya tur sendiri yang muncul saat pertama dibuka, dan bisa diulang dari Panduan.' },
];

export const PAGE_TITLE: Record<TourPage, string> = {
  dashboard: 'Dashboard', pesanan: 'Pesanan', 'pesanan-baru': 'Pesanan baru', 'pesanan-detail': 'Detail pesanan',
  kas: 'Buku Kas', laporan: 'Laporan Laba', pajak: 'Pembukuan Pajak', pengaturan: 'Pengaturan',
  'pesanan-impor': 'Impor perincian', pembelian: 'Pembelian', data: 'Data master',
};

export const PAGES: Record<TourPage, TourStep[]> = {
  dashboard: [
    { sel: ['.dash .hero'], title: 'Saldo kas', body: 'Uang yang ada sekarang, dihitung dari seluruh entri Buku Kas. Tekan kartu ini untuk membuka Buku Kas.' },
    { sel: ['.dash .kpi:not(.hero)'], title: 'Laba bulan ini', body: 'Laba bersih semua pesanan bulan ini. Panah dan persen membandingkan dengan bulan lalu: hijau naik, merah turun.' },
    { sel: ['.dash .kpi:not(.hero) ~ .kpi:not(.hero)'], title: 'Omzet bulan ini', body: 'Total nilai pesanan yang dibayar bulan ini, juga dibandingkan dengan bulan lalu.' },
    { sel: ['.dash .attn'], title: 'Perlu perhatian', body: 'Pesanan yang harus ditindak: menunggu pembayaran dan sourcing yang lewat tenggat. Tekan satu baris untuk langsung membuka pesanannya. Kosong berarti aman.' },
    { sel: ['.dash .flow'], title: 'Kas 14 hari terakhir', body: 'Uang masuk dikurangi keluar per hari. Batang hijau = hari surplus, merah = hari defisit. Pilih Tabel untuk melihat angka per hari.' },
    { sel: ['.dash .acts'], title: 'Aktivitas terbaru', body: 'Kas masuk dan keluar terakhir, dikelompokkan per hari. Tekan satu baris untuk membuka detailnya.' },
  ],
  pesanan: [
    { sel: ['.head .actions .btn-primary'], title: 'Pesanan baru', body: 'Buka formulir untuk mencatat pesanan dari WhatsApp atau input manual.' },
    { sel: ['.head .actions a[href="/pesanan/impor"]'], title: 'Impor perincian', body: 'Tempel perincian order harian dari WhatsApp (format 🌼 supplier, - pelanggan, 💥 Pass). Semua pesanan dan pembelian supplier di dalamnya dibuat sekaligus.' },
    { sel: ['.head .actions .btn-line'], title: 'Invoice pelanggan hari ini', body: 'Unduh invoice PNG semua pesanan yang dibayar hari ini dalam satu ZIP, siap dikirim ke pelanggan.' },
    { sel: ['.head .actions .btn-line + .btn-line'], title: 'Invoice pajak hari ini', body: 'Versi PDF A4 untuk arsip pembukuan pajak, juga untuk semua pesanan yang dibayar hari ini.' },
    { sel: ['.wait-bar'], title: 'Menunggu pembayaran', body: 'Jumlah dan total pesanan yang belum dibayar. Tekan untuk langsung menyaring daftar ke pesanan itu.' },
    { sel: ['.toolbar .filters'], title: 'Filter status', body: 'Tampilkan pesanan per status: menunggu bayar, dibayar, sourcing, dibeli, tiba, dikirim, selesai, atau batal.' },
    { sel: ['.toolbar .search'], title: 'Cari pesanan', body: 'Saring daftar ini berdasarkan kode pesanan, nama pelanggan, atau No HP.' },
    { sel: ['.orders tbody tr[data-flip-id]'], title: 'Satu baris, satu pesanan', body: 'Kode, pelanggan dan asal pesanan (WhatsApp atau manual), total, status, dan waktu dibuat. Pesanan sourcing menampilkan sisa tenggat. Tekan kode untuk membuka detailnya.' },
    { sel: ['.orders tr.await .c-act .btn', '.orders .c-act .btn'], title: 'Aksi cepat', body: 'Konfirmasi bayar muncul untuk pesanan yang belum dibayar. Kelola membuka detail pesanan untuk langkah berikutnya.' },
    { sel: ['.more-big'], title: 'Pesanan berikutnya', body: 'Daftar menampilkan 25 pesanan sekaligus. Tekan untuk memuat 25 berikutnya.' },
  ],
  'pesanan-baru': [
    { sel: ['[data-tour="paste"]'], title: 'Tempel dari WhatsApp', body: 'Salin chat pesanan pelanggan, tempel di sini, lalu tekan Isi otomatis. Nama, No HP, alamat, dan barang terisi sendiri. Periksa lagi hasilnya.' },
    { sel: ['[data-tour="barang"] .card-h .seg'], title: 'Titip Beli atau Titip Jual', body: 'Titip Beli: pelanggan membeli emas lewat kita, ujroh terisi dari tarif. Titip Jual: pelanggan menjual emasnya, ujroh diisi manual.' },
    { sel: ['[data-tour="barang"] .nf-item'], title: 'Data barang', body: 'Nama barang, gram, jumlah keping, harga per keping, tipe emas, dan ujroh per keping. Subtotal dihitung otomatis. Pada input manual, centang Perlu sourcing kalau barang harus dicari ke supplier.' },
    { sel: ['[data-tour="barang"] > .card-b > .btn'], title: 'Tambah barang', body: 'Tambah baris untuk pesanan berisi beberapa barang. Baris tambahan bisa dihapus dengan tombol Hapus.' },
    { sel: ['[data-tour="pelanggan"] .card-h .seg'], title: 'Sumber pesanan', body: 'WA: pesanan dari WhatsApp, langsung selesai setelah dibayar. Manual: lanjut ke sourcing, pembelian, dan pengiriman.' },
    { sel: ['[data-tour="pelanggan"] .shot'], title: 'Isi dari screenshot', body: 'Pilih, tempel, atau seret screenshot info kontak WhatsApp pelanggan (atau chat berisi nama, No HP, dan alamat). Nama, No HP, alamat, dan kode pos terisi sendiri. Gambar dibaca di perangkat ini, tidak diunggah.' },
    { sel: ['[data-tour="pelanggan"] .cust-field'], title: 'Pelanggan lama', body: 'Ketik nama atau No HP: pelanggan yang pernah beli muncul di bawahnya. Pilih untuk mengisi No HP, alamat, dan kode pos otomatis.' },
    { sel: ['[data-tour="pelanggan"] .card-b'], title: 'Data pelanggan', body: 'Nama, No HP, alamat, kode pos, dan catatan. Dipakai untuk invoice dan pengiriman. Pelanggan, barang, atau supplier baru ditawarkan untuk disimpan ke Data sebelum pesanan disimpan.' },
    { sel: ['.total-card'], title: 'Total dan simpan', body: 'Total transfer yang harus dibayar pelanggan. Total dikunci saat disimpan, jadi periksa dulu. Setelah Simpan pesanan, status awalnya Menunggu pembayaran.' },
  ],
  'pesanan-detail': [
    { sel: ['.d-head > div:first-child'], title: 'Ringkasan pesanan', body: 'Kode pesanan, status sekarang, asal pesanan (WA atau manual), jenis transaksi, dan waktu dibuat.' },
    { sel: ['.d-head .btn-wa'], title: 'Chat pelanggan', body: 'Buka WhatsApp ke nomor pelanggan dengan pesan yang sudah disiapkan.' },
    { sel: ['.stepper'], title: 'Perjalanan pesanan', body: 'Dari Menunggu pembayaran sampai Selesai. Titik yang menyala adalah posisi pesanan sekarang.' },
    { sel: ['.card.pay'], title: 'Konfirmasi pembayaran', body: 'Pilih rekening tujuan transfer (atau Dibagi ke beberapa rekening kalau pelanggan membayar terpisah), lalu bukti transfer. Kas masuk tercatat otomatis di rekening itu.' },
    { sel: ['.card.ns'], title: 'Langkah berikutnya', body: 'Selalu muncul di sini sesuai status: mulai sourcing, catat pembelian ke supplier, isi kurir dan resi saat barang tiba dan dikirim (ongkir dibayar pelanggan), lalu tandai selesai. Setiap langkah bisa diurungkan selama 6 detik.' },
    { sel: ['[data-tour="barang"]'], title: 'Barang', body: 'Daftar barang dan harganya. Ubah ujroh untuk mengganti jenis transaksi atau ujroh per keping.' },
    { sel: ['[data-tour="tf-out"]'], title: 'Pembelian supplier', body: 'Pembelian ke supplier untuk pesanan ini. Catat pembelian kapan saja setelah dibayar, juga untuk barang ready stock dan pesanan WA. Unggah bukti transfer; tanda Ada berarti bukti sudah tersimpan.' },
    { sel: ['[data-tour="riwayat"]'], title: 'Riwayat status', body: 'Setiap perubahan status, siapa yang mengubah, dan kapan.' },
    { sel: ['.grid-d .total-card'], title: 'Total dan pembayaran', body: 'Total transfer yang terkunci, ujroh tarif, modal, dan ujroh riil. Setelah dibayar: waktu bayar, admin yang memverifikasi, dan bukti bayar. Unggah bukti di sini kalau tadi memilih Bukti menyusul.' },
    { sel: ['[data-tour="pelanggan"]'], title: 'Pelanggan', body: 'Nama, No HP, alamat, dan catatan pelanggan untuk pengiriman.' },
    { sel: ['[data-tour="dokumen"]'], title: 'Dokumen', body: 'Unduh invoice pelanggan (PNG atau PDF, tersedia setelah dibayar) dan invoice pajak. Tabelnya menunjukkan modal, harga jual, dan laba per keping.' },
    { sel: ['.cancel-row'], title: 'Batalkan pesanan', body: 'Alasan wajib diisi. Kalau pesanan sudah dibayar, refund bisa langsung dicatat ke Buku Kas.' },
  ],
  kas: [
    { sel: ['.head .actions .btn-line'], title: 'Ekspor CSV', body: 'Unduh entri yang sedang tampil, sesuai filter, sebagai file CSV untuk dibuka di Excel.' },
    { sel: ['.head .actions .btn-line + .btn-line'], title: 'Catat refund', body: 'Membuka formulir entri keluar yang sudah diawali kata Refund. Dipakai saat mengembalikan uang pelanggan.' },
    { sel: ['.head .actions .btn-primary'], title: 'Entri manual', body: 'Catat uang masuk atau keluar di luar pesanan, pindah dana antar rekening, atau biaya bank. Entri tidak bisa diubah setelah disimpan.' },
    { sel: ['.kas-strip'], title: 'Saldo dan total bulan ini', body: 'Saldo buku kas dari seluruh entri, serta total uang masuk dan keluar bulan ini. Pindah dana antar rekening tidak dihitung.' },
    { sel: ['.acc-strip'], title: 'Saldo per rekening', body: 'Saldo setiap rekening sejak tanggal mulainya. Tekan satu kartu untuk melihat entri rekening itu saja, lengkap dengan saldo berjalannya. Belum ditandai rekening = entri yang rekeningnya belum diisi.' },
    { sel: ['.head .actions .btn[aria-expanded]:not(.btn-primary)'], title: 'Tutup hari', body: 'Di akhir hari, ketik saldo dari m-banking untuk setiap rekening. Selisih berarti ada uang yang belum dicatat. Salin rekap untuk dikirim ke WhatsApp.' },
    { sel: ['.ktools'], title: 'Filter', body: 'Pilih rentang tanggal (atau isi tanggal sendiri) dan sumber dana: pembayaran pesanan, pembelian supplier, ongkir, atau manual.' },
    { sel: ['.ksum'], title: 'Ringkasan filter', body: 'Jumlah entri, total masuk, dan total keluar untuk filter yang sedang aktif.' },
    { sel: ['.ledger tbody tr:first-child'], title: 'Buku per hari', body: 'Entri dikelompokkan per hari dengan total harian. Setiap baris: waktu, sumber dana, deskripsi, masuk atau keluar, dan saldo berjalan. Entri tidak bisa diubah atau dihapus; salah catat diperbaiki dengan entri baru.' },
    { sel: ['.more-big'], title: 'Hari sebelumnya', body: 'Buku menampilkan 7 hari sekaligus. Tekan untuk memuat 7 hari sebelumnya.' },
  ],
  laporan: [
    { sel: ['.head .actions .btn-line'], title: 'Ekspor CSV', body: 'Unduh laporan periode yang dipilih sebagai file CSV.' },
    { sel: ['.ktools .seg', '.ktools'], title: 'Periode', body: 'Hari ini, kemarin, 7 hari, bulan ini, atau isi tanggal Dari dan Sampai sendiri.' },
    { sel: ['.ksum .fix-chip'], title: 'Perlu dilengkapi', body: 'Pesanan yang belum punya data pembelian supplier, sehingga labanya dihitung 0. Tekan untuk menampilkan pesanan itu saja, lalu lengkapi di detail pesanan.' },
    { sel: ['.lap-strip'], title: 'Ringkasan periode', body: 'Jumlah pesanan, omzet (total jual), modal riil (pembelian supplier), dan laba bersih beserta persentasenya dari omzet.' },
    { sel: ['.day-card .day-head'], title: 'Per hari', body: 'Pesanan dikelompokkan per hari, dengan jumlah pesanan, total jual, dan laba hari itu.' },
    { sel: ['.rep tbody tr'], title: 'Per pesanan', body: 'Kode, pelanggan, rincian barang, supplier, harga jual, modal riil, dan laba bersih. Hijau laba, merah rugi. Tekan kode untuk membuka pesanannya.' },
  ],
  pajak: [
    { sel: ['.head .actions .seg'], title: 'Tahun buku', body: 'Pilih tahun yang ingin dilihat. Semua angka di halaman ini mengikuti tahun yang dipilih.' },
    { sel: ['.head .actions .btn-primary'], title: 'Unduh Excel', body: 'File Excel dengan dua lembar: PEMBUKUAN HARIAN dan REKAP PAJAK OTOMATIS, siap untuk pelaporan.' },
    { sel: ['.pj-strip'], title: 'Ringkasan tahun', body: 'Nilai titipan, total ujroh (omzet), sisa jatah Rp500 jt bebas PPh Final, dan total pajak terutang. Sisa jatah merah berarti batas sudah terlampaui.' },
    { sel: ['.next-due'], title: 'Siap dilaporkan', body: 'Pajak bulan lalu yang harus disetor: 0,5% dari ujroh di atas batas. Salin nominal untuk membayar, atau lihat pesanan bulan itu.' },
    { sel: ['.readiness'], title: 'Kesiapan data', body: 'Periksa sebelum melapor, misalnya pesanan tanpa bukti transfer. Tekan satu baris untuk melihat pesanannya.' },
    { sel: ['.card:has(> .pj-chart)', '.pj-chart'], title: 'Ujroh kumulatif', body: 'Ujroh yang terkumpul sepanjang tahun dibanding garis batas Rp500 jt. Setelah garis dilewati, ujroh di atasnya dikenai pajak.' },
    { sel: ['.pj-tabs'], title: 'Rekap atau harian', body: 'Rekap pajak bulanan: ujroh, kumulatif, sisa jatah, dan pajak per bulan. Pembukuan harian: daftar pesanan per hari, bisa dicari dan disaring.' },
    { sel: ['.rk tbody tr:first-child', '.rk-wrap'], title: 'Rekap bulanan', body: 'Satu baris per bulan: ujroh, kumulatif, sisa jatah, pajak 0,5%, dan status bayar. Tekan satu bulan untuk membuka pembukuan harian bulan itu.' },
  ],
  'pesanan-impor': [
    { sel: ['.imp-paste'], title: 'Tempel perincian', body: 'Salin perincian order dari grup WhatsApp dan tempel di sini, lalu tekan Baca perincian. Teks dibaca di aplikasi ini saja.' },
    { sel: ['.imp-issues'], title: 'Periksa dulu', body: 'Stok supplier yang tidak sama dengan pesanan, nama supplier yang mirip, atau baris yang tidak terbaca muncul di sini.' },
    { sel: ['.imp-opts'], title: 'Pengaturan impor', body: 'Ubah status semua pesanan sekaligus, pilih rekening pembayaran dan pembelian, dan pilih data baru yang ikut disimpan.' },
    { sel: ['.imp-t tbody tr'], title: 'Satu baris, satu pesanan', body: 'Pesanan per pelanggan per tanggal, lengkap dengan supplier yang dipasangkan dan labanya. Hilangkan centang untuk melewatinya, atau ubah statusnya.' },
  ],
  pembelian: [
    { sel: ['.lap-strip'], title: 'Ringkasan', body: 'Total pembelian dan jumlah transaksi pada rentang yang dipilih. Tanpa bukti TF menyaring pembelian yang belum ada buktinya.' },
    { sel: ['.ktools'], title: 'Filter', body: 'Pilih rentang waktu dan supplier.' },
    { sel: ['.sup-sum'], title: 'Per supplier', body: 'Siapa yang paling banyak dibeli. Tekan satu supplier untuk melihat pembeliannya saja.' },
    { sel: ['.plist tbody tr'], title: 'Daftar pembelian', body: 'Tanggal, supplier, pesanan, rekening asal, nominal, dan bukti TF. Tekan kode pesanan untuk membukanya.' },
    { sel: ['.missing'], title: 'Pesanan tanpa pembelian', body: 'Pesanan yang sudah dibayar tetapi belum dicatat pembeliannya. Laba dan pajaknya masih perkiraan sampai dilengkapi.' },
  ],
  data: [
    { sel: ['.ktools .seg'], title: 'Barang, supplier, pelanggan', body: 'Data yang dipakai formulir untuk mengisi dirinya sendiri. Pilih jenis data di sini.' },
    { sel: ['.md-head .btn'], title: 'Tambah', body: 'Tambah data baru. Data baru juga bisa disimpan langsung dari Pesanan baru, Catat pembelian, dan Impor perincian.' },
    { sel: ['.md-t tbody tr'], title: 'Ubah', body: 'Tekan Ubah untuk memperbaiki data. Barang dan supplier dinonaktifkan, tidak dihapus, supaya pesanan lama tetap utuh.' },
  ],
  pengaturan: [
    { sel: ['[data-tour="kop"]'], title: 'Kop invoice', body: 'Nama merek, WhatsApp admin, alamat dan kode pos pengirim, nama penanda tangan, dan telepon pengirim. Tercetak di setiap invoice.' },
    { sel: ['[data-tour="rekening"]'], title: 'Rekening', body: 'Rekening yang dipakai bisnis (dan Tunai bila ada), dengan saldo awal dari m-banking dan tanggal mulainya. Rekening bisa dinonaktifkan, tidak dihapus.' },
    { sel: ['[data-tour="ops"]'], title: 'Operasional', body: 'Tenggat sourcing: berapa jam barang boleh dicari ke supplier sebelum pesanan ditandai lewat tenggat. Selisih beli-balik: selisih harga per gram saat emas pelanggan dibeli kembali.' },
    { sel: ['[data-tour="tampilan"]'], title: 'Tampilan', body: 'Ikuti sistem, Terang, atau Gelap. Berlaku langsung di perangkat ini.' },
    { sel: ['[data-tour="pratinjau"]'], title: 'Pratinjau kop', body: 'Contoh kop invoice dari data di atas, berubah saat Anda mengetik. Setelah ada perubahan, tombol Simpan muncul di bawah layar.' },
    { sel: ['[data-tour="error"]'], title: 'Catatan error', body: 'Error yang terjadi di web: halaman gagal dimuat, simpan gagal, atau kesalahan di browser. Disimpan di database Lantak sendiri selama 90 hari. Ketuk satu baris untuk rinciannya. Kosong berarti aman.' },
  ],
};

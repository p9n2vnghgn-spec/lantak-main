import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="login">
      <section className="card fb-card">
        <i className="ph ph-magnifying-glass fb-ic" />
        <h1>Halaman tidak ditemukan</h1>
        <p>Alamatnya mungkin salah ketik, atau pesanannya sudah tidak ada.</p>
        <div className="fb-act"><Link className="btn btn-primary" href="/"><i className="ph ph-house" />Ke Dashboard</Link><Link className="btn btn-line" href="/pesanan">Daftar pesanan</Link></div>
      </section>
    </main>
  );
}

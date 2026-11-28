'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { report } from '@/components/ErrorReporter';

/** Something failed while loading this page (network, Supabase, an unexpected value). Nothing was saved or lost. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Server errors are already in Catatan error (with this digest); errors in the browser are sent from here.
  useEffect(() => { if (!error.digest) report({ message: error.message, stack: error.stack }); }, [error]);
  return (
    <div className="fallback">
      <section className="card fb-card" role="alert">
        <i className="ph ph-warning fb-ic" />
        <h1>Halaman ini gagal dimuat</h1>
        <p>Biasanya karena koneksi ke database terputus sebentar. Tidak ada data yang hilang atau tersimpan setengah.</p>
        <div className="fb-act">
          <button className="btn btn-primary" onClick={reset}><i className="ph ph-arrow-right" />Coba lagi</button>
          <Link className="btn btn-line" href="/">Ke Dashboard</Link>
        </div>
        {error.digest && <p className="fb-code">Kode kejadian: <span className="mono">{error.digest}</span></p>}
      </section>
    </div>
  );
}

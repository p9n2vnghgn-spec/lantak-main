'use client';
import type { AppErrorRow } from '@/lib/domain';
import { full } from '@/lib/format';

const KIND: Record<AppErrorRow['kind'], string> = { server: 'Server', action: 'Simpan', client: 'Browser' };

/** The newest errors from the live app, kept in Lantak's own database. Empty is the goal. */
export default function ErrorsCard({ errors }: { errors: AppErrorRow[] }) {
  return (
    <section className="card errs" data-tour="error">
      <div className="card-h"><h2>Catatan error</h2><span className="sub">{errors.length ? `${errors.length} terbaru` : '90 hari terakhir'}</span></div>
      {errors.length ? (
        <ul className="err-list">
          {errors.map(e => (
            <li key={e.id}>
              <details>
                <summary>
                  <span className="tag">{KIND[e.kind]}</span>
                  <span className="err-msg">{e.message}</span>
                  <span className="small muted num">{full(e.at)}</span>
                </summary>
                <dl className="err-more small">
                  {e.place && <><dt>Tempat</dt><dd className="mono">{e.place}</dd></>}
                  {e.path && <><dt>Halaman</dt><dd className="mono">{e.path}</dd></>}
                  {e.digest && <><dt>Kode kejadian</dt><dd className="mono">{e.digest}</dd></>}
                  {e.actor && <><dt>Admin</dt><dd>{e.actor}</dd></>}
                  {e.stack && <><dt>Rincian</dt><dd><pre>{e.stack}</pre></dd></>}
                </dl>
              </details>
            </li>
          ))}
        </ul>
      ) : <div className="empty"><i className="ph ph-check-circle" />Tidak ada error tercatat.</div>}
    </section>
  );
}

'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { accountLabel, type Account, type Closing } from '@/lib/domain';
import type { AccountDay } from '@/lib/data';
import { fetchAccountDay } from '@/app/queries';
import { rp as rpPlain, rpMinus as rp, parseNum, isoDate, fromIso, startOfDay } from '@/lib/format';
import { useToast } from '@/components/ui';
import Info from '@/components/Info';
import { closeDay } from '@/app/actions';

type Row = { a: Account; start: number; in: number; out: number; end: number; closing: Closing | undefined };

/** End-of-day closing: per account, what Lantak counted and what m-banking shows. A difference means
 *  something moved that was not recorded (or was recorded on the wrong account). Saved once per day. */
export default function CloseDay({ accounts, closings, now, onClose }: { accounts: Account[]; closings: Closing[]; now: number; onClose: () => void }) {
  const toast = useToast(), router = useRouter();
  const [pending, start] = useTransition();
  const [day, setDay] = useState(isoDate(now));
  const [bank, setBank] = useState<Record<string, number | null>>({});
  const [note, setNote] = useState<Record<string, string>>({});

  const d0 = startOfDay(fromIso(day)), d1 = startOfDay(d0 + 36 * 36e5);
  // The day's numbers per account come from the database (every entry, not only what is loaded on screen).
  const [sums, setSums] = useState<{ day: string; list: AccountDay[] } | null>(null);
  useEffect(() => {
    let live = true;
    fetchAccountDay(day, Intl.DateTimeFormat().resolvedOptions().timeZone).then(list => { if (live) setSums({ day, list }); }).catch(() => toast('Saldo hari itu gagal dimuat.', 'ph-warning'));
    return () => { live = false; };
  }, [day, toast]);
  const ready = sums?.day === day;
  const rows: Row[] = !ready ? [] : accounts.filter(a => a.active && a.openingAt < d1).map(a => {
    const x = sums.list.find(s => s.accountId === a.id) ?? { start: a.opening, in: 0, out: 0 };
    return { a, start: x.start, in: x.in, out: x.out, end: x.start + x.in - x.out, closing: closings.find(c => c.day === day && c.accountId === a.id) };
  });
  const open = rows.filter(r => !r.closing);
  const filled = open.filter(r => bank[r.a.id] != null);
  const total = rows.reduce((s, r) => s + r.end, 0);
  const dayTxt = new Date(d0).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  const save = () => start(async () => {
    const r = await closeDay(day, filled.map(x => ({ accountId: x.a.id, system: x.end, bank: bank[x.a.id]!, note: note[x.a.id] ?? '' })));
    if (!r.ok) { toast(r.message, 'ph-warning'); return; }
    const off = filled.filter(x => bank[x.a.id] !== x.end).length;
    toast(off ? `Hari ditutup. ${off} rekening ada selisih, cek entri yang belum dicatat.` : 'Hari ditutup. Semua rekening cocok.', off ? 'ph-warning' : 'ph-check-circle', 'TUTUP_HARI');
    setBank({}); setNote({}); router.refresh();
  });

  const copy = () => {
    const lines = [`Rekap kas ${dayTxt}`, ''];
    for (const r of rows) {
      const b = r.closing ? r.closing.bank : bank[r.a.id];
      const sys = r.closing ? r.closing.system : r.end;
      lines.push(`${accountLabel(r.a)}`, `  Awal ${rp(r.start)}`, `  Masuk +${rpPlain(r.in)}`, `  Keluar −${rpPlain(r.out)}`, `  Akhir ${rp(sys)}${b == null ? '' : b === sys ? ' (cocok dengan m-banking)' : ` (m-banking ${rp(b)}, selisih ${(b - sys > 0 ? '+' : '−') + rpPlain(Math.abs(b - sys))})`}`);
    }
    lines.push('', `Total di rekening: ${rp(total)}`);
    const text = lines.join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast('Rekap disalin. Tempel di WhatsApp.', 'ph-copy'), () => toast('Rekap tidak bisa disalin di peramban ini.', 'ph-warning'));
  };

  return (
    <section className="card kform close-day">
      <div className="card-h"><h2>Tutup hari</h2>
        <span className="sub"><input type="date" aria-label="Tanggal" value={day} max={isoDate(now)} onChange={e => { setDay(e.target.value); setBank({}); setNote({}); }} /></span>
        <div className="end"><button className="btn btn-ghost btn-sm" onClick={onClose}>Tutup</button></div></div>
      {!ready ? <div className="empty"><i className="ph ph-hourglass-medium" />Menghitung saldo…</div> : !rows.length ? <div className="empty"><i className="ph ph-bank" />Tidak ada rekening aktif pada tanggal ini.</div> : (
        <div className="table-wrap cd-wrap"><table className="cd">
          <thead><tr><th>Rekening</th><th className="r">Awal hari</th><th className="r">Masuk</th><th className="r">Keluar</th><th className="r">Akhir menurut Lantak</th>
            <th className="r">Saldo di m-banking<Info>Ketik saldo yang terlihat di aplikasi bank pada akhir hari. Selisih berarti ada uang yang bergerak tetapi belum dicatat, atau dicatat di rekening lain.</Info></th><th className="r">Selisih</th></tr></thead>
          <tbody>{rows.map(r => {
            const b = r.closing ? r.closing.bank : bank[r.a.id], sys = r.closing ? r.closing.system : r.end, diff = b == null ? null : b - sys;
            return (
              <tr key={r.a.id} className={r.closing ? 'done' : ''}>
                <td><b>{accountLabel(r.a)}</b>{r.closing && <div className="small muted"><i className="ph ph-lock-simple" /> ditutup {r.closing.by ?? ''}</div>}</td>
                <td className="r num">{rp(r.start)}</td>
                <td className="r num in-t">{r.in ? `+${rpPlain(r.in)}` : '—'}</td>
                <td className="r num out-t">{r.out ? `−${rpPlain(r.out)}` : '—'}</td>
                <td className="r num"><b>{rp(sys)}</b></td>
                <td className="r">{r.closing ? <span className="num">{rp(r.closing.bank)}</span> : (
                  <span className="money cd-in"><em>Rp</em><input inputMode="numeric" aria-label={`Saldo m-banking ${r.a.name}`} placeholder={sys.toLocaleString('id-ID')}
                    value={b == null ? '' : b.toLocaleString('id-ID')} onChange={e => setBank(x => ({ ...x, [r.a.id]: e.target.value.trim() ? parseNum(e.target.value) : null }))} /></span>)}
                  {diff !== null && diff !== 0 && !r.closing && <input className="cd-note" placeholder="Catatan selisih" value={note[r.a.id] ?? ''} onChange={e => setNote(x => ({ ...x, [r.a.id]: e.target.value }))} />}
                  {r.closing?.note && <div className="small muted">{r.closing.note}</div>}</td>
                <td className={`r num ${diff === null ? '' : diff === 0 ? 'gain' : 'loss'}`}>{diff === null ? '—' : diff === 0 ? 'Cocok' : (diff > 0 ? '+' : '−') + rpPlain(Math.abs(diff))}</td>
              </tr>);
          })}</tbody>
          <tfoot><tr><td colSpan={4}>Total di rekening</td><td className="r num">{rp(total)}</td><td colSpan={2} /></tr></tfoot>
        </table></div>
      )}
      <div className="kform-foot">
        <span className="hint"><i className="ph ph-lock-simple" />Hari yang sudah ditutup terkunci dan tercatat di audit</span>
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button className="btn btn-line btn-sm" disabled={!rows.length} onClick={copy}><i className="ph ph-copy" />Salin rekap</button>
          <button className="btn btn-primary btn-sm" disabled={pending || !filled.length} onClick={save}><i className="ph ph-seal-check" />{pending ? 'Menyimpan…' : open.length ? `Tutup ${filled.length || ''} rekening` : 'Sudah ditutup'}</button>
        </span>
      </div>
    </section>
  );
}

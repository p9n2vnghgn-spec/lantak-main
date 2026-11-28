'use client';
import Info from '@/components/Info';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { STATUS, PAID, DOT, tariff, pathFor, needsSourcing, modalBreakdown, type GoldType, type Order, type Shop, type Supplier, type TxType } from '@/lib/domain';
import { downloadOne, type Kind } from '@/components/invoice/render';
import { rp, full, gramTxt, waNum, when, parseNum, tone, rpMinus, rpShort, rpSigned } from '@/lib/format';
import { useNow } from '@/components/time';
import { useAsk, useToast } from '@/components/ui';
import { supabaseBrowser } from '@/lib/supabase/browser';
import { addPurchases, advanceOrder, cancelOrder, confirmPayment, proofUrl, saveUjroh, setProof, type Result, type Step } from '@/app/actions';
import NextStep from './NextStep';
import PurchaseForm from './PurchaseForm';
import { AccountSplit, NO_SPLIT, legsOf, rememberAccount, useAccountName, useActiveAccounts, useDefaultAccount, type SplitState } from '@/components/accounts';
import { loadMotion, reducedMotion } from '@/lib/motion';

type Draft = { txType: TxType; items: Record<string, { goldType: GoldType; ujroh: number }> };
const freshDraft = (o: Order): Draft => ({ txType: o.txType, items: Object.fromEntries(o.items.map(i => [i.id, { goldType: i.goldType, ujroh: i.ujroh }])) });
const safeName = (n: string) => n.replace(/[^\w.-]+/g, '_').slice(-80) || 'bukti';

/** Upload a proof straight from the browser into the private `proofs` bucket; returns its storage path. */
async function upload(kind: 'in' | 'out', id: string, f: File): Promise<string> {
  const path = `${kind}/${id}/${Date.now()}-${safeName(f.name)}`;
  const { error } = await supabaseBrowser().storage.from('proofs').upload(path, f, { contentType: f.type, upsert: false });
  if (error) throw new Error(error.message);
  return path;
}

export default function OrderDetail({ order: o, shop, focusPay, demo, suppliers }: { order: Order; shop: Shop; focusPay: boolean; demo: boolean; suppliers: Supplier[] }) {
  const router = useRouter();
  const toast = useToast(), ask = useAsk();
  const now = useNow();
  const [pending, start] = useTransition();
  const [d, setD] = useState<Draft>(() => freshDraft(o));
  const [file, setFile] = useState<File | null>(null);
  // Which account(s) the transfer arrived in. One account by default; split when the customer paid in parts.
  const [paySplit, setPaySplit] = useState<SplitState>(NO_SPLIT);
  const [buying, setBuying] = useState(false); // the "Catat pembelian" form under Bukti TF keluar
  const hasAcc = useActiveAccounts().length > 0, defIn = useDefaultAccount('in'), accName = useAccountName();
  const payLegs = legsOf(paySplit, o.total, defIn, hasAcc);
  const [preview, setPreview] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  // Set by the payment action just before the page refreshes into the paid state (this component remounts).
  const [justPaid, setJustPaid] = useState(() => typeof window !== 'undefined' && o.status === 'DIBAYAR' && sessionStorage.getItem('lantak.justpaid') === o.id);
  const totalRef = useRef<HTMLElement>(null), stampRef = useRef<HTMLButtonElement>(null), cashRef = useRef<HTMLElement>(null);
  const tl = useRef<{ progress: (v?: number) => number; restart: () => void; pause: () => void; resume: () => void; reverse: () => void; kill: () => void } | null>(null);

  // "Paid" sequence: stepper dot, the LUNAS stamp landing, cash counting in, then the next step rising.
  // Hover pauses it, a click on the stamp skips to the end (or replays), Esc plays it backwards.
  useEffect(() => {
    if (!justPaid) return;
    sessionStorage.removeItem('lantak.justpaid');
    const stamp = stampRef.current, cash = cashRef.current, card = totalRef.current;
    if (!stamp || !cash || !card || reducedMotion()) return;
    let dead = false;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') tl.current?.reverse(); };
    loadMotion().then(({ gsap }) => {
      if (dead) return;
      const c = { v: 0 }, fmt = (n: number) => '+' + rp(n);
      const t = gsap.timeline({ defaults: { ease: 'power3.out' } });
      t.from('.stepper .step.cur .dot, .stepper .step.cur .ring', { scale: 0, opacity: 0, duration: .45, stagger: .08, ease: 'back.out(1)' })
        .fromTo(stamp, { scale: 2.4, rotate: -26, opacity: 0 }, { scale: 1, rotate: -8, opacity: 1, duration: .55, ease: 'back.out(1)' }, '+=.05')
        .fromTo(card, { x: 0 }, { x: 3, duration: .05, repeat: 3, yoyo: true, ease: 'none' }, '-=.18')
        .fromTo(cash.parentElement, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .3 })
        .fromTo(c, { v: 0 }, { v: o.total, duration: 1, onUpdate: () => { cash.textContent = fmt(c.v); }, onComplete: () => { cash.textContent = fmt(o.total); } }, '<')
        .from('.ns', { opacity: 0, y: 14, duration: .45 }, '-=.5');
      tl.current = t;
      addEventListener('keydown', onKey);
    }).catch(() => {});
    return () => { dead = true; removeEventListener('keydown', onKey); tl.current?.kill(); tl.current = null; };
  }, [justPaid, o.total]);
  const payRef = useRef<HTMLElement>(null), proofPick = useRef<HTMLInputElement>(null);
  // While payment is awaited the ujroh editor stays folded, so the payment card is the one task on screen.
  const [editUj, setEditUj] = useState(o.status !== 'MENUNGGU_PEMBAYARAN');
  const pickOut = useRef<HTMLInputElement>(null), pickIn = useRef<HTMLInputElement>(null);
  const outTarget = useRef<string | null>(null);

  useEffect(() => { if (focusPay) setTimeout(() => payRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120); }, [focusPay]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const run = (label: string, icon: string, auditTag: string, fn: () => Promise<Result>, after?: () => void) => start(async () => {
    try {
      const r = await fn();
      if (!r.ok) { toast(r.message, 'ph-warning'); return; }
      after?.(); toast(label, icon, auditTag); router.refresh();
    } catch (e) { toast(e instanceof Error ? e.message : 'Gagal.', 'ph-warning'); }
  });

  const dirty = d.txType !== o.txType || o.items.some(i => d.items[i.id].goldType !== i.goldType || d.items[i.id].ujroh !== i.ujroh);
  const paid = PAID.includes(o.status), cancelled = o.status === 'DIBATALKAN';
  const path = pathFor(o), reached = o.events.map(e => e.status);
  const mb = modalBreakdown(o);
  const anyEst = Object.values(mb).some(x => x.mode === 'estimasi'), anyAlloc = Object.values(mb).some(x => x.mode === 'dialokasikan');
  const modalTotal = Object.values(mb).reduce((s, x) => s + x.modal, 0);
  const ujrohTarif = o.items.reduce((s, i) => s + i.ujroh * i.qty, 0);
  const waText = encodeURIComponent(`Halo ${o.customer.name}, kami dari Lantak terkait pesanan ${o.code}.`);
  const canSourcing = ['DIBAYAR', 'SOURCING'].includes(o.status) && needsSourcing(o);
  const canLogistik = ['DIBAYAR', 'DIBELI', 'TIBA_DI_KANTOR', 'DIKIRIM'].includes(o.status) && !(o.status === 'DIBAYAR' && needsSourcing(o));
  const t = (at: number) => now === null ? '' : when(at);

  const curIdx = path.indexOf(o.status);
  const steps = (cancelled ? [...path.filter(s => reached.includes(s)), 'DIBATALKAN' as const] : path).map((s, i) => {
    const ev = o.events.find(e => e.status === s);
    const cls = s === 'DIBATALKAN' ? 'cancel done' : s === o.status ? (o.status === 'SELESAI' ? 'done' : 'cur') : ev || (curIdx >= 0 && i < curIdx) ? 'done' : 'todo';
    return <div key={s} className={`step ${cls}`}><span className="dot" />{cls === 'cur' && <span className="ring" />}<div className="lbl">{STATUS[s].label}</div><div className="t">{ev ? t(ev.at).replace('Hari ini, ', '') || '·' : '—'}</div></div>;
  });

  const pick = (f: File | undefined) => {
    if (!f) return;
    setFile(f); setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
  };
  const pay = (withProof: boolean) => {
    if (typeof payLegs === 'string') { toast(payLegs, 'ph-warning'); return; }
    const legs = payLegs;
    run(`Pembayaran ${o.code} dikonfirmasi. Kas masuk ${rp(o.total)} tercatat${legs.length > 1 ? ` di ${legs.length} rekening` : legs.length ? ` di ${accName(legs[0].accountId)}` : ''}.`, 'ph-check-circle', 'VERIFIKASI_PEMBAYARAN',
      async () => confirmPayment(o.id, withProof && file && !demo ? await upload('in', o.id, file) : null, legs),
      () => { if (legs[0]) rememberAccount('in', legs[0].accountId); sessionStorage.setItem('lantak.justpaid', o.id); setJustPaid(true); setFile(null); });
  };

  async function payNoProof() {
    const ok = await ask({ icon: 'ph-warning', title: 'Konfirmasi, bukti menyusul?', body: 'Pesanan ditandai Dibayar sekarang. Pastikan dana sudah masuk ke rekening. Unggah buktinya nanti dari kartu Total; sampai saat itu Bukti TF masuk tercatat "Tidak" di pembukuan pajak.', confirm: 'Ya, konfirmasi' });
    if (ok) pay(false);
  }
  async function finish() {
    const ok = await ask({ icon: 'ph-seal-check', title: `Tandai ${o.code} selesai?`, body: 'Gunakan ini bila pelanggan sudah menerima barang.', confirm: 'Tandai selesai' });
    if (ok) stepWithUndo(`${o.code} selesai.`, 'SELESAIKAN_PESANAN', { to: 'SELESAI' });
  }
  async function cancel() {
    const res = await ask({ icon: 'ph-x-circle', tone: 'red', title: `Batalkan ${o.code}?`, danger: true, input: 'Alasan pembatalan', confirm: 'Batalkan pesanan',
      body: paid ? `Pesanan sudah dibayar ${rp(o.total)}. Kembalikan dana ke pelanggan lewat transfer seperti biasa.` : 'Alasan wajib diisi dan akan tersimpan di pesanan.',
      ...(paid ? { check: `Catat refund ${rp(o.total)} sebagai kas keluar${o.paySplit.length ? ` dari ${o.paySplit.map(l => accName(l.accountId) ?? 'rekening').join(' + ')}` : ''}` } : {}) });
    const reason = typeof res === 'string' ? res : typeof res === 'object' ? res.text : '';
    const refund = typeof res === 'object' && res.checked;
    if (reason) run(refund ? `${o.code} dibatalkan. Refund ${rp(o.total)} tercatat di Buku Kas.` : `${o.code} dibatalkan.`, 'ph-prohibit', 'BATALKAN_PESANAN', () => cancelOrder(o.id, reason, refund));
  }

  // Status steps wait a few seconds before they reach the server, so a wrong tap can be taken back
  // without reversing cash entries. Leaving the page sends a waiting step at once.
  const UNDO_MS = 6000;
  const waiting = useRef<{ timer: ReturnType<typeof setTimeout>; send: () => void } | null>(null);
  useEffect(() => () => { const w = waiting.current; if (w) { clearTimeout(w.timer); w.send(); } }, []);
  function stepWithUndo(label: string, auditTag: string, step: Step) {
    if (waiting.current) return;
    const send = () => { waiting.current = null; run(label, 'ph-arrow-bend-down-right', auditTag, () => advanceOrder(o.id, step)); };
    waiting.current = { timer: setTimeout(send, UNDO_MS), send };
    setHeld(step.to);
    toast(`${STATUS[step.to].label}: disimpan dalam ${UNDO_MS / 1000} detik.`, 'ph-clock-countdown', undefined, {
      ms: UNDO_MS, action: { label: 'Urungkan', onClick: () => { const w = waiting.current; if (w) clearTimeout(w.timer); waiting.current = null; setHeld(null); toast('Langkah diurungkan. Tidak ada yang berubah.', 'ph-arrow-counter-clockwise'); } },
    });
  }
  const [held, setHeld] = useState<string | null>(null);
  const setTx = (tx: TxType) => setD(p => ({ txType: tx, items: Object.fromEntries(o.items.map(it => [it.id, { goldType: p.items[it.id].goldType, ujroh: tariff(p.items[it.id].goldType, it.gram, tx) ?? 0 }])) }));
  const setType = (id: string, g: GoldType) => setD(p => { const it = o.items.find(i => i.id === id)!; const tr = tariff(g, it.gram, p.txType); return { ...p, items: { ...p.items, [id]: { goldType: g, ujroh: tr ?? p.items[id].ujroh } } }; });
  const setUj = (id: string, v: string) => setD(p => ({ ...p, items: { ...p.items, [id]: { ...p.items[id], ujroh: parseNum(v) } } }));
  const save = () => run('Ujroh dan jenis transaksi disimpan.', 'ph-floppy-disk', 'SET_UJROH', () => saveUjroh(o.id, d.txType, o.items.map(i => ({ id: i.id, ...d.items[i.id] }))));

  const onPicked = (kind: 'in' | 'out', f: File | undefined) => {
    const id = kind === 'in' ? o.id : outTarget.current;
    if (!f || !id) return;
    run(kind === 'in' ? 'Bukti TF masuk diunggah.' : 'Bukti TF keluar diunggah.', 'ph-upload-simple', kind === 'in' ? 'UPLOAD_BUKTI_TF_MASUK' : 'UPLOAD_BUKTI_TF_KELUAR',
      async () => demo ? setProof(kind, id, '') : setProof(kind, id, await upload(kind, id, f)));
  };
  const view = async (p: string) => {
    const url = await proofUrl(p);
    if (url) window.open(url, '_blank', 'noopener'); else toast(demo ? 'Mode demo: bukti tidak tersimpan.' : 'Bukti tidak bisa dibuka.', 'ph-image');
  };
  const [making, setMaking] = useState<string | null>(null);
  const docDl = async (kind: Kind, ext: 'png' | 'pdf') => {
    setMaking(kind + ext);
    try { await downloadOne(kind, o, shop, ext); toast(`Invoice ${kind} ${o.code} (${ext.toUpperCase()}) diunduh.`, ext === 'pdf' ? 'ph-file-pdf' : 'ph-file-image'); }
    catch { toast('Invoice gagal dibuat. Coba lagi.', 'ph-warning'); }
    finally { setMaking(null); }
  };
  const dlBtn = (kind: Kind, ext: 'png' | 'pdf') => <button className="btn btn-line btn-sm" disabled={!!making} onClick={() => docDl(kind, ext)}>{making === kind + ext ? '…' : ext.toUpperCase()}</button>;

  return (
    <>
      <input ref={pickOut} type="file" accept="image/*,application/pdf" hidden onChange={e => { onPicked('out', e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={pickIn} type="file" accept="image/*,application/pdf" hidden onChange={e => { onPicked('in', e.target.files?.[0]); e.target.value = ''; }} />
      <Link className="back" href="/pesanan"><i className="ph ph-arrow-left" />Semua pesanan</Link>
      <div className="d-head">
        <div>
          <h1 className="d-code">{o.code}</h1>
          <div className="d-meta"><span className={`pill t-${STATUS[o.status].tone}`}>{STATUS[o.status].label}</span>
            <span className="tag"><i className={`ph ${o.source === 'wa' ? 'ph-whatsapp-logo' : 'ph-note-pencil'}`} />{o.source === 'wa' ? 'Input Order WA' : 'Input manual'}</span>
            <span className="tag tag-accent">{o.txType === 'TITIP_BELI' ? 'Titip Beli' : 'Titip Jual'}</span>
            <span>Dibuat {now === null ? '' : full(o.createdAt)}</span>
          </div>
        </div>
        <div className="actions">
          <a className="btn btn-line btn-wa" href={`https://wa.me/${waNum(o.customer.phone)}?text=${waText}`} target="_blank" rel="noopener noreferrer"><i className="ph-fill ph-whatsapp-logo" />Chat pelanggan</a>
          {(o.status === 'DIKIRIM' || (o.status === 'DIBAYAR' && o.source === 'wa')) && <button className="btn btn-primary" disabled={pending} onClick={finish}><i className="ph ph-seal-check" />Tandai selesai</button>}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}><div className="stepper">{steps}</div></div>

      <div className="grid-d">
        <div className="col">
          {cancelled && <div className="cancelled"><i className="ph ph-prohibit" /><div><b>Pesanan dibatalkan</b><div className="small" style={{ marginTop: 2 }}>Alasan: {o.cancelReason}</div><div className="small" style={{ opacity: .75, marginTop: 4 }}>Bila dana dikembalikan, entri &ldquo;Refund {o.code}&rdquo; ada di Buku Kas jika dicatat saat membatalkan.</div></div></div>}

          {o.status === 'MENUNGGU_PEMBAYARAN' && (
            <section className="card pay" ref={payRef}>
              <div className="card-h"><h2>Konfirmasi pembayaran</h2><span className="sub">Transfer sebesar <b className="num" style={{ color: 'var(--ink)' }}>{rp(o.total)}</b></span></div>
              <div className="card-b">
                <label className={`drop ${over ? 'over' : ''}`}
                  onDragEnter={e => { e.preventDefault(); setOver(true); }} onDragOver={e => { e.preventDefault(); setOver(true); }}
                  onDragLeave={e => { e.preventDefault(); setOver(false); }} onDrop={e => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
                  <span className="ic">{/* eslint-disable-next-line @next/next/no-img-element -- local blob preview, nothing to optimise */}
                  {preview ? <img src={preview} alt="" /> : <i className={`ph ${file ? 'ph-file-pdf' : 'ph-upload-simple'}`} />}</span>
                  <span><b>{file ? file.name : 'Unggah foto atau PDF bukti transfer'}</b><br /><span className="small muted">{file ? `${(file.size / 1024).toFixed(0)} KB · siap diunggah` : 'Tarik file ke sini atau klik untuk memilih.'}</span></span>
                  <input ref={proofPick} type="file" accept="image/*,application/pdf" hidden onChange={e => pick(e.target.files?.[0])} />
                </label>
                <AccountSplit dir="in" label="Masuk ke rekening" total={o.total} value={paySplit} onChange={setPaySplit} />
                <div className="pay-row">
                  <button className="btn btn-primary" disabled={pending} onClick={() => file ? pay(true) : proofPick.current?.click()}>{pending ? 'Menyimpan…' : file ? 'Konfirmasi dengan bukti' : 'Pilih bukti transfer'}</button>
                  <button className="btn btn-line" disabled={pending} onClick={payNoProof}>Bukti menyusul</button>
                  <span className="hint" style={{ marginLeft: 'auto' }}><i className="ph ph-lightning" />Kas masuk tercatat otomatis</span>
                </div>
              </div>
            </section>
          )}

          {justPaid && (canSourcing || canLogistik) && (
            <div className="next"><i className="ph ph-arrow-bend-down-right lead" />
              <div><div className="t1">Pembayaran terkonfirmasi. Langkah berikutnya: {canSourcing ? 'Sourcing' : 'Logistik'}</div>
                <div className="t2">{canSourcing ? 'Ada item yang perlu dicari ke supplier.' : 'Semua item ready stock, siap dikirim ke pelanggan (Leg 2).'}</div></div>
            </div>
          )}

          <NextStep order={o} pending={pending} onFinish={finish} suppliers={suppliers}
            held={held} onStep={stepWithUndo} />

          {!editUj ? (
            <section className="card" data-tour="barang">
              <div className="card-h"><h2>Barang</h2><span className="sub">{o.items.length} item · {o.items.reduce((s, i) => s + i.qty, 0)} keping</span>
                <div className="end"><button className="btn btn-line btn-sm" onClick={() => setEditUj(true)}>Ubah ujroh</button></div></div>
              <ul className="item-sum">{o.items.map(it => <li key={it.id}><span>{it.name} <span className="muted">× {it.qty}</span></span><span className="num">{rp(it.price * it.qty)}</span></li>)}</ul>
            </section>
          ) : (
          <section className="card" data-tour="barang">
            <div className="card-h"><h2>Barang dan ujroh</h2><span className="sub">{o.items.length} item · {o.items.reduce((s, i) => s + i.qty, 0)} keping</span>
              <div className="end"><div className="seg" role="group" aria-label="Jenis transaksi">
                <button className={d.txType === 'TITIP_BELI' ? 'on' : ''} onClick={() => setTx('TITIP_BELI')}>Titip Beli</button>
                <button className={d.txType === 'TITIP_JUAL' ? 'on' : ''} onClick={() => setTx('TITIP_JUAL')}>Titip Jual</button>
              </div></div>
            </div>
            <div className="items-wrap" style={{ overflowX: 'auto', marginTop: 12 }}>
              <table className="items">
                <thead><tr><th>Barang</th><th className="r">Jml</th><th>Tipe emas</th><th className="r">Ujroh / keping</th><th className="r hide-m">Harga emas dasar</th><th className="r">Subtotal</th></tr></thead>
                <tbody>
                  {o.items.map(it => { const di = d.items[it.id]; return (
                    <tr key={it.id}>
                      <td><div className="item-n"><span className="cust">{it.name}</span><span className="tag" style={{ background: 'var(--c-EFEDE8)', color: 'var(--c-3F3C37)' }}><i className={`ph ${it.needsSourcing ? 'ph-magnifying-glass' : 'ph-package'}`} />{it.needsSourcing ? 'Perlu sourcing' : 'Ready stock'}</span></div><div className="src num">{gramTxt(it.gram)} · {rp(it.price)} / keping</div></td>
                      <td className="r num">{it.qty}</td>
                      <td><select className={`in ${di.goldType !== it.goldType ? 'dirty' : ''}`} aria-label="Tipe emas" value={di.goldType} onChange={e => setType(it.id, e.target.value as GoldType)}><option value="ANYAR">Anyar</option><option value="RANDOM">Random</option></select></td>
                      <td className="r"><input className={`in num ${di.ujroh !== it.ujroh ? 'dirty' : ''}`} inputMode="numeric" aria-label="Ujroh per keping" value={di.ujroh.toLocaleString('id-ID')} onChange={e => setUj(it.id, e.target.value)} /></td>
                      <td className="r num hide-m">{rp(it.price - di.ujroh)}</td>
                      <td className="r num">{rp(it.price * it.qty)}</td>
                    </tr>); })}
                </tbody>
                <tfoot><tr><td colSpan={3}>Total terkunci <span className="lock" style={{ fontWeight: 400, marginLeft: 6 }}><i className="ph ph-lock-simple" />harga dikunci saat pesanan dibuat</span></td><td className="r num" style={{ fontWeight: 500, color: 'var(--ink-2)' }}>{rp(o.items.reduce((s, i) => s + d.items[i.id].ujroh * i.qty, 0))}</td><td className="hide-m" /><td className="r num">{rp(o.total)}</td></tr></tfoot>
              </table>
            </div>
            {dirty ? (
              <div className="save-bar"><span className="hint"><i className="ph ph-pencil-simple" />{d.txType === 'TITIP_JUAL' ? 'Titip Jual: isi ujroh manual' : 'Terisi dari tarif, bisa diubah'}</span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}><button className="btn btn-ghost btn-sm" onClick={() => setD(freshDraft(o))}>Batal</button><button className="btn btn-primary btn-sm" disabled={pending} onClick={save}>Simpan ujroh</button></span></div>
            ) : <div className="card-b" style={{ paddingTop: 10 }}><span className="hint"><i className="ph ph-info" />Harga emas = harga satuan − ujroh</span></div>}
          </section>
          )}

          <section className="card" data-tour="tf-out">
            <div className="card-h"><h2>Bukti TF keluar</h2>
              {paid && !cancelled && !buying && o.status !== 'SOURCING' && <div className="end"><button className="btn btn-line btn-sm" onClick={() => setBuying(true)}><i className="ph ph-plus" />Catat pembelian</button></div>}</div>
            {buying && <PurchaseForm order={o} suppliers={suppliers} pending={pending} onCancel={() => setBuying(false)}
              onSave={(p, fresh) => run(`Pembelian dicatat. Kas keluar ${rp(p.reduce((s, x) => s + x.amount, 0))} tercatat.`, 'ph-storefront', 'CATAT_PEMBELIAN', () => addPurchases(o.id, p, fresh), () => setBuying(false))} />}
            <div style={{ marginTop: 10 }}>
              {o.purchases.length ? o.purchases.map(p => (
                <div className="po" key={p.id}>
                  <span className="doc"><span className="ic" style={{ width: 32, height: 32 }}><i className="ph ph-storefront" /></span></span>
                  <div><div className="sup">{p.supplier}</div><div className="small muted">{p.itemId ? o.items.find(i => i.id === p.itemId)?.name : 'Pembelian dari Sourcing'}</div>
                    {p.split.length > 0 && <div className="acc-from">{p.split.map(l => <span className="acc-tag" key={l.accountId}><i className="ph ph-bank" />{accName(l.accountId) ?? 'Rekening'}{p.split.length > 1 && <b className="num">{rp(l.amount)}</b>}</span>)}</div>}</div>
                  <div className="end"><span className="num">{rp(p.amount)}</span>
                    {p.proof ? <button className="tag" style={{ background: 'var(--c-E7F2EA)', color: 'var(--c-22603B)', border: 0, cursor: 'pointer' }} onClick={() => view(p.proof!)}><i className="ph ph-check" />Ada</button>
                      : <button className="btn btn-line btn-sm" disabled={pending} onClick={() => { outTarget.current = p.id; pickOut.current?.click(); }}><i className="ph ph-upload-simple" />Unggah bukti</button>}
                  </div>
                </div>
              )) : <div className="card-b muted small" style={{ paddingTop: 4 }}>{paid && !cancelled ? 'Belum ada pembelian ke supplier. Tekan Catat pembelian supaya laba dan pajak memakai harga beli sebenarnya.' : 'Belum ada pembelian ke supplier untuk pesanan ini.'}</div>}
            </div>
          </section>

          <section className="card" data-tour="riwayat">
            <div className="card-h"><h2>Riwayat status</h2></div>
            <ol className="timeline">
              {o.events.slice().reverse().map((e, i) => (
                <li key={i}><span className="b" style={{ background: DOT[STATUS[e.status].tone] }} />
                  <div><div style={{ fontWeight: 500 }}>{STATUS[e.status].label}</div><div className="by">{e.by}</div></div>
                  <span className="w">{t(e.at)}</span></li>
              ))}
            </ol>
          </section>
        </div>

        <div className="col sticky">
          <section className="card total-card" ref={totalRef} onMouseEnter={() => tl.current?.pause()} onMouseLeave={() => tl.current?.resume()}>
            {justPaid && <button className="paid-stamp" ref={stampRef} title="Klik untuk melewati atau memutar ulang"
              onClick={() => { const t = tl.current; if (!t) return; if (t.progress() < 1) t.progress(1); else t.restart(); }}>LUNAS</button>}
            <div className="card-b">
              <div className="small muted">Total transfer</div>
              <div className="big num">{o.status === 'MENUNGGU_PEMBAYARAN' ? <span className="hl">{rp(o.total)}</span> : rp(o.total)}</div>
              <span className="lock"><i className="ph ph-lock-simple" />Total terkunci</span>
              {justPaid && <div className="paid-cash">Kas masuk <b className="num" ref={cashRef}>+{rp(o.total)}</b></div>}
              <div className="divider" />
              <dl className="kv">
                <dt>Ujroh tarif</dt><dd className="num">{rp(ujrohTarif)}</dd>
                <dt>Modal {anyEst ? '(estimasi)' : ''}</dt><dd className="num">{rp(modalTotal)}</dd>
                <dt>Ujroh riil</dt><dd className={`num ${o.total - modalTotal >= 0 ? 'pos' : 'neg'}`}>{rp(o.total - modalTotal)}</dd>
              </dl>
              {(paid || (cancelled && o.paidAt)) && <>
                <div className="divider" />
                <dl className="kv">
                  <dt>Dibayar</dt><dd>{o.paidAt && now !== null ? full(o.paidAt) : '—'}</dd>
                  <dt>Diverifikasi</dt><dd>{o.verifiedBy || '—'}</dd>
                  {o.paySplit.length > 0 && <><dt>Masuk ke</dt><dd className="acc-from">{o.paySplit.map(l => <span className="acc-tag" key={l.accountId}><i className="ph ph-bank" />{accName(l.accountId) ?? 'Rekening'}{o.paySplit.length > 1 && <b className="num">{rp(l.amount)}</b>}</span>)}</dd></>}
                  <dt>Bukti bayar</dt><dd>{o.proof ? <button className="code-link" style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }} onClick={() => view(o.proof!)}>{o.proof.split('/').pop()}</button>
                    : <button className="btn btn-line btn-sm" disabled={pending} onClick={() => pickIn.current?.click()}><i className="ph ph-upload-simple" />Unggah bukti</button>}</dd>
                </dl>
              </>}
            </div>
          </section>

          <section className="card" data-tour="pelanggan">
            <div className="card-h"><h2>Pelanggan</h2></div>
            <div className="card-b">
              <dl className="kv">
                <dt>Nama</dt><dd style={{ fontWeight: 500 }}>{o.customer.name}</dd>
                <dt>No HP</dt><dd className="mono">{o.customer.phone}</dd>
                <dt>Alamat</dt><dd>{o.customer.address}{o.customer.postal && <div className="muted small num">{o.customer.postal}</div>}</dd>
                <dt>Catatan</dt><dd>{o.customer.note || <span className="muted">—</span>}</dd>
              </dl>
            </div>
          </section>

          <section className="card" data-tour="dokumen">
            <div className="card-h"><h2>Dokumen</h2></div>
            <div className="card-b" style={{ paddingTop: 4 }}>
              <div className="doc">
                <span className="ic"><i className="ph ph-receipt" /></span>
                <div><div className="tt">Invoice pelanggan</div><div className="ds">{paid ? 'Harga emas dasar + ujroh, tanpa harga supplier' : 'Tersedia setelah pembayaran'}</div></div>
                <div className="end">{paid && <>{dlBtn('pelanggan', 'png')}{dlBtn('pelanggan', 'pdf')}</>}</div>
              </div>
              <div className="doc" style={{ flexWrap: 'wrap' }}>
                <span className="ic"><i className="ph ph-bank" /></span>
                <div><div className="tt">Invoice pajak</div><div className="ds">{anyEst ? <span className="tag tag-accent" style={{ height: 18 }}>harga supplier estimasi</span> : anyAlloc ? <span className="tag" style={{ height: 18 }}>modal dialokasikan</span> : 'Modal riil per gramasi'}</div></div>
                <div className="end">{dlBtn('pajak', 'png')}{dlBtn('pajak', 'pdf')}</div>
                <div className="tax-wrap"><table className="tax">
                  <thead><tr><th>Gram</th><th>Modal</th><th>Jual</th><th>Laba<Info>Per keping. Modal = harga beli supplier (estimasi kalau belum dibeli).</Info></th></tr></thead>
                  <tbody>
                    {o.items.map(it => { const m = Math.round(mb[it.id].modal / it.qty), u = it.price - m; return <tr key={it.id}><td>{gramTxt(it.gram)} <span className="muted">× {it.qty}</span></td><td className="num" title={rp(m)}>{rpShort(m)}</td><td className="num" title={rp(it.price)}>{rpShort(it.price)}</td><td className={`num ${tone(u)}`} title={rpMinus(u)}>{rpSigned(u)}</td></tr>; })}
                    <tr><td>Total</td><td className="num" title={rp(modalTotal)}>{rpShort(modalTotal)}</td><td className="num" title={rp(o.total)}>{rpShort(o.total)}</td><td className={`num ${tone(o.total - modalTotal)}`} title={rpMinus(o.total - modalTotal)}>{rpSigned(o.total - modalTotal)}</td></tr>
                  </tbody>
                </table></div>
              </div>
            </div>
          </section>

          {!['SELESAI', 'DIBATALKAN'].includes(o.status) && (
            <div className="cancel-row">
              <button className="btn btn-ghost danger-text" disabled={pending} onClick={cancel}>Batalkan pesanan…</button>
              <span className="hint">{paid ? 'Refund bisa langsung dicatat ke Buku Kas.' : 'Alasan wajib diisi.'}</span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { currentAdmin, isDemo } from '@/lib/data';
import type { GoldType, TxType } from '@/lib/domain';

export type Result = { ok: true } | { ok: false; message: string };
const DEMO: Result = { ok: false, message: 'Mode demo: hubungkan Supabase untuk menyimpan perubahan.' };

async function adminClient() {
  const me = await currentAdmin();
  if (!me?.isAdmin) throw new Error('Akses ditolak');
  return { sb: await supabaseServer(), email: me.email };
}
async function audit(sb: Awaited<ReturnType<typeof supabaseServer>>, actor: string, action: string, description: string) {
  await sb.from('audit_logs').insert({ actor, action, description });
}
/** Proof files live at in|out/<id>/<file> inside the private bucket. */
const PROOF_PATH = /^(in|out)\/[\w.-]+\/[\w.-]+$/;
const fail = (e: unknown): Result => ({ ok: false, message: e instanceof Error ? e.message : 'Gagal menyimpan.' });

// ---------- auth ----------
/** Where to go after login: only a path on this site. Rejects //host and /\host (browsers read both as another host). */
function safeNext(to: string) {
  return /^\/(?![\/\\])[^\s]*$/.test(to) && !to.includes('\\') ? to : '/';
}
export async function signIn(form: FormData) {
  const to = String(form.get('redirect') || '/');
  const sb = await supabaseServer();
  const { error } = await sb.auth.signInWithPassword({ email: String(form.get('email')), password: String(form.get('password')) });
  if (error) redirect(`/masuk?error=1&redirect=${encodeURIComponent(safeNext(to))}`);
  redirect(safeNext(to));
}
export async function signOut() {
  if (!isDemo()) { const sb = await supabaseServer(); await sb.auth.signOut(); }
  redirect('/masuk');
}

// ---------- orders ----------
/** PSD-2: mark paid (with or without proof). The status trigger writes history and the cash-in entry. */
export async function confirmPayment(orderId: string, proofPath: string | null): Promise<Result> {
  if (isDemo()) return DEMO;
  if (proofPath !== null && !PROOF_PATH.test(proofPath)) return { ok: false, message: 'Lokasi berkas tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const { data: o, error } = await sb.from('orders').update({ status: 'DIBAYAR', paid_at: new Date().toISOString(), verified_by: email, payment_proof: proofPath })
      .eq('id', orderId).eq('status', 'MENUNGGU_PEMBAYARAN').select('code, total').single();
    if (error) throw new Error(error.message);
    await audit(sb, email, 'VERIFIKASI_PEMBAYARAN', `${o.code} dibayar ${o.total}${proofPath ? ' dengan bukti' : ' tanpa foto bukti'}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** PSD-9: cancel with a required reason. Refunds are recorded by hand as a manual cash entry. */
export async function cancelOrder(orderId: string, reason: string, refund = false): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!reason.trim()) return { ok: false, message: 'Alasan pembatalan wajib diisi.' };
  try {
    const { sb, email } = await adminClient();
    const { data: o, error } = await sb.from('orders').update({ status: 'DIBATALKAN', cancel_reason: reason.trim() })
      .eq('id', orderId).not('status', 'in', '(SELESAI,DIBATALKAN)').select('id, code, total, paid_at').single();
    if (error) throw new Error(error.message);
    await audit(sb, email, 'BATALKAN_PESANAN', `${o.code}: ${reason.trim()}`);
    // Keep the cash book honest: a refund of a paid order goes out as a manual cash entry tied to the order.
    if (refund && o.paid_at) {
      const { error: e2 } = await sb.from('cash_transactions').insert({ type: 'OUT', source: 'Manual', amount: o.total, description: `Refund ${o.code} ke pelanggan`, order_id: o.id, created_by: email });
      if (e2) throw new Error(`Pesanan dibatalkan, tetapi refund gagal dicatat: ${e2.message}. Catat manual di Buku Kas.`);
      await audit(sb, email, 'ENTRI_KAS_MANUAL', `Refund ${o.code} ${o.total}`);
    }
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** PSD-4: transaction type, gold type and ujroh per piece. The locked total never changes. */
export async function saveUjroh(orderId: string, txType: TxType, items: { id: string; goldType: GoldType; ujroh: number }[]): Promise<Result> {
  if (isDemo()) return DEMO;
  try {
    const { sb, email } = await adminClient();
    const { data: o, error } = await sb.from('orders').update({ tx_type: txType }).eq('id', orderId).select('code').single();
    if (error) throw new Error(error.message);
    for (const it of items) {
      if (!Number.isFinite(it.ujroh) || it.ujroh < 0) throw new Error('Ujroh tidak valid.');
      const { error: e2 } = await sb.from('order_items').update({ gold_type: it.goldType, ujroh: Math.round(it.ujroh) }).eq('id', it.id).eq('order_id', orderId);
      if (e2) throw new Error(e2.message);
    }
    await audit(sb, email, 'SET_UJROH', `${o.code}: ${txType}, ${items.length} item`);
    revalidatePath(`/pesanan/${orderId}`);
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Record an uploaded proof path (the browser uploads the file to the private `proofs` bucket first). */
export async function setProof(kind: 'in' | 'out', id: string, path: string): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!PROOF_PATH.test(path)) return { ok: false, message: 'Lokasi berkas tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    if (kind === 'in') {
      const { data: o, error } = await sb.from('orders').update({ payment_proof: path }).eq('id', id).select('id, code').single();
      if (error) throw new Error(error.message);
      await audit(sb, email, 'UPLOAD_BUKTI_TF_MASUK', o.code);
      revalidatePath(`/pesanan/${o.id}`);
    } else {
      const { data: p, error } = await sb.from('purchases').update({ proof: path }).eq('id', id).select('order_id, supplier').single();
      if (error) throw new Error(error.message);
      await audit(sb, email, 'UPLOAD_BUKTI_TF_KELUAR', `pembelian ke ${p.supplier}`);
      revalidatePath(`/pesanan/${p.order_id}`);
    }
    return { ok: true };
  } catch (e) { return fail(e); }
}

/** Short-lived link to a private proof (60 seconds). */
export async function proofUrl(path: string): Promise<string | null> {
  if (isDemo()) return null;
  const { sb } = await adminClient();
  const { data } = await sb.storage.from('proofs').createSignedUrl(path, 60);
  return data?.signedUrl ?? null;
}

// ---------- cash ----------
/** KAS-4: manual entry. Never editable or deletable afterwards (RLS allows insert of source 'Manual' only). */
export async function addManualCash(entry: { type: 'IN' | 'OUT'; amount: number; desc: string; date: string }): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!(entry.amount > 0)) return { ok: false, message: 'Jumlah harus lebih dari 0.' };
  if (!entry.desc.trim()) return { ok: false, message: 'Deskripsi wajib diisi.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return { ok: false, message: 'Tanggal wajib diisi.' };
  try {
    const { sb, email } = await adminClient();
    const today = new Date().toISOString().slice(0, 10);
    const at = entry.date === today ? new Date().toISOString() : `${entry.date}T05:00:00Z`;
    const { error } = await sb.from('cash_transactions').insert({ type: entry.type, source: 'Manual', amount: Math.round(entry.amount), description: entry.desc.trim(), created_by: email, created_at: at });
    if (error) throw new Error(error.message);
    await audit(sb, email, 'ENTRI_KAS_MANUAL', `${entry.type === 'IN' ? 'masuk' : 'keluar'} ${Math.round(entry.amount)}: ${entry.desc.trim()}`);
    revalidatePath('/kas');
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- order creation and the status path ----------
export type NewItem = { name: string; gram: number; qty: number; price: number; goldType: GoldType; ujroh: number; needsSourcing: boolean };
export type NewOrder = {
  source: 'manual' | 'wa'; txType: TxType;
  customer: { name: string; phone: string; address: string; postal: string; note: string };
  items: NewItem[];
};

/** Create an order typed in by an admin (manual form or pasted WhatsApp text). It always starts unpaid,
 *  so confirming payment later writes the cash entry through the database trigger. */
export async function createOrder(o: NewOrder): Promise<Result & { id?: string }> {
  if (isDemo()) return DEMO;
  const c = o.customer;
  if (!c.name.trim()) return { ok: false, message: 'Nama pelanggan wajib diisi.' };
  if (!/^0\d{8,13}$/.test(c.phone.replace(/[\s-]/g, ''))) return { ok: false, message: 'No HP harus diawali 0, 9–14 digit.' };
  if (!o.items.length) return { ok: false, message: 'Tambahkan minimal satu barang.' };
  for (const it of o.items) {
    if (!it.name.trim()) return { ok: false, message: 'Nama barang wajib diisi.' };
    if (!(it.gram > 0) || !(it.qty >= 1) || !Number.isInteger(it.qty)) return { ok: false, message: `Gramasi dan jumlah ${it.name} tidak valid.` };
    if (!(it.price > 0)) return { ok: false, message: `Harga ${it.name} wajib diisi.` };
    if (!(it.ujroh >= 0) || it.ujroh > it.price) return { ok: false, message: `Ujroh ${it.name} tidak valid.` };
  }
  try {
    const { sb, email } = await adminClient();
    const total = o.items.reduce((s, i) => s + Math.round(i.price) * i.qty, 0);
    const { data: row, error } = await sb.from('orders').insert({
      source: o.source, tx_type: o.txType, status: 'MENUNGGU_PEMBAYARAN', total,
      customer_name: c.name.trim(), customer_phone: c.phone.replace(/[\s-]/g, ''), customer_address: c.address.trim() || '-',
      customer_postal: c.postal.trim() || null, customer_note: c.note.trim() || null,
    }).select('id, code').single();
    if (error) throw new Error(error.message);
    const { error: e2 } = await sb.from('order_items').insert(o.items.map(i => ({
      order_id: row.id, name: i.name.trim(), gram: i.gram, qty: i.qty, unit_price: Math.round(i.price), ujroh: Math.round(i.ujroh),
      gold_type: i.goldType, needs_sourcing: o.source === 'manual' && i.needsSourcing,
    })));
    if (e2) { await sb.from('orders').delete().eq('id', row.id); throw new Error(e2.message); }
    await sb.from('order_events').insert({ order_id: row.id, status: 'MENUNGGU_PEMBAYARAN', actor: email });
    await audit(sb, email, 'BUAT_PESANAN', `${row.code} ${o.source === 'wa' ? 'dari teks WA' : 'manual'}, ${total}`);
    revalidatePath('/', 'layout');
    return { ok: true, id: String(row.id) };
  } catch (e) { return fail(e); }
}

export type Step =
  | { to: 'SOURCING' }
  | { to: 'DIBELI'; purchases: { itemId: string | null; supplier: string; amount: number }[] }
  | { to: 'TIBA_DI_KANTOR'; courier: string; tracking: string; cost: number }
  | { to: 'DIKIRIM'; courier: string; tracking: string; cost: number }
  | { to: 'SELESAI' };

// Allowed moves. WhatsApp orders go straight from paid to done.
const FROM: Record<Step['to'], string[]> = {
  SOURCING: ['DIBAYAR'], DIBELI: ['SOURCING'], TIBA_DI_KANTOR: ['DIBELI'],
  DIKIRIM: ['DIBAYAR', 'TIBA_DI_KANTOR'], SELESAI: ['DIKIRIM', 'DIBAYAR'],
};
const AUDIT: Record<Step['to'], string> = { SOURCING: 'MULAI_SOURCING', DIBELI: 'CATAT_PEMBELIAN', TIBA_DI_KANTOR: 'BARANG_TIBA', DIKIRIM: 'KIRIM_PESANAN', SELESAI: 'SELESAIKAN_PESANAN' };

/** Move an order one step along its path, recording what that step needs (purchases, shipments). */
export async function advanceOrder(orderId: string, step: Step): Promise<Result> {
  if (isDemo()) return DEMO;
  try {
    const { sb, email } = await adminClient();
    const { data: o, error } = await sb.from('orders').select('id, code, status, source, order_items(id, needs_sourcing)').eq('id', orderId).single();
    if (error) throw new Error(error.message);
    if (!FROM[step.to].includes(o.status)) return { ok: false, message: 'Status pesanan sudah berubah. Muat ulang halaman.' };
    const sourcing = o.order_items.some((i: { needs_sourcing: boolean }) => i.needs_sourcing);
    if (step.to === 'SOURCING' && !sourcing) return { ok: false, message: 'Semua barang ready stock, tidak perlu sourcing.' };
    if (step.to === 'DIKIRIM' && o.status === 'DIBAYAR' && sourcing) return { ok: false, message: 'Selesaikan sourcing dulu.' };
    if (step.to === 'SELESAI' && o.status === 'DIBAYAR' && o.source !== 'wa') return { ok: false, message: 'Pesanan manual harus dikirim dulu.' };

    const patch: Record<string, unknown> = { status: step.to };
    if (step.to === 'SOURCING') {
      const { data: s } = await sb.from('settings').select('sourcing_deadline_hours').eq('id', 1).maybeSingle();
      patch.sourcing_deadline = new Date(Date.now() + (s?.sourcing_deadline_hours ?? 24) * 36e5).toISOString();
    }
    if (step.to === 'DIBELI') {
      if (!step.purchases.length) return { ok: false, message: 'Catat minimal satu pembelian.' };
      for (const p of step.purchases) if (!p.supplier.trim() || !(p.amount > 0)) return { ok: false, message: 'Supplier dan nominal pembelian wajib diisi.' };
      const { error: e } = await sb.from('purchases').insert(step.purchases.map(p => ({ order_id: o.id, order_item_id: p.itemId ? Number(p.itemId) : null, supplier: p.supplier.trim(), amount: Math.round(p.amount), created_by: email })));
      if (e) throw new Error(e.message);
    }
    if (step.to === 'TIBA_DI_KANTOR' || step.to === 'DIKIRIM') {
      if (step.to === 'DIKIRIM' && (!step.courier.trim() || !step.tracking.trim())) return { ok: false, message: 'Kurir dan nomor resi wajib diisi.' };
      if (!(step.cost >= 0)) return { ok: false, message: 'Ongkir tidak valid.' };
      const { error: e } = await sb.from('shipments').upsert({ order_id: o.id, leg: step.to === 'DIKIRIM' ? 2 : 1, courier: step.courier.trim() || null, tracking: step.tracking.trim() || null, cost: Math.round(step.cost) }, { onConflict: 'order_id,leg' });
      if (e) throw new Error(e.message);
    }
    const { error: e3 } = await sb.from('orders').update(patch).eq('id', o.id).eq('status', o.status);
    if (e3) throw new Error(e3.message);
    await audit(sb, email, AUDIT[step.to], `${o.code}: ${o.status} → ${step.to}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

// ---------- settings (PRD SET-1, SET-2, SET-4) ----------
export type SettingsInput = { brand: string; whatsapp: string; deadlineHours: number; buybackSpread: number; senderName: string; senderPhone: string; senderPostal: string; senderAddress: string };

export async function saveSettings(v: SettingsInput): Promise<Result> {
  if (isDemo()) return DEMO;
  const wa = v.whatsapp.replace(/\D/g, '').replace(/^0/, '62'), phone = v.senderPhone.replace(/[^\d]/g, '');
  if (!v.brand.trim()) return { ok: false, message: 'Nama merek wajib diisi.' };
  if (wa && !/^62\d{8,13}$/.test(wa)) return { ok: false, message: 'Nomor WhatsApp admin harus format 62…, 10–15 digit.' };
  if (!Number.isInteger(v.deadlineHours) || v.deadlineHours < 1) return { ok: false, message: 'Tenggat sourcing minimal 1 jam.' };
  if (!Number.isInteger(v.buybackSpread) || v.buybackSpread < 0) return { ok: false, message: 'Selisih beli-balik tidak boleh negatif.' };
  if (v.senderPostal && !/^\d{5}$/.test(v.senderPostal)) return { ok: false, message: 'Kode pos pengirim harus 5 digit.' };
  try {
    const { sb, email } = await adminClient();
    const { error } = await sb.from('settings').upsert({
      id: 1, brand_name: v.brand.trim(), admin_whatsapp: wa || null, sourcing_deadline_hours: v.deadlineHours, buyback_spread_per_gram: v.buybackSpread,
      sender_name: v.senderName.trim() || null, sender_phone: phone || null, sender_postal: v.senderPostal || null, sender_address: v.senderAddress.trim() || null,
    });
    if (error) throw new Error(error.message);
    await audit(sb, email, 'UPDATE_SETTINGS', `merek ${v.brand.trim()}, tenggat ${v.deadlineHours} jam`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e); }
}

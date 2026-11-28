'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { supabaseServer } from '@/lib/supabase/server';
import { currentAdmin, isDemo } from '@/lib/data';
import { checkSplit, stamp } from '@/lib/money';
import { logError } from '@/lib/errors';
import { norm, tariff, type GoldType, type TxType, type SplitLeg, type Status } from '@/lib/domain';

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
/** A failed save: the admin sees the message, and it is kept in app_errors (Pengaturan, Catatan error). */
async function fail(e: unknown, place: string): Promise<Result> {
  const message = e instanceof Error ? e.message : 'Gagal menyimpan.';
  await logError({ kind: 'action', place, message, stack: e instanceof Error ? e.stack : undefined });
  return { ok: false, message };
}
const ACC_ID = /^\d+$/;
/** Account legs for one payment: whole rupiah, positive, real account ids, adding up to the total. Empty = no accounts set up yet. */
const toJson = (split: SplitLeg[]) => split.length ? split.map(l => ({ account_id: Number(l.accountId), amount: l.amount })) : null;
type SB = Awaited<ReturnType<typeof supabaseServer>>;
/** Supplier ids for these names. Names not in the data yet are added only when the admin confirmed them (create). */
async function supplierIds(sb: SB, names: string[], create: string[]): Promise<Map<string, number>> {
  const want = [...new Set(names.map(norm).filter(Boolean))];
  const ids = new Map<string, number>();
  if (!want.length) return ids;
  const { data } = await sb.from('suppliers').select('id, name');
  (data ?? []).forEach(x => ids.set(norm(x.name), x.id));
  const add = [...new Set(create.map(n => n.trim()).filter(n => n && want.includes(norm(n)) && !ids.has(norm(n))))];
  if (add.length) {
    const { data: rows, error } = await sb.from('suppliers').insert(add.map(name => ({ name }))).select('id, name');
    if (error) throw new Error(error.message);
    (rows ?? []).forEach(x => ids.set(norm(x.name), x.id));
  }
  return ids;
}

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
export async function confirmPayment(orderId: string, proofPath: string | null, split: SplitLeg[] = []): Promise<Result> {
  if (isDemo()) return DEMO;
  if (proofPath !== null && !PROOF_PATH.test(proofPath)) return { ok: false, message: 'Lokasi berkas tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const { data: cur, error: e0 } = await sb.from('orders').select('total').eq('id', orderId).single();
    if (e0) throw new Error(e0.message);
    const bad = checkSplit(split, Number(cur.total));
    if (bad) return { ok: false, message: bad };
    // The status trigger writes one cash-in entry per account in pay_split.
    const { data: o, error } = await sb.from('orders').update({ status: 'DIBAYAR', paid_at: new Date().toISOString(), verified_by: email, payment_proof: proofPath, pay_split: toJson(split) })
      .eq('id', orderId).eq('status', 'MENUNGGU_PEMBAYARAN').select('code, total').single();
    if (error) throw new Error(error.message);
    await audit(sb, email, 'VERIFIKASI_PEMBAYARAN', `${o.code} dibayar ${o.total}${proofPath ? ' dengan bukti' : ' tanpa foto bukti'}${split.length > 1 ? `, dibagi ke ${split.length} rekening` : ''}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'confirmPayment'); }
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
    // The refund leaves from the same accounts the payment came in through, in the same amounts.
    if (refund && o.paid_at) {
      const { data: ins } = await sb.from('cash_transactions').select('amount, account_id').eq('order_id', o.id).eq('source', 'Pembayaran Pesanan').eq('type', 'IN');
      const legs = (ins ?? []).filter(x => x.account_id);
      const rows = legs.length && legs.reduce((t, x) => t + Number(x.amount), 0) === Number(o.total)
        ? legs.map((x, k) => ({ type: 'OUT', source: 'Manual', amount: Number(x.amount), account_id: x.account_id, order_id: o.id, created_by: email,
          description: `Refund ${o.code} ke pelanggan${legs.length > 1 ? ` · bagian ${k + 1} dari ${legs.length}` : ''}` }))
        : [{ type: 'OUT', source: 'Manual', amount: o.total, description: `Refund ${o.code} ke pelanggan`, order_id: o.id, created_by: email }];
      const { error: e2 } = await sb.from('cash_transactions').insert(rows);
      if (e2) throw new Error(`Pesanan dibatalkan, tetapi refund gagal dicatat: ${e2.message}. Catat manual di Buku Kas.`);
      await audit(sb, email, 'ENTRI_KAS_MANUAL', `Refund ${o.code} ${o.total}`);
    }
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'cancelOrder'); }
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
  } catch (e) { return fail(e, 'saveUjroh'); }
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
  } catch (e) { return fail(e, 'setProof'); }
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
export async function addManualCash(entry: { type: 'IN' | 'OUT'; amount: number; desc: string; date: string; accountId?: string | null; fee?: boolean }): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!(entry.amount > 0)) return { ok: false, message: 'Jumlah harus lebih dari 0.' };
  if (!entry.desc.trim()) return { ok: false, message: 'Deskripsi wajib diisi.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) return { ok: false, message: 'Tanggal wajib diisi.' };
  if (entry.accountId && !ACC_ID.test(entry.accountId)) return { ok: false, message: 'Rekening tidak valid.' };
  if (entry.fee && (entry.type !== 'OUT' || !entry.accountId)) return { ok: false, message: 'Biaya bank harus keluar dari satu rekening.' };
  try {
    const { sb, email } = await adminClient();
    const { error } = await sb.from('cash_transactions').insert({ type: entry.type, source: entry.fee ? 'Biaya Bank' : 'Manual', amount: Math.round(entry.amount), description: entry.desc.trim(),
      created_by: email, created_at: stamp(entry.date), account_id: entry.accountId ? Number(entry.accountId) : null });
    if (error) throw new Error(error.message);
    await audit(sb, email, entry.fee ? 'BIAYA_BANK' : 'ENTRI_KAS_MANUAL', `${entry.type === 'IN' ? 'masuk' : 'keluar'} ${Math.round(entry.amount)}: ${entry.desc.trim()}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'addManualCash'); }
}

/** Money moved between the business's own accounts: one entry out, one in, sharing a transfer id. Not income or spending. */
export async function addTransfer(t: { from: string; to: string; amount: number; date: string; desc: string }): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!ACC_ID.test(t.from) || !ACC_ID.test(t.to)) return { ok: false, message: 'Pilih rekening asal dan tujuan.' };
  if (t.from === t.to) return { ok: false, message: 'Rekening asal dan tujuan harus berbeda.' };
  if (!(t.amount > 0)) return { ok: false, message: 'Jumlah harus lebih dari 0.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(t.date)) return { ok: false, message: 'Tanggal wajib diisi.' };
  try {
    const { sb, email } = await adminClient();
    const { data: acc, error: e0 } = await sb.from('bank_accounts').select('id, name').in('id', [Number(t.from), Number(t.to)]);
    if (e0) throw new Error(e0.message);
    const name = (id: string) => acc?.find(a => String(a.id) === id)?.name ?? 'rekening';
    const id = crypto.randomUUID(), at = stamp(t.date), amount = Math.round(t.amount), note = t.desc.trim();
    const { error } = await sb.from('cash_transactions').insert([
      { type: 'OUT', source: 'Pindah Dana', amount, account_id: Number(t.from), transfer_id: id, created_by: email, created_at: at, description: note || `Pindah dana ke ${name(t.to)}` },
      { type: 'IN', source: 'Pindah Dana', amount, account_id: Number(t.to), transfer_id: id, created_by: email, created_at: at, description: note || `Pindah dana dari ${name(t.from)}` },
    ]);
    if (error) throw new Error(error.message);
    await audit(sb, email, 'PINDAH_DANA', `${amount} dari ${name(t.from)} ke ${name(t.to)}${note ? `: ${note}` : ''}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'addTransfer'); }
}

/** Tag an older, untagged entry with its account. The amount, date and description never change. */
export async function tagCashAccount(entryId: string, accountId: string): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!ACC_ID.test(entryId) || !ACC_ID.test(accountId)) return { ok: false, message: 'Data tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const { data, error } = await sb.rpc('set_cash_account', { p_id: Number(entryId), p_account: Number(accountId) });
    if (error) throw new Error(error.message);
    if (!data) return { ok: false, message: 'Entri ini sudah punya rekening.' };
    await audit(sb, email, 'TANDAI_REKENING', `entri kas ${entryId} ke rekening ${accountId}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'tagCashAccount'); }
}

// ---------- bank accounts ----------
export type AccountInput = { id?: string; name: string; last4: string; holder: string; opening: number; openingDate: string; active: boolean; sort: number };

export async function saveAccount(a: AccountInput): Promise<Result> {
  if (isDemo()) return DEMO;
  const name = a.name.trim(), last4 = a.last4.replace(/\D/g, '');
  if (!name) return { ok: false, message: 'Nama bank wajib diisi.' };
  if (last4 && last4.length !== 4) return { ok: false, message: 'Isi 4 digit terakhir nomor rekening saja.' };
  if (!Number.isInteger(a.opening)) return { ok: false, message: 'Saldo awal tidak valid.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.openingDate)) return { ok: false, message: 'Tanggal mulai wajib diisi.' };
  if (a.id && !ACC_ID.test(a.id)) return { ok: false, message: 'Rekening tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    // Start of that calendar day in WIB, so every entry of the day counts.
    const row = { name, last4: last4 || null, holder: a.holder.trim() || null, opening_balance: a.opening, opening_at: `${a.openingDate}T00:00:00+07:00`, active: a.active, sort: a.sort };
    const { error } = a.id ? await sb.from('bank_accounts').update(row).eq('id', Number(a.id)) : await sb.from('bank_accounts').insert(row);
    if (error) throw new Error(error.message);
    await audit(sb, email, a.id ? 'UBAH_REKENING' : 'TAMBAH_REKENING', `${name}${last4 ? ` ··${last4}` : ''}, saldo awal ${a.opening} per ${a.openingDate}${a.active ? '' : ', nonaktif'}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'saveAccount'); }
}

/** End-of-day closing: what Lantak says and what m-banking shows, per account. Saved once per day and account. */
export async function closeDay(day: string, rows: { accountId: string; system: number; bank: number; note: string }[]): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, message: 'Tanggal tidak valid.' };
  if (!rows.length) return { ok: false, message: 'Isi saldo minimal satu rekening.' };
  for (const x of rows) if (!ACC_ID.test(x.accountId) || !Number.isInteger(x.system) || !Number.isInteger(x.bank)) return { ok: false, message: 'Saldo tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const { error } = await sb.from('cash_closings').insert(rows.map(x => ({ day, account_id: Number(x.accountId), system_balance: x.system, bank_balance: x.bank, note: x.note.trim() || null, closed_by: email })));
    if (error) throw new Error(error.code === '23505' ? 'Hari ini sudah ditutup untuk rekening tersebut.' : error.message);
    const off = rows.filter(x => x.bank !== x.system);
    await audit(sb, email, 'TUTUP_HARI', `${day}: ${rows.length} rekening${off.length ? `, ${off.length} selisih` : ', semua cocok'}`);
    revalidatePath('/kas');
    return { ok: true };
  } catch (e) { return fail(e, 'closeDay'); }
}

// ---------- order creation and the status path ----------
export type NewItem = { name: string; gram: number; qty: number; price: number; goldType: GoldType; ujroh: number; needsSourcing: boolean };
export type NewOrder = {
  source: 'manual' | 'wa'; txType: TxType;
  customer: { name: string; phone: string; address: string; postal: string; note: string };
  items: NewItem[];
  customerId?: string | null;          // an existing customer picked in the form
  saveCustomer?: boolean;              // add the new customer, or update the picked one, in Data
  newProducts?: string[];              // item names the admin confirmed adding to Data
};

/** After an order is saved: link (and, if confirmed, add or update) the customer, refresh known products'
 *  last price, and add the products the admin confirmed. Failures here never undo the order. */
async function rememberOrderData(sb: SB, orderId: number, o: NewOrder) {
  const c = o.customer, phone = c.phone.replace(/[\s-]/g, '');
  // The order's note stays with the order; the customer's own note is edited in Data.
  const details = { name: c.name.trim(), phone: /^0\d{8,13}$/.test(phone) ? phone : null, address: c.address.trim() || null, postal: c.postal.trim() || null, updated_at: new Date().toISOString() };
  let cid = o.customerId && ACC_ID.test(o.customerId) ? Number(o.customerId) : null;
  if (!cid && details.phone) { const { data } = await sb.from('customers').select('id').eq('phone', details.phone).maybeSingle(); cid = data?.id ?? null; }
  if (cid && o.saveCustomer) await sb.from('customers').update(details).eq('id', cid);
  if (!cid && o.saveCustomer) { const { data } = await sb.from('customers').insert(details).select('id').single(); cid = data?.id ?? null; }
  if (cid) await sb.from('orders').update({ customer_id: cid }).eq('id', orderId);
  const { data: known } = await sb.from('products').select('id, name');
  const byName = new Map((known ?? []).map(p => [norm(p.name), p.id]));
  for (const it of o.items) { const id = byName.get(norm(it.name)); if (id) await sb.from('products').update({ last_price: Math.round(it.price) }).eq('id', id); }
  const add = o.items.filter(it => (o.newProducts ?? []).some(n => norm(n) === norm(it.name)) && !byName.has(norm(it.name)));
  const seen = new Set<string>();
  const rows = add.filter(it => !seen.has(norm(it.name)) && seen.add(norm(it.name))).map(it => ({ name: it.name.trim(), gram: it.gram, gold_type: it.goldType, last_price: Math.round(it.price) }));
  if (rows.length) await sb.from('products').insert(rows);
}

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
    await rememberOrderData(sb, row.id, o);
    await audit(sb, email, 'BUAT_PESANAN', `${row.code} ${o.source === 'wa' ? 'dari teks WA' : 'manual'}, ${total}`);
    revalidatePath('/', 'layout');
    return { ok: true, id: String(row.id) };
  } catch (e) { return fail(e, 'createOrder'); }
}

export type NewPurchase = { itemId: string | null; supplier: string; amount: number; split: SplitLeg[] };

/** Record supplier purchases on any paid, not cancelled order, without moving its status (ready stock, WhatsApp
 *  orders, a purchase recorded late). The purchase trigger writes the cash-out entries. */
export async function addPurchases(orderId: string, purchases: NewPurchase[], newSuppliers: string[] = []): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!purchases.length) return { ok: false, message: 'Catat minimal satu pembelian.' };
  for (const p of purchases) {
    if (!p.supplier.trim() || !(p.amount > 0) || !Number.isInteger(Math.round(p.amount))) return { ok: false, message: 'Supplier dan nominal pembelian wajib diisi.' };
    const bad = checkSplit(p.split ?? [], Math.round(p.amount));
    if (bad) return { ok: false, message: bad };
  }
  try {
    const { sb, email } = await adminClient();
    const { data: o, error } = await sb.from('orders').select('id, code, status, order_items(id)').eq('id', orderId).single();
    if (error) throw new Error(error.message);
    if (['MENUNGGU_PEMBAYARAN', 'DIBATALKAN'].includes(o.status)) return { ok: false, message: 'Pembelian hanya bisa dicatat pada pesanan yang sudah dibayar.' };
    const items = new Set((o.order_items ?? []).map((i: { id: number }) => String(i.id)));
    if (purchases.some(p => p.itemId && !items.has(p.itemId))) return { ok: false, message: 'Barang tidak ada di pesanan ini.' };
    const sids = await supplierIds(sb, purchases.map(p => p.supplier), newSuppliers);
    const { error: e } = await sb.from('purchases').insert(purchases.map(p => ({ order_id: o.id, order_item_id: p.itemId ? Number(p.itemId) : null, supplier: p.supplier.trim(),
      amount: Math.round(p.amount), created_by: email, pay_split: toJson(p.split ?? []), supplier_id: sids.get(norm(p.supplier)) ?? null })));
    if (e) throw new Error(e.message);
    await audit(sb, email, 'CATAT_PEMBELIAN', `${o.code}: ${purchases.map(p => `${p.supplier.trim()} ${Math.round(p.amount)}`).join(', ')}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'addPurchases'); }
}

export type Step =
  | { to: 'SOURCING' }
  | { to: 'DIBELI'; purchases: NewPurchase[]; newSuppliers?: string[] }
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
      for (const p of step.purchases) {
        if (!p.supplier.trim() || !(p.amount > 0)) return { ok: false, message: 'Supplier dan nominal pembelian wajib diisi.' };
        const bad = checkSplit(p.split ?? [], Math.round(p.amount));
        if (bad) return { ok: false, message: bad };
      }
      // The purchase trigger writes one cash-out entry per account in pay_split.
      const sids = await supplierIds(sb, step.purchases.map(p => p.supplier), step.newSuppliers ?? []);
      const { error: e } = await sb.from('purchases').insert(step.purchases.map(p => ({ order_id: o.id, order_item_id: p.itemId ? Number(p.itemId) : null, supplier: p.supplier.trim(), amount: Math.round(p.amount), created_by: email, pay_split: toJson(p.split ?? []), supplier_id: sids.get(norm(p.supplier)) ?? null })));
      if (e) throw new Error(e.message);
    }
    if (step.to === 'TIBA_DI_KANTOR' || step.to === 'DIKIRIM') {
      if (step.to === 'DIKIRIM' && (!step.courier.trim() || !step.tracking.trim())) return { ok: false, message: 'Kurir dan nomor resi wajib diisi.' };
      if (!(step.cost >= 0)) return { ok: false, message: 'Ongkir tidak valid.' };
      // The customer pays the courier directly: the cost is kept for reference, no cash leaves the business.
      const { error: e } = await sb.from('shipments').upsert({ order_id: o.id, leg: step.to === 'DIKIRIM' ? 2 : 1, courier: step.courier.trim() || null, tracking: step.tracking.trim() || null, cost: Math.round(step.cost),
        paid_by: 'pelanggan', account_id: null }, { onConflict: 'order_id,leg' });
      if (e) throw new Error(e.message);
    }
    const { error: e3 } = await sb.from('orders').update(patch).eq('id', o.id).eq('status', o.status);
    if (e3) throw new Error(e3.message);
    await audit(sb, email, AUDIT[step.to], `${o.code}: ${o.status} → ${step.to}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'advanceOrder'); }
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
  } catch (e) { return fail(e, 'saveSettings'); }
}

// ---------- master data: products, suppliers, customers ----------
export type ProductInput = { id?: string; name: string; gram: number; goldType: GoldType; lastPrice: number | null; active: boolean };
export async function saveProduct(p: ProductInput): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!p.name.trim()) return { ok: false, message: 'Nama barang wajib diisi.' };
  if (!(p.gram > 0)) return { ok: false, message: 'Gramasi harus lebih dari 0.' };
  if (p.lastPrice !== null && !(p.lastPrice > 0)) return { ok: false, message: 'Harga terakhir tidak valid.' };
  if (p.id && !ACC_ID.test(p.id)) return { ok: false, message: 'Data tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const row = { name: p.name.trim(), gram: p.gram, gold_type: p.goldType, last_price: p.lastPrice ? Math.round(p.lastPrice) : null, active: p.active };
    const { error } = p.id ? await sb.from('products').update(row).eq('id', Number(p.id)) : await sb.from('products').insert(row);
    if (error) throw new Error(error.code === '23505' ? 'Barang dengan nama itu sudah ada.' : error.message);
    await audit(sb, email, p.id ? 'UBAH_BARANG' : 'TAMBAH_BARANG', `${row.name} ${row.gram} gr${p.active ? '' : ', nonaktif'}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'saveProduct'); }
}

export type SupplierInput = { id?: string; name: string; phone: string; note: string; active: boolean };
export async function saveSupplier(v: SupplierInput): Promise<Result> {
  if (isDemo()) return DEMO;
  if (!v.name.trim()) return { ok: false, message: 'Nama supplier wajib diisi.' };
  if (v.id && !ACC_ID.test(v.id)) return { ok: false, message: 'Data tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const row = { name: v.name.trim(), phone: v.phone.replace(/[^\d+]/g, '') || null, note: v.note.trim() || null, active: v.active };
    const { error } = v.id ? await sb.from('suppliers').update(row).eq('id', Number(v.id)) : await sb.from('suppliers').insert(row);
    if (error) throw new Error(error.code === '23505' ? 'Supplier dengan nama itu sudah ada.' : error.message);
    await audit(sb, email, v.id ? 'UBAH_SUPPLIER' : 'TAMBAH_SUPPLIER', `${row.name}${v.active ? '' : ', nonaktif'}`);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'saveSupplier'); }
}

export type CustomerInput = { id?: string; name: string; phone: string; address: string; postal: string; note: string };
export async function saveCustomer(v: CustomerInput): Promise<Result> {
  if (isDemo()) return DEMO;
  const phone = v.phone.replace(/[\s-]/g, '');
  if (!v.name.trim()) return { ok: false, message: 'Nama pelanggan wajib diisi.' };
  if (phone && !/^0\d{8,13}$/.test(phone)) return { ok: false, message: 'No HP harus diawali 0, 9–14 digit.' };
  if (v.postal && !/^\d{5}$/.test(v.postal)) return { ok: false, message: 'Kode pos harus 5 digit.' };
  if (v.id && !ACC_ID.test(v.id)) return { ok: false, message: 'Data tidak valid.' };
  try {
    const { sb, email } = await adminClient();
    const row = { name: v.name.trim(), phone: phone || null, address: v.address.trim() || null, postal: v.postal || null, note: v.note.trim() || null, updated_at: new Date().toISOString() };
    const { error } = v.id ? await sb.from('customers').update(row).eq('id', Number(v.id)) : await sb.from('customers').insert(row);
    if (error) throw new Error(error.code === '23505' ? 'No HP itu sudah dipakai pelanggan lain.' : error.message);
    await audit(sb, email, v.id ? 'UBAH_PELANGGAN' : 'TAMBAH_PELANGGAN', row.name);
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) { return fail(e, 'saveCustomer'); }
}

// ---------- import a WhatsApp "perincian order" ----------
export type ImportOrder = {
  customer: string; customerId: string | null; date: string; status: 'MENUNGGU_PEMBAYARAN' | 'DIBAYAR' | 'SELESAI';
  items: { name: string; gram: number; qty: number; price: number; goldType: GoldType; purchases: { supplier: string; amount: number }[] }[];
};
export type ImportInput = { recapDate: string; orders: ImportOrder[]; payAccount: string | null; buyAccount: string | null; newCustomers: string[]; newSuppliers: string[]; newProducts: string[] };

/** Turn a parsed recap into orders: created on their own date, paid on the recap date (with the chosen account),
 *  purchases recorded per item. Each order is saved on its own, so one bad line never blocks the rest. */
export async function importRecap(v: ImportInput): Promise<Result & { created?: number; failed?: string[] }> {
  if (isDemo()) return DEMO;
  const DAY = /^\d{4}-\d{2}-\d{2}$/;
  if (!DAY.test(v.recapDate) || !v.orders.length) return { ok: false, message: 'Tidak ada pesanan untuk diimpor.' };
  if ((v.payAccount && !ACC_ID.test(v.payAccount)) || (v.buyAccount && !ACC_ID.test(v.buyAccount))) return { ok: false, message: 'Rekening tidak valid.' };
  for (const o of v.orders) {
    if (!o.customer.trim() || !DAY.test(o.date) || !o.items.length) return { ok: false, message: `Pesanan ${o.customer || 'tanpa nama'} tidak lengkap.` };
    for (const it of o.items) if (!it.name.trim() || !(it.gram > 0) || !(it.qty >= 1) || !(it.price > 0)) return { ok: false, message: `Barang pesanan ${o.customer} tidak lengkap.` };
  }
  try {
    const { sb, email } = await adminClient();
    const noon = (d: string) => `${d}T12:00:00+07:00`;
    // customers: known ones by id, confirmed new ones added once
    const { data: cs } = await sb.from('customers').select('id, name, phone, address, postal');
    const cust = new Map((cs ?? []).map(c => [norm(c.name), c]));
    for (const name of [...new Set(v.newCustomers.map(n => n.trim()).filter(Boolean))]) {
      if (cust.has(norm(name))) continue;
      const { data } = await sb.from('customers').insert({ name }).select('id, name, phone, address, postal').single();
      if (data) cust.set(norm(name), data);
    }
    const sids = await supplierIds(sb, v.orders.flatMap(o => o.items.flatMap(i => i.purchases.map(p => p.supplier))), v.newSuppliers);
    const { data: known } = await sb.from('products').select('name');
    const have = new Set((known ?? []).map(p => norm(p.name)));
    const addP = new Map<string, { name: string; gram: number; gold_type: GoldType; last_price: number }>();
    v.orders.forEach(o => o.items.forEach(it => { if (v.newProducts.some(n => norm(n) === norm(it.name)) && !have.has(norm(it.name))) addP.set(norm(it.name), { name: it.name.trim(), gram: it.gram, gold_type: it.goldType, last_price: Math.round(it.price) }); }));
    if (addP.size) await sb.from('products').insert([...addP.values()]);

    let created = 0; const failed: string[] = [];
    for (const o of v.orders) {
      const c = o.customerId ? (cs ?? []).find(x => String(x.id) === o.customerId) : cust.get(norm(o.customer));
      const total = o.items.reduce((s, i) => s + Math.round(i.price) * i.qty, 0);
      try {
        const { data: row, error } = await sb.from('orders').insert({ source: 'wa', tx_type: 'TITIP_BELI', status: 'MENUNGGU_PEMBAYARAN', total, created_at: noon(o.date),
          customer_name: c?.name ?? o.customer.trim(), customer_phone: c?.phone ?? '-', customer_address: c?.address ?? '-', customer_postal: c?.postal ?? null, customer_id: c?.id ?? null,
        }).select('id, code').single();
        if (error) throw new Error(error.message);
        const { data: its, error: e2 } = await sb.from('order_items').insert(o.items.map(i => ({ order_id: row.id, name: i.name.trim(), gram: i.gram, qty: i.qty, unit_price: Math.round(i.price),
          ujroh: tariff(i.goldType, i.gram, 'TITIP_BELI') ?? 0, gold_type: i.goldType, needs_sourcing: false }))).select('id');
        if (e2) { await sb.from('orders').delete().eq('id', row.id); throw new Error(e2.message); }
        await sb.from('order_events').insert({ order_id: row.id, status: 'MENUNGGU_PEMBAYARAN', actor: email });
        if (o.status !== 'MENUNGGU_PEMBAYARAN') {
          const { error: e3 } = await sb.from('orders').update({ status: 'DIBAYAR' as Status, paid_at: noon(v.recapDate), verified_by: email,
            pay_split: v.payAccount ? [{ account_id: Number(v.payAccount), amount: total }] : null }).eq('id', row.id);
          if (e3) throw new Error(e3.message);
          const buys = o.items.flatMap((it, k) => it.purchases.filter(p => p.supplier.trim() && p.amount > 0).map(p => ({ order_id: row.id, order_item_id: its?.[k]?.id ?? null, supplier: p.supplier.trim(),
            amount: Math.round(p.amount), created_by: email, created_at: noon(v.recapDate), supplier_id: sids.get(norm(p.supplier)) ?? null,
            pay_split: v.buyAccount ? [{ account_id: Number(v.buyAccount), amount: Math.round(p.amount) }] : null })));
          if (buys.length) { const { error: e4 } = await sb.from('purchases').insert(buys); if (e4) throw new Error(e4.message); }
          if (o.status === 'SELESAI') { const { error: e5 } = await sb.from('orders').update({ status: 'SELESAI' as Status }).eq('id', row.id); if (e5) throw new Error(e5.message); }
        }
        created++;
      } catch (e) { failed.push(`${o.customer}: ${e instanceof Error ? e.message : 'gagal'}`); }
    }
    await audit(sb, email, 'IMPOR_PERINCIAN', `${v.recapDate}: ${created} pesanan${failed.length ? `, ${failed.length} gagal` : ''}`);
    revalidatePath('/', 'layout');
    return failed.length && !created ? { ok: false, message: failed[0] } : { ok: true, created, failed };
  } catch (e) { return fail(e, 'importRecap'); }
}

// ---------- errors seen in the browser ----------
/** A browser error (a crash on a page, an unhandled promise). Kept only when an admin is signed in (RLS). */
export async function reportClientError(e: { message: string; stack?: string; digest?: string; path?: string }) {
  if (isDemo() || typeof e?.message !== 'string') return;
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  await logError({ kind: 'client', place: 'browser', message: e.message, stack: str(e.stack), digest: str(e.digest), path: str(e.path) });
}

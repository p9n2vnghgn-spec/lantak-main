/**
 * Fill a fresh Supabase project with the same invented sample data the demo mode shows.
 *
 *   NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed
 *
 * The service-role key bypasses row level security: keep it in .env.local only, never in
 * Vercel's public env, never in git. The script refuses to run when orders already exist.
 * Cash IN for paid orders is written here; supplier purchases and shipping costs create
 * their cash OUT entries through the database triggers, exactly as in production.
 */
import { createClient } from '@supabase/supabase-js';
import { sampleData } from '../src/lib/sample';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) { console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (in .env.local).'); process.exit(1); }
const sb = createClient(url, key, { auth: { persistSession: false } });
const iso = (t: number) => new Date(t).toISOString();
function must<T>(r: { data: T | null; error: { message: string } | null }, what: string): T {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data as T;
}

async function main() {
  const { count } = await sb.from('orders').select('id', { count: 'exact', head: true });
  if ((count ?? 0) > 0 && !process.argv.includes('--force')) { console.error(`Database already has ${count} orders. Seeding skipped (pass --force to add anyway).`); process.exit(1); }

  const { orders, manualCash } = sampleData(Date.now());
  const list = orders.slice().reverse(); // oldest first, so ids grow with time
  for (let c = 0; c < list.length; c += 100) {
    const chunk = list.slice(c, c + 100);
    const ins = must(await sb.from('orders').insert(chunk.map(o => ({
      code: o.code, source: o.source, tx_type: o.txType, status: o.status,
      customer_name: o.customer.name, customer_phone: o.customer.phone, customer_address: o.customer.address || '-',
      customer_note: o.customer.note || null, customer_postal: o.customer.postal || null, total: o.total,
      paid_at: o.paidAt ? iso(o.paidAt) : null, verified_by: o.verifiedBy, payment_proof: o.proof ? `seed/${o.proof}` : null,
      cancel_reason: o.cancelReason, sourcing_deadline: o.sourcingDeadline ? iso(o.sourcingDeadline) : null,
      created_at: iso(o.createdAt), updated_at: iso(o.events.at(-1)?.at ?? o.createdAt),
    }))).select('id'), 'orders') as { id: number }[];

    const itemRows = chunk.flatMap((o, i) => o.items.map(it => ({ order_id: ins[i].id, name: it.name, gram: it.gram, qty: it.qty, unit_price: it.price, ujroh: it.ujroh, gold_type: it.goldType, needs_sourcing: it.needsSourcing })));
    const itemIds = must(await sb.from('order_items').insert(itemRows).select('id'), 'order_items') as { id: number }[];
    const idOf = new Map<string, number>(); let n = 0;
    chunk.forEach(o => o.items.forEach(it => idOf.set(it.id, itemIds[n++].id)));

    const events = chunk.flatMap((o, i) => o.events.map(e => ({ order_id: ins[i].id, status: e.status, actor: e.by, created_at: iso(e.at) })));
    if (events.length) must(await sb.from('order_events').insert(events), 'order_events');
    const purchases = chunk.flatMap((o, i) => o.purchases.map(p => ({ order_id: ins[i].id, order_item_id: p.itemId ? idOf.get(p.itemId) ?? null : null, supplier: p.supplier, amount: p.amount, proof: p.proof ? `seed/${p.proof}` : null, created_by: 'seed', created_at: iso(p.at) })));
    if (purchases.length) must(await sb.from('purchases').insert(purchases), 'purchases');
    const ships = chunk.flatMap((o, i) => o.shipments.map(s => ({ order_id: ins[i].id, leg: s.leg, cost: s.cost, created_at: iso(s.at) })));
    if (ships.length) must(await sb.from('shipments').insert(ships), 'shipments');
    const paid = chunk.flatMap((o, i) => o.paidAt ? [{ type: 'IN', source: 'Pembayaran Pesanan', amount: o.total, description: `Pembayaran ${o.code}`, order_id: ins[i].id, created_by: o.verifiedBy, created_at: iso(o.paidAt) }] : []);
    if (paid.length) must(await sb.from('cash_transactions').insert(paid), 'cash IN');
    console.log(`orders ${Math.min(c + 100, list.length)}/${list.length}`);
  }
  if (manualCash.length) must(await sb.from('cash_transactions').insert(manualCash.map(m => ({ type: m.type, source: 'Manual', amount: m.amount, description: m.desc, created_by: m.by, created_at: iso(m.at) }))), 'manual cash');
  console.log(`Done: ${list.length} orders, ${manualCash.length} manual cash entries.`);
}
main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });

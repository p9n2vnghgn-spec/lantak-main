/**
 * Print the demo sample data as SQL (explicit ids), for loading through the Supabase SQL editor
 * or MCP when no service-role key is at hand. Usage: npx tsx scripts/seed-sql.ts <outDir>
 * Writes numbered chunk files. Purchase and shipment cash OUT come from the database triggers.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { sampleData } from '../src/lib/sample';

const out = process.argv[2]; if (!out) { console.error('usage: seed-sql.ts <outDir>'); process.exit(1); }
mkdirSync(out, { recursive: true });
const q = (v: unknown) => v === null || v === undefined ? 'null' : typeof v === 'number' || typeof v === 'boolean' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const ts = (t: number | null) => t ? `'${new Date(t).toISOString()}'` : 'null';

const { orders, manualCash } = sampleData(Date.now());
const list = orders.slice().reverse();
let itemId = 0; const chunks: string[] = [];
for (let c = 0; c < list.length; c += 60) {
  const s: string[] = [];
  list.slice(c, c + 60).forEach((o, k) => {
    const oid = c + k + 1, ids = new Map<string, number>();
    s.push(`insert into public.orders (id, code, source, tx_type, status, customer_name, customer_phone, customer_address, customer_note, customer_postal, total, paid_at, verified_by, payment_proof, cancel_reason, sourcing_deadline, created_at, updated_at) overriding system value values (${oid}, ${q(o.code)}, ${q(o.source)}, ${q(o.txType)}, ${q(o.status)}, ${q(o.customer.name)}, ${q(o.customer.phone)}, ${q(o.customer.address || '-')}, ${q(o.customer.note || null)}, ${q(o.customer.postal || null)}, ${o.total}, ${ts(o.paidAt)}, ${q(o.verifiedBy)}, ${q(o.proof ? `seed/${o.proof}` : null)}, ${q(o.cancelReason)}, ${ts(o.sourcingDeadline)}, ${ts(o.createdAt)}, ${ts(o.events.at(-1)?.at ?? o.createdAt)});`);
    o.items.forEach(it => { ids.set(it.id, ++itemId); s.push(`insert into public.order_items (id, order_id, name, gram, qty, unit_price, ujroh, gold_type, needs_sourcing) overriding system value values (${itemId}, ${oid}, ${q(it.name)}, ${it.gram}, ${it.qty}, ${it.price}, ${it.ujroh}, ${q(it.goldType)}, ${it.needsSourcing});`); });
    o.events.forEach(e => s.push(`insert into public.order_events (order_id, status, actor, created_at) values (${oid}, ${q(e.status)}, ${q(e.by)}, ${ts(e.at)});`));
    o.purchases.forEach(p => s.push(`insert into public.purchases (order_id, order_item_id, supplier, amount, proof, created_by, created_at) values (${oid}, ${p.itemId ? ids.get(p.itemId) ?? 'null' : 'null'}, ${q(p.supplier)}, ${p.amount}, ${q(p.proof ? `seed/${p.proof}` : null)}, 'seed', ${ts(p.at)});`));
    o.shipments.forEach(x => s.push(`insert into public.shipments (order_id, leg, cost, created_at) values (${oid}, ${x.leg}, ${x.cost}, ${ts(x.at)});`));
    if (o.paidAt) s.push(`insert into public.cash_transactions (type, source, amount, description, order_id, created_by, created_at) values ('IN', 'Pembayaran Pesanan', ${o.total}, ${q(`Pembayaran ${o.code}`)}, ${oid}, ${q(o.verifiedBy)}, ${ts(o.paidAt)});`);
  });
  chunks.push(s.join('\n'));
}
chunks.push([
  ...manualCash.map(m => `insert into public.cash_transactions (type, source, amount, description, created_by, created_at) values (${q(m.type)}, 'Manual', ${m.amount}, ${q(m.desc)}, ${q(m.by)}, ${ts(m.at)});`),
  `select setval(pg_get_serial_sequence('public.orders','id'), (select max(id) from public.orders));`,
  `select setval(pg_get_serial_sequence('public.order_items','id'), (select max(id) from public.order_items));`,
].join('\n'));
chunks.forEach((c, i) => writeFileSync(`${out}/seed-${String(i).padStart(2, '0')}.sql`, c));
console.log(`${list.length} orders, ${manualCash.length} manual, ${chunks.length} files`);

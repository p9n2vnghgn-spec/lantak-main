# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Next.js (App Router) + Supabase (Auth, Postgres, Storage), confirmed by the owner on 2026-11-25. Only admins access it, and nothing connects to a customer-facing side. The current `index.html` is a single-file HTML prototype with mock data. It is the design reference, not the production codebase.

## Users

- **Owner and staff of the business.** All are admins with equal rights. Whether staff should get restricted roles (for example only order input and shipping) is an open decision.
- **Devices are mixed.** They switch between phones and laptops/PCs during the day. A phone is often in hand while answering WhatsApp, and a laptop is used for reviews, reports and exports.
- **Their job:** turn sales agreed in WhatsApp chats into accurate records. Confirm payments, buy from suppliers, ship, keep the cash book honest, and file the monthly tax figure, all without manual spreadsheets.

## Product Purpose

An internal admin web app for **Lantak**, a jasa titip (consignment purchase/sale) business for logam mulia (Antam gold bars). It runs the daily operation from order to tax bookkeeping:

- **One source of truth** for every order. The admin enters every order: a single manual form, or pasted WhatsApp order text.
- **Cash in and out recorded automatically** from operational actions (payment confirmed, supplier purchase, shipping cost), not retyped.
- **Two documents from one dataset:**
  - A customer invoice: base gold price + ujroh at the tariff rate, never the supplier price.
  - A tax invoice: real cost, sale price and profit per gram weight.
- **Tax bookkeeping per tax year,** ready to download as Excel and copy into DJP Online.

Success means:

- The cash balance equals entries in minus entries out, with no double entries.
- Every invoice for the day can be downloaded in one action.
- The monthly ujroh in the tax recap matches the daily ledger.
- The admin knows each month which tax figure to report and which proofs are still missing.

## Positioning

The business model is jasa titip, not retail. The gold belongs to the customer, and the business's income is the **ujroh** (service fee).

The product is built around that distinction. It keeps the customer-facing price (base gold price + tariff ujroh) separate from the real margin (sale minus supplier cost minus shipping). It derives the PPh Final UMKM 0,5% basis from ujroh, not from the full consignment value. A generic POS or bookkeeping tool mixes these together.

## Operating Context

- **Where orders come from:** customer WhatsApp chats. The daily order breakdown is pasted as text: supplier batch lines start with a flower emoji, and customer lines start with "-". Sourcing happens in supplier WhatsApp groups.
- **Payments:** customers pay by bank transfer, and the admin keeps the proof of incoming transfer (bukti TF masuk). Suppliers are paid by transfer, with proof of outgoing transfer (bukti TF keluar).
- **Shipping:** two legs. Leg 1 is supplier to office (with a physical check), Leg 2 is office to customer (proof photo required). Couriers and tracking numbers are entered manually.
- **Tax:** PPh Final UMKM 0,5% under PP 23/2018. Ujroh up to Rp500.000.000 per tax year is tax-free, and the allowance resets every 1 January. Each month is reported in DJP Online, as "Lapor Rp0" or the tax amount.
- **Exports:** customer and tax invoices (PNG/PDF; bulk ZIP of today's invoices), the cash book as CSV (semicolon-separated, UTF-8 with BOM), the profit report (Laporan Laba) as CSV, and the tax bookkeeping as XLSX (sheets "PEMBUKUAN HARIAN" and "REKAP PAJAK OTOMATIS").
- **Locale:** Indonesian UI, Rupiah without decimals, dates in id-ID format. "Today" follows the browser's time zone.

## Capabilities and Constraints

- **Admin-only.** There is no customer app, checkout, public tracking page (/lacak), customer KYC upload, or realtime customer feed. The "waiting for payment" status exists because the admin can record an order before the transfer arrives.
- **Modules designed so far** (in the prototype):
  - Dashboard (needs-attention panel, KPIs, 14-day cash flow, status distribution, recent activity)
  - Pesanan (orders: list + detail)
  - Buku Kas (cash book)
  - Laporan Laba (profit report)
  - Pembukuan Pajak (tax bookkeeping)
- **Out of scope for now:**
  - Input Order (WhatsApp text parser)
  - Sourcing and Logistik screens
  - Produk / Opname Stok / Supplier
  - KYC, Jejak Audit (audit trail), Pengaturan (settings)
  - Biteship shipping integration
- **Removed entirely:** titip beli requests and jual emas buyback requests, including the "Jual Emas" cash source. An order's own transaction type, Titip Beli or Titip Jual, is kept because it drives ujroh.
- **Order status flow:** Menunggu pembayaran → Dibayar → (Sourcing → Dibeli → Tiba di kantor, only when an item needs sourcing) → Dikirim → Selesai. Any status before Selesai can go to Dibatalkan, and a reason is required. Orders from WhatsApp input are Dibayar or Selesai immediately. Order codes are `EMS-YYMMDD-XXXX`.
- **Ujroh has two numbers:**
  - The tariff ujroh is per piece, by gold type (Anyar or Random) and weight. It is used on the customer invoice.
  - The real ujroh is the order total minus supplier cost. It is used for the tax invoice, the profit report and the tax bookkeeping, falling back to the tariff ujroh when no purchase is recorded.
  - Whether presenting both is acceptable is open and must be confirmed with a tax consultant.
- **Automatic cash entries:**
  - Payment confirmed → money in.
  - Supplier purchase → money out.
  - Shipping cost above 0 → money out.
  - Manual entries need a description. Entries are never edited or deleted.
  - Refunds and later shipping-cost changes do not create automatic entries; they are corrected with manual entries.
- **Laba bersih (net profit):** sale minus supplier cost minus shipping. An order with no purchase data shows laba 0.
- **Tax formula:**
  - taxable_b = max(0, K_b − 500jt) − max(0, K_{b−1} − 500jt), where K_b is the cumulative ujroh through month b.
  - tax_b = round(0,5% × taxable_b).
  - Remaining allowance (sisa jatah) = 500jt − K, which can be negative.
  - Verified against the owner's example: Aug 40jt, Sep 40jt, Oct 500jt → tax 0, 0, Rp400.000.
- **Row limits per screen** (from the PRD): 100 orders on the dashboard, 200 in the order list, 500 in the profit report, 5.000 in the cash book and tax bookkeeping.
- **Open decisions:**
  - The tariff ujroh for Titip Jual (currently entered manually).
  - Restricted roles for staff.
  - One reference date across reports. Currently the dashboard uses the cash entry date, the profit report uses the created date, and tax uses the paid date.
  - Automatic cash-out entries on refund.
  - Making the payment-proof storage private.

## Brand Commitments

- **Business name: Lantak**, from "emas lantakan" (gold bars). Chosen by the owner on 2026-11-25. It replaces the earlier names ARELLIA and JustiMulia, which appear in the PRD and the prototype (invoice and export filenames). Trademark availability has not been checked yet (DJKI).
- **Voice:** plain, precise Indonesian in the admin's own words. Name actions directly ("Konfirmasi Bayar", "Unggah bukti", "Salin nominal"). Never expose technical names such as table names, storage buckets or internal codes in the UI.
- **No logo or other brand assets exist yet.**
- **Visual direction (owner's choice, 2026-11-25): "Kalender Saku Toko Emas",** the pocket calendar a gold shop hands its customers. It replaced the category-standard look, which the owner rejected as "too AI" (stock Tailwind palette, Inter, hairline borders on every card and table). It must stay not busy, not stiff like a bank app, and not showy-luxurious, and it must work on a phone. The visual rules live in DESIGN.md.

## Evidence on Hand

- **PRD:** "PRD — Dashboard Admin" (26 pages, PDF, kept outside the repo in the owner's Downloads). It is the authority for modules, rules and formulas, except where this file records a later decision.
- **Prototype:** `index.html` covers Dashboard, Pesanan, Buku Kas, Laporan Laba and Pembukuan Pajak.
- **All data in the prototype is generated mock data.** Customers, suppliers, amounts and the 2025–2026 order history are invented. Do not present them as real figures, testimonials or business results.
- **Not available:** real customer data, real sales figures, a logo, product photos.

## Product Principles

1. **The numbers must reconcile.** The cash balance, margin and tax figures always trace back to recorded orders and entries. Show how a figure is derived, and say plainly when it is provisional (for example a running month, estimated cost, or tariff ujroh).
2. **The admin's next task comes first.** Each screen leads with what needs action: payment to confirm, a sourcing deadline passed, a month to report, missing proofs.
3. **One action, recorded once.** An operational action creates its money and audit side effects automatically. There are no duplicate entries and no retyping.
4. **Keep the price layers separate.** The customer sees the base gold price + ujroh. Supplier cost and real margin stay internal.
5. **It must work in both of the admins' real settings:** quick input and checks on a phone in the middle of WhatsApp, and careful review and export on a laptop.

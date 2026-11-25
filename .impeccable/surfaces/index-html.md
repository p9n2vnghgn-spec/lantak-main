---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Lantak admin (index.html prototype)

Scope: every admin route (Dashboard, Pesanan list + detail, Buku Kas, Laporan Margin, Pembukuan Pajak). Mode: operate.
Audience and job: owner + staff, phone and laptop mixed; confirm payments, track orders, keep cash honest, report monthly tax.
Constraints: keep all functions, data rules and flows. Must not be busy, bank-stiff, or showy-luxurious; must work on a phone. Owner rejected the category-standard look as "too AI": no hairline borders on cards and tables, no stock Tailwind palette, no Inter.
Unresolved: real logo; trademark check for "Lantak".

## Direction contract

THESIS: The admin reads like the pocket calendar a gold shop hands its customers every year: time is the frame, black condensed numerals carry the weight, and red marks only the days and items that need you. It refuses the outlined-card SaaS template.
OWN-WORLD: White calendar sheets on a near-neutral paper-gray ground (#E7E7E4; changed from #EDEBE6 because the detector flags that as the cream AI default the owner complained about, confirmed by the owner on 2026-11-25: "ya keduanya"), ink #161616, one calendar red #D7261E for attention and today's date, muted green only for done, gray for cancelled. Archivo throughout; display numerals and page titles in its condensed width at heavy weight. No hairlines between containers or table rows: separation by tone, spacing, and hover fill. Primary buttons are ink.
STORY: The admin opens the day's sheet, sees the date and what needs action in red, opens an order, confirms payment or uploads proof, reads cash day by day as calendar cells, checks margin, and copies the month's tax figure.
FIRST VIEWPORT: White sidebar on the gray ground; dashboard leads with the date as a condensed headline (day number in red), the red-marked attention list, saldo kas as the hero tile with three smaller figures, then the last 14 days of cash as a two-week calendar grid (today a black cell) beside a grouped activity list. Phones: bottom tab bar, tiles stacked.
FORM: Kalender Saku Toko Emas, grounded candidate 3 of the re-roll round 2 list, assigned by the roll; seed: 4d8bc4231d2a9919. Raises from declined challengers: colour lives only inside chart cells; bar length equals the exact value; dense tabular figures without rules; destructive actions stand alone; the selected row lifts while the rest dims.
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

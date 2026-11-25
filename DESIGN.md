---
name: Lantak
description: Internal admin for a logam mulia jasa titip business, set as a gold shop's pocket calendar.
colors:
  paper: "#E7E7E4"
  surface: "#FFFFFF"
  surface-2: "#F4F4F2"
  zebra: "#F9F9F7"
  ink: "#161616"
  ink-2: "#3F3C37"
  ink-3: "#57534C"
  accent-hover: "#000000"
  accent-soft: "#F1EFEA"
  tone-fill: "#EFEDE8"
  tone-fill-press: "#E4E1DA"
  stone: "#E8E5DF"
  control-edge: "#D6D2C9"
  out-bar: "#C9C3B8"
  status-mute: "#8A857C"
  ink-on-dark: "#E9E5DC"
  red: "#D7261E"
  red-ink: "#B3180F"
  red-soft: "#FBE9E7"
  red-wash: "#FDF3F1"
  green: "#2E7D4F"
  green-ink: "#22603B"
  green-soft: "#E7F2EA"
  stabilo: "#F6D365"
  stabilo-deep: "#EDBF3A"
  red-deep: "#8E140C"
  red-blush: "#F4C4BE"
  red-on-dark: "#FF9C95"
typography:
  display:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "56px"
    fontWeight: 700
    lineHeight: 0.95
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 85"
  headline:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.02em"
    fontVariation: "'wdth' 85"
  figure-hero:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "56px"
    fontWeight: 700
    lineHeight: 1.1
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 85"
  figure:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "-0.02em"
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 85"
  calendar-numeral:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 0.9
    fontVariation: "'wdth' 85"
  title:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 500
    lineHeight: 1.4
  figure-inline:
    fontFamily: "IBM Plex Mono, ui-monospace, monospace"
    fontSize: "14px"
    fontWeight: 600
    fontFeature: "'tnum'"
  lead:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
    lineHeight: 1.3
  figure-small:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.15
    fontFeature: "'tnum'"
    fontVariation: "'wdth' 85"
  meta:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  table-head:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
rounded:
  mark: "2px"
  chip: "6px"
  control: "8px"
  cell: "10px"
  panel: "12px"
  tile: "14px"
  dialog: "16px"
  dialog-glass: "22px"
  tab-bar: "28px"
  pill: "999px"
spacing:
  cell-gap: "6px"
  row-y: "13px"
  tile-pad: "18px"
  bento-gap: "16px"
  page-x: "32px"
  page-x-phone: "16px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
    typography: "{typography.label}"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
    textColor: "{colors.surface}"
  button-secondary:
    backgroundColor: "{colors.tone-fill}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 16px"
    height: "40px"
  button-secondary-hover:
    backgroundColor: "{colors.tone-fill-press}"
  button-ghost:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    padding: "0 13px"
    height: "34px"
  button-ghost-hover:
    backgroundColor: "{colors.tone-fill}"
    textColor: "{colors.ink}"
  tile:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.tile}"
    padding: "{spacing.tile-pad}"
  calendar-cell:
    backgroundColor: "{colors.surface-2}"
    textColor: "{colors.ink}"
    rounded: "{rounded.cell}"
    padding: "9px 10px 10px"
  calendar-cell-today:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
  day-header-numeral:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.cell}"
    size: "44px"
  nav-item:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.control}"
    height: "38px"
    padding: "0 10px"
  nav-item-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
  status-mark:
    size: "7px"
    rounded: "2px"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    height: "40px"
    padding: "0 14px"
---

# Design System: Lantak

## Overview

**Creative North Star: "Kalender Saku Toko Emas"**

The admin reads like the pocket calendar a gold shop hands its customers every year. Time is the frame: the dashboard opens on the date set as a condensed black headline with the day number in red, cash is read day by day as calendar cells, and ledger and report days are announced by calendar-sheet numerals. Black condensed numerals carry the weight; red marks only the days and items that need the admin.

The material is paper. White sheets sit on a near-neutral paper-gray ground with no outlines and no resting shadows. Separation comes from tone, spacing, zebra fills and hover fills, never from hairlines. Composition is a bento of white tiles; a data table is one large tile, not a stack of bordered rows. Density is that of an operations tool: tabular figures, 13px row padding, compact labels.

The world explicitly refuses the outlined-card SaaS template and the cream "AI default" ground (#EDEBE6 was rejected for #E7E7E4 by the owner). It also stays clear of black-and-gold luxury: the gold business is told through the calendar, never through gold colour.

**Key Characteristics:**
- Date-led: the date headline, the 14-day cash calendar and calendar-sheet day headers make time the organising frame.
- Condensed bold IBM Plex Sans for titles, the date and headline figures; IBM Plex Mono for inline figures and codes; regular-width Plex Sans for everything else.
- White sheets on paper gray, separated by tone and space, with no hairlines.
- One red, rationed to attention, today and Sundays.
- Ink is the action colour: primary buttons, the active nav item and today's cell are black.

## Colors

A near-neutral paper-and-ink palette with one calendar red and one muted green, each held to a single job.

### Primary
- **Ink** (#161616): body text, primary buttons, the active navigation item, today's calendar cell, cash-in bars, and every amount. In code the `--accent` token resolves to ink; there is no separate brand hue.
- **Pure Black** (#000000): primary button hover only.

### Secondary
- **Calendar Red** (#D7261E): attention, today's date number in the headline, Sunday numerals, the attention count badge, the phone tab-bar badge and negative bars. Nothing decorative.
- **Red Ink** (#B3180F): red text on light fills: late deadlines, attention pills, nav counts, the tax threshold line.
- **Red Soft** (#FBE9E7) and **Red Wash** (#FDF3F1): the fills behind attention: the "Perlu perhatian" header band, awaiting-payment rows, attention pills, and the sidebar's today block.

### Tertiary
- **Done Green** (#2E7D4F), **Green Ink** (#22603B), **Green Soft** (#E7F2EA): the paid-and-moving status (status marks and bars, a cleared "today" block, the yes marker in tax checks). Green never marks money direction.

### Neutral
- **Paper Gray** (#E7E7E4): the page ground, the topbar (at 92% with blur) and the band behind ledger day headers.
- **Sheet White** (#FFFFFF): every tile, table, the sidebar sheet and the phone tab bar.
- **Sheet Tint** (#F4F4F2): calendar cells, hover fill, table footers and form footers.
- **Zebra** (#F9F9F7): even rows in the order list, ledger and daily tax table.
- **Tone Fill** (#EFEDE8) and **Tone Fill Press** (#E4E1DA): secondary buttons and their hover, neutral pills, deltas, icon wells.
- **Stone** (#E8E5DF): segmented-control and filter tracks, the "Data contoh" sample badge, the cancelled pill.
- **Accent Soft** (#F1EFEA): the paid status pill, avatar and drop-zone hover.
- **Control Edge** (#D6D2C9) and **Out Bar** (#C9C3B8): the drop-zone dash and empty marks; the cash-out bar in calendar cells.
- **Status Mute** (#8A857C): dots for in-progress statuses (sourcing, bought, arrived, shipped).
- **Ink 2** (#3F3C37), **Ink 3** (#57534C, at least 6:1 on paper): secondary text and labels; **Ink on Dark** (#E9E5DC): secondary text inside black cells and toasts.

### Named Rules
**The Radius Rule (2026-11-26).** Corners come from one scale, exposed as CSS tokens: mark 2 (status squares, legend keys), chip 6, control 8, cell 10, panel 12, tile 14, dialog 16, glass dialog/tab pill 22, tab bar 28, pill 999 (bars, tracks, capsules, badges). Thin bars take the pill radius. The stabilo stroke alone uses its uneven `--hl-shape`, on screen and on invoices.
**The Type Ramp Rule (2026-11-26).** Ten roles, one size each, exposed as CSS tokens: meta 13 (`--fs-meta`), label 14, body 15, title 16, lead 18, figure-small 22, figure 28, headline 34, display 46 (sidebar date numeral), hero 56 (date headline, saldo hero). Adjacent roles differ by size and weight, never by half a pixel. Plex Sans tops out at 700; nothing asks for 800. Headings balance their lines, prose wraps `pretty` and stops at 75ch. Invoices keep their own print scale.
**The Motion Rule (2026-11-26).** Motion settles, it does not bounce: springs and back-eases overshoot at most ~4% (`--spring`, `cubic-bezier(.2,.9,.3,1.04)`, GSAP `back.out(1)`). Entrances use opacity and transform only, fill `backwards`; GSAP loads lazily and every effect stops under reduced motion.
**The Stabilo Ledger Rule (owner's request, 2026-11-26).** Every word and figure reads at arm's length: no text under 13px, quiet text in a darker warm gray (#57534C, at least 6:1 on paper), figures in ink at weight 600, buttons 40px tall (44px on touch) with 14px/600 labels. Only the one figure or word per block that asks for action today gets the stabilo (`.hl`): a skewed, uneven gold highlighter stroke (`#F6D365`, multiply) drawn in once, left to right; red variant for overdue or negative. Never more than one stabilo per card. Explanatory text wraps rather than truncating.
**The Calendar Red Rule.** Red appears only for attention (including the not-paid and cancelled status marks), today and Sundays. If an element is red and nothing about it needs the admin today, it is wrong.

**The Signed Amount Rule.** Amounts are set in ink; the sign (+ / −) carries direction. Cash-in is not green and cash-out is not red.

**The Status Tone Rule (2026-11-26).** Status colour is two-valued and answers "is the money in and the order moving?": red for awaiting payment and cancelled, green for paid, in progress and done. It is shown as an ink word with a 7px square mark, in distribution bars and in history dots; never as a tinted pill.

## Typography

**Pairing (owner's request, 2026-11-26):** words are set in **IBM Plex Sans** (variable, width 85–100, weight 100–700) and every figure in **IBM Plex Mono** (400–700): amounts, counts, codes, dates and calendar numerals. Display titles use Plex Sans at its condensed width (85%) and weight 700. Replaces the earlier Bricolage Grotesque + Archivo pairing.

**The Ink-and-Mark Rule:**
- Status is a word in ink with one 7px square mark, in one of two colours answering "is the money in and the order moving?": red (#D7261E) for waiting for payment and cancelled, green (#2E7D4F) for paid, in progress and done. The same two colours fill the status distribution bars and the history dots. It is never a tinted pill. (Owner's request, 2026-11-26.)
- Changes are written as words ("turun 0,8%", "dari 1–25 Okt"), never as coloured pills or arrow icons.
- Counts are bare numerals, and only the numeral takes calendar red ("**4** masih menunggu bayar").
- No decorative icon tile sits before a label.

**Display Font:** IBM Plex Sans variable, condensed width (85%) at weight 700
**Body Font:** IBM Plex Sans at normal width (with ui-sans-serif, system-ui fallback)
**Label/Mono Font:** IBM Plex Mono for figures, order codes and phone numbers

**Character:** One superfamily. Condensed Plex Sans is the calendar's printed headings, Plex Mono its numerals, and normal-width Plex Sans the admin's working text.

### Hierarchy
- **Display** (IBM Plex Sans 700, 46px, width 85%, line-height 0.95, uppercase): the dashboard date headline ("RABU **25** NOVEMBER", day number in red). Smaller on phones.
- **Headline** (Plex Sans 700, 34px, width 85%, uppercase): page titles. Smaller under 880px.
- **Figure Hero** (Plex Sans 700, 46px, width 85%, tabular, one line): the saldo kas hero tile.
- **Figure** (Plex Sans 700, 22–28px, width 85%, tabular, one line): KPI and summary-strip figures, order total, next tax due.
- **Calendar Numeral** (Plex Sans 700, 28px, width 85%, line-height 0.9): calendar cell day numbers; day-header numerals use the same cut at 30px.
- **Figure Inline** (IBM Plex Mono 500–600, 14px, tabular): amounts in tables, the ledger and calendar cells, order codes and phone numbers.
- **Title** (600, 14px): tile and card titles.
- **Body** (400, 14px, line-height 1.5): default text.
- **Label** (500, 13.5px): filters, field labels, secondary meta. Table heads are 13px at 600 in Ink 3, unfilled. No text anywhere is under 13px.

### Named Rules
**The Printed Numeral Rule.** Any number the admin is meant to read first (date, hero figure, KPI) is condensed IBM Plex Sans 700 on one line. Inline figures (tables, ledger, calendar days) are IBM Plex Mono.

## Layout

A fully tiled shell on the paper ground, 16px gutters everywhere. The sidebar is four stacked tiles (wordmark, today's date sheet with the day numeral in calendar red, navigation, account) in a 264px column that collapses to a 96px icon rail; the topbar is a sticky tile 16px from the top. Every page section is a tile: filter bars join the table tile below them as its head, and tabs sit in their own tile. The page column is capped at 1360px.

Pages compose as a bento on a 12-column grid with a 16px gap. The dashboard leads with the date headline, then the attention tile (columns 1–6, two rows tall) beside the saldo kas hero tile (7–12) over three small figure tiles; below sit the 14-day cash calendar (1–8) and the activity feed (9–12, two rows tall), then status distribution. Summary strips are separate tiles with the key figure wider (2fr 1fr 1fr). Tables are single large tiles.

Responsive: at 1240px and 1100px the bento re-flows to full-width tiles with figures paired; under 880px the sidebar becomes an off-canvas drawer, a five-item bottom tab bar (white, 96% with blur, safe-area padded) takes over navigation, tables re-flow into stacked grid cards, the calendar keeps seven columns with one figure per cell, and the page gutter becomes 16px.

## Elevation & Depth

Flat at rest. Depth is tonal: white sheets on paper gray, Sheet Tint and Zebra inside them. Shadows appear only in response to state or for floating layers.

### Shadow Vocabulary
- **Lift** (`box-shadow: 0 14px 30px -16px rgba(22,22,22,.28)`): hover on openable tiles and calendar cells, paired with a 1–2px rise.
- **Float** (`box-shadow: 0 14px 34px -14px rgba(22,22,22,.35)`): the chart tooltip and toasts.
- **Dialog** (`box-shadow: 0 30px 80px -20px rgba(22,22,22,.45)`): modal dialogs over a 42% ink scrim with 3px blur.

### Named Rules
**The No-Line Rule.** No hairlines between containers or between table rows. Tone, spacing, zebra rows and hover fill do the separating.

## Shapes

Soft rectangles throughout. Tiles 14px, dialogs 16px, panels and drop zones 12px, calendar cells and day-header numerals 10px, controls 8px, pills and tags 6px. No outlines on tiles or buttons; the only stroked shapes are text inputs and the dashed drop zone.

## Components

### Buttons
- **Shape:** gently rounded (8px), 40px tall (44px on touch), 34px in the small size; labels 14px/600. Secondary buttons are glass (translucent white, blurred, rim-lit). Icons only where they carry meaning: file type, WhatsApp, add.
- **Primary:** ink fill, white label, no shadow; hover goes pure black, press scales to 0.97.
- **Secondary:** tone-filled (Tone Fill), ink label, no border; hover Tone Fill Press.
- **Ghost row action:** transparent, Ink 2 label followed by a caret-right chevron ("Kelola ›"); hover Tone Fill. Used as the per-row action in the order list.

### Chips
- **Status marks:** an ink word with a 7px square (2px radius) in red or green, per the Status Tone Rule.
- **Filters and segmented controls:** chips sit in a Stone track; the selected chip is white with a faint 1px shadow.

### Cards / Containers
- **Corner Style:** 14px.
- **Background:** Sheet White on Paper Gray.
- **Shadow Strategy:** none at rest; Lift on hover only for tiles that open something.
- **Border:** none.
- **Internal Padding:** 16–18px.

### Inputs / Fields
- **Style:** glass capsule (999px radius), no stroke, 38–40px tall; placeholders in Ink 3.
- **Focus:** ink border with a 3px ink halo at 15%.
- **Error:** red border on Red Wash.

### Navigation
- **Sidebar:** four white tiles with 14px radius on the paper ground: wordmark tile (condensed uppercase, collapse toggle), date tile (46px condensed red day numeral, weekday and month, links to the dashboard, lifts on hover), navigation tile (items 38px, Ink 2; hover Tone Fill; active is an ink-filled item with white label), account tile. Collapsed: the same tiles as a narrow rail showing the mark, the day numeral and icons.
- **Phone:** a bottom tab bar replaces the sidebar; the active tab is ink, the awaiting-payment count is a red badge.

### Cash Calendar (signature)
The last 14 days as a two-week, seven-column grid of Sheet Tint cells (10px radius, 6px gap). Each cell carries the day as a Calendar Numeral, the weekday, the in and out figures, and two 3px bars whose lengths equal the values against the 14-day maximum (in in ink, out in Out Bar). Today is a black cell with white numerals; Sunday numerals are red. Hover lifts the cell.

### Calendar-Sheet Day Header
On Buku Kas, Laporan Margin and the activity feed, each day opens with a 44px numeral block (condensed Plex Sans 700, 30px) beside the weekday and month. The block is white on the paper band, Sunday numerals red, today's block black. Ledger day rows sit on Paper Gray; the activity feed uses a lighter capitalised day label.

## Do's and Don'ts

### Do:
- **Do** separate surfaces by tone and space: white sheets on #E7E7E4, Sheet Tint and Zebra inside them.
- **Do** set headline numbers and the date in condensed IBM Plex Sans 700, and inline figures in IBM Plex Mono.
- **Do** keep amounts in ink and let the + / − sign carry direction.
- **Do** reserve Calendar Red for attention, today and Sundays.
- **Do** make bar length equal the exact value.
- **Do** make primary actions ink and secondary actions glass.

### Don't:
- **Don't** draw hairlines between containers or table rows.
- **Don't** outline tiles or secondary buttons.
- **Don't** use green or red to signal money direction; red and green are status only.
- **Don't** use the cream #EDEBE6 ground; the owner rejected it as the AI default.
- **Don't** introduce metallic gold, black-and-gold or glitter treatments. The stabilo highlighter (#F6D365) is the only yellow, and only on the one action figure per block.

# Info card prototype

Type: prototype
Status: resolved
Blocked by: 06

## Question

How should the Info card look and behave (Persian RTL, compact list variant and full detail variant, save toggle and Note entry point)? Build a rough clickable prototype against sample Listings and react to it.

## Answer

Resolved 2026-12-16 by prototype. The renter picked **variant A ("Band in host card")** for both placements.

Prototype (primary source, kept as an asset, not production code): [`prototypes/info-card/index.html`](../prototypes/info-card/index.html). Open `?variant=A&page=list` and `?variant=A&page=detail&listing=1`. Variants B (badge on the photo + popover, Note in a modal) and C (side column on List pages, a pinned dock + tabbed sheet on Detail pages) were rejected.

### List page card: a band inside Divar's list card

- Injected **inside** each Listing's card, below Divar's own content, separated by a dashed rule, with a small "آلونک" mark so it reads as the extension's.
- Line 1: Real monthly cost headline (`۶۳٫۲ میلیون در ماه`), then `· X میلیون / م²`, then the convertible hint chip (`با تبدیل: …`) when it applies.
- Line 2: the Divar fields row (`۷۰ م² · ۲ خواب · ۱۴۰۲ · طبقه ۲ از ۴ · آسانسور ✓ · پارکینگ ✓`).
- Save toggle (bookmark, filled when saved) and a Note button (pencil) sit side by side at the band's end.
- The Note editor opens **inline in the band** (textarea + save/cancel); saving a Note also saves the Listing. A saved Note shows as one muted `✎ …` line under the band.
- Price sentinel: `—` plus the reason in place of the headline; the fields row still shows.
- Loading: two skeleton lines. Failed fetch: `اطلاعات بارگذاری نشد` + `تلاش دوباره` link.
- The band makes Divar's card taller; accepted.

### Detail page card: one stacked panel

- A single bordered panel placed **right under Divar's price rows** (Deposit / Monthly rent), before the description.
- Sections, top to bottom: headline (Real monthly cost, large) with `≈ $X در ماه به دلار امروز · per-m²` under it; Breakdown (Real rent / Commission / Deposit erosion / Real cost over T); Convertible section (three-point table, cheapest row highlighted with ★, break-even line), only for Convertible Listings; Save and Note (bookmark + "add/edit Note" button, Note preview, editor opens inline); assumptions footer with the Cost settings link.
- Everything is visible at once; nothing is collapsed.

### Visual language

The card uses its own teal accent (not Divar's red), Vazirmatn, Persian digits, and millions with one decimal, so it is clearly distinct from Divar's UI while sitting inside it. Exact colours and spacing are left to implementation.

### Left open

- Exact DOM anchors (which Divar element the band and panel attach to) and survival across the virtualized list's card recycling: spec/implementation detail, informed by `research/divar-listing-data.md`.
- What Save and Note actually do (write timing, offline, failures, sheet edits flowing back): the Save / Note interaction flow ticket.

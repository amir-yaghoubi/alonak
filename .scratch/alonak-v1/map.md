# Alonak v1 — wayfinder map

Labels: wayfinder:map

## Destination

A build-ready spec (`.scratch/alonak-v1/spec.md`) plus implementation issues for a Chromium MV3 extension that injects an Info card with inflation-aware Real cost into Divar `rent-apartment` List pages and rental-apartment Detail pages, has a Cost settings page, and saves Listings with Notes into the renter's Tracking sheet. Planning only: no extension code is written inside this map.

## Notes

- Domain vocabulary lives in `/CONTEXT.md`; use its terms (Listing, Info card, Real cost, Saved listing, Tracking sheet...) in every ticket.
- Audience: the user plus a few friends, loaded unpacked. No Chrome Web Store.
- Stack: Svelte 5 + WXT (see Decisions so far).
- UI is Persian, RTL, Persian digits, toman formatting matching Divar.
- Reference cost model: the user's Google Sheet (export captured at `research/reference-sheet.md`). It is a starting point, not a spec: the user wants the model adjusted where needed and every parameter configurable.
- Grilling tickets: call the Skill tool for `grilling` and `domain-modeling`. Prototype tickets: `prototype`. Research tickets: `research`.
- Tracker: local markdown (see `docs/agents/issue-tracker.md`). Research findings are written to `.scratch/alonak-v1/research/<name>.md` instead of `research/<name>` branches, because the repo has no commits yet.

## Decisions so far

<!-- one line per closed ticket: [title](issues/NN-slug.md): gist -->

- [Divar listing data: where it comes from and what is available](issues/01-divar-listing-data.md): Divar JSON detail API per token is the source; List pages need a throttled, cached detail fetch per visible card.
- [Google Sheets: how a personal extension writes and reads Saved listings](issues/02-sheets-write-options.md): research recommends an Apps Script web app per Tracking sheet; OAuth + drive.file as fallback.
- [Extension tooling for MV3 + Svelte with injected cards](issues/03-extension-tooling.md): WXT + Svelte 5 module, Shadow DOM cards via createShadowRootUi.
- [Real cost model: formulas and Cost settings](issues/04-real-cost-model.md): Dollar rate scenario is the sole inflation source (piecewise geometric per month); rent deflated to Today's toman; Real cost = real rent + Commission + Deposit erosion over a configurable Lease term (default 12); Commission always charged.
- [Convertible Listings: what-if Deposit/rent split](issues/05-convertible-what-if.md): no slider; Real cost is linear along the Conversion range, so the card compares the advertised split with both ends and marks the cheapest (break-even ≈5.9%/month at defaults); rate only from Divar's slider; the sheet stores the advertised split plus cheapest-end columns.
- [Info card contents on List pages vs. Detail pages](issues/06-info-card-contents.md): List card = Real monthly cost (toman), per-m², convertible hint (≥1%), the six Divar fields Divar's list lacks, save toggle; Detail card = cost figures only (dollar, total, breakdown, per-m², three-point Convertible table, assumptions footer, save + Note), no Divar fields repeated; millions with one decimal; Commission always charged.
- [Info card prototype](issues/07-info-card-prototype.md): variant A chosen: on List pages a band inside Divar's card (headline, per-m², hint, fields row, save + Note icons, inline Note editor); on Detail pages one fully expanded panel under Divar's price rows.
- [Tracking sheet integration and row schema](issues/08-sheets-integration.md): Apps Script web app from a template sheet (setup menu generates the secret); one row per token, columns addressed by header, full-toman numbers; the extension recomputes every row on Cost settings change (`recomputeAll`, snapshot in a hidden `_meta` tab); renter writes refresh Listing fields; a major schema-version mismatch blocks writes.
- [Settings page contents and storage](issues/09-settings-page.md): full-tab options page; Cost settings and connection in `storage.sync`; one explicit save with inline validation and Persian-digit input; dollar-edit stamp turns amber after 30 days (page and card footer); open cards recompute live; connection is saved only after a successful `ping`, which now also returns the `_meta` snapshot; a failed `recomputeAll` shows a banner and toolbar badge and is retried after the next successful call.
- [Save / Note interaction flow](issues/10-save-note-flow.md): optimistic immediate writes (Note on its Save button); retryable failures go to a coalesced per-token outbox in `storage.local`, retried after the next successful call and every 5 min; unsave marks the row as a Removed listing (`حذف‌شده در` column, minor schema bump) instead of deleting; saved-state cache refreshed by `list` when older than 5 min; last write wins; no saving without a connected sheet.
- [Price changed since saved](issues/11-price-changed-since-saved.md): Info card flags a Price change (split, range ends, Convertible flag, sentinel) against the cached row or pending outbox entry, with one-click refresh (an ordinary save); no automatic writes; `list` returns recorded price inputs; one level of price history in `ودیعه قبلی` / `اجاره قبلی` / `تغییر قیمت در`.
- [Resilience to Divar changes](issues/12-divar-change-resilience.md): only missing price inputs or a bad response shape count as broken (card says update needed, saving disabled); optional fields may be missing and `upsert` leaves absent keys untouched; 429 pauses the whole fetch queue with backoff; 3 broken Listings, or a missing DOM anchor, raise a global Divar broken state (red badge, settings section, copyable diagnostic report, no telemetry); Listings found by `a[href^="/v/"]`; detail cache lasts 30 min on List pages.
- [Testing strategy](issues/13-testing-strategy.md): Vitest with `fakeBrowser` only, no E2E; golden cases from the reference sheet plus property checks; captured, scrubbed Divar fixtures; happy-dom anchor tests; Apps Script split into a pure core tested in-process with the extension's sheet client; TDD for pure modules; pre-commit hook, no CI; opt-in `check:divar` and a manual release checklist.
- [Comparison against Saved listings on the Info card](issues/14-comparison-against-saved.md): Detail panel only, one line ranking the Listing by Real monthly cost among priced Saved listings (`رتبه N از M` plus gap to the cheapest), computed locally from cached price inputs, cheapest Conversion end on both sides, hidden below 3 others; no `list` or schema change.
- [Spec and implementation-issue slicing](issues/15-spec-slicing.md): self-contained [spec.md](spec.md) plus 11 vertical build issues in [build/](build/) (Detail tracer → Convertible → List band; Cost settings; broken state; sheet connection (HITL) → save/Note → recompute, Price change, comparison; release run (HITL)); Apps Script bundled from TS into one pasted `Code.gs`; schema v1.0.

## Not yet specified

Nothing: the destination is reached. The spec and build issues are written; this map is complete.

<!-- All earlier fog graduated on 2026-12-16 into: Price changed since saved, Resilience to Divar changes, Testing strategy, Comparison against Saved listings on the Info card, Spec and implementation-issue slicing. -->

## Out of scope

- Publishing to the Chrome Web Store (and the Google OAuth verification it would require).
- Auto-fetching the dollar rate from a public source; the Dollar rate scenario is entered manually.
- A comparison/ranking view inside the extension; the Tracking sheet is the comparison view.
- Non-Chromium browsers (Firefox, Safari).
- Divar categories other than `rent-apartment` (sale, villa, office...).
- A per-Listing "no agent" switch (Commission off for one Listing): Commission stays always charged, and zeroing both Commission rates globally covers owner-only hunting; Divar's `BUSINESS_SECTION` is not a reliable automatic signal. Ruled out in [Save / Note interaction flow](issues/10-save-note-flow.md).
- Detecting Listings deleted or expired on Divar: it would need a sweep of detail fetches over every Saved listing; the dead link in the Tracking sheet suffices. Ruled out in [Price changed since saved](issues/11-price-changed-since-saved.md).

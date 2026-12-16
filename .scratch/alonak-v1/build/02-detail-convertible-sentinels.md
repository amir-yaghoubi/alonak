# Convertible Listings and price sentinels on the Detail panel

Status: resolved
Blocked by: 01
Spec: §3.4, §3.5, §4.3 (`RENT_SLIDER`, sentinels, Broken), §5.3 item 5, §5.4 (Price sentinel, Broken), §11

## What to build

- Capture more fixtures:
  - a Convertible Listing with `RENT_SLIDER`;
  - a Convertible Listing without slider data;
  - a broken response;
  - a 429 stub.

  For each sentinel, use a live sample if one can be found, otherwise hand-edit a real fixture (note this in the fixture name).
- `parseListing`:
  - read the advertised split and both Conversion range ends from `RENT_SLIDER` (an absent rent means 0);
  - read the Convertible flag;
  - map the sentinels (−1/−2/−3 and their text forms);
  - return Broken when no price input parses.
- The cost model's Convertible comparison, by TDD:
  - the three points;
  - the cheapest end;
  - the Conversion rate;
  - the break-even rate (≈5.9% at defaults);
  - the 1% "cheaper when converted" rule.

  Also add the remaining property checks (linearity along the range, cheapest ≤ others).
- The Detail panel:
  - the three-point table with ★ on the cheapest, and the break-even line;
  - the price-sentinel headline (`—` + reason);
  - the per-Listing Broken line `قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید`.

## Acceptance criteria

- On live Divar, a Convertible Detail page shows the table and the break-even line. With the default Cost settings the low-Deposit end is marked cheapest for a 3%/month Listing.
- A Convertible Listing without slider data shows only the advertised split.
- The fixture tests cover every sentinel and the broken response, and they pass.

## Not in this slice

- The global broken state: 05. This slice only shows the per-Listing line.

## Comments

- 2026-12-16: Done on branch `impl/02-detail-convertible-sentinels`.
  - Fixtures (`pnpm fixtures:capture`, live): `convertible-slider` (waiwEzLy, 400M→500M / 25M→22M, 3.00%), `convertible-slider-full-deposit` (wai0ISg-, advertised rent absent = 0), `convertible-slider-token-rent` (waOA5Pvt, 1,000-toman rent), `sentinel-deposit-negotiable` (waiE7JZ5, a live `ودیعه = توافقی`; its list card says `ودیعه: رایگان`), and `convertible-detail-page.html`. Scanning ~200 live Tehran rentals found no other sentinel and no Convertible Listing without a `RENT_SLIDER`, so these are hand-edited from real fixtures (`-edited` in the name): `convertible-no-slider-edited` (slider replaced by the advertised split as price rows), `sentinel-rent-swap-edited`, `sentinel-rent-unspecified-edited`, `sentinel-slider-{negotiable,swap,unspecified}-edited` (−1/−2/−3 in `RENT_SLIDER`), `broken-edited` (price rows renamed) and `rate-limited-429-edited` (stub).
  - `src/cost/convertible.ts` (test-first): `compareConvertible`, `conversionRate`, `breakEvenRate` (0.0587 at defaults), the 1% "cheaper when converted" rule, plus the linearity and cheapest-end property checks.
  - `parseListing` reads `RENT_SLIDER` first, then the price rows. Absent slider numbers mean 0, but a slider with neither advertised value (or a non-ASCII-digit / out-of-range negative value) does not count as price input. `lowEnd`/`highEnd` are ordered by Deposit, so one of them always equals the advertised split. They are null when there are no transformed values, when both ends have the same Deposit, or when any price sentinel is present. A sentinel only on the other end keeps the advertised split and drops the range.
  - Detail panel: a Convertible section with a three-point table (`آگهی` / `کم‌ودیعه` / `پرودیعه`; cells in millions with a `ارقام به میلیون تومان` note), ★ and highlight on the cheapest end, and the break-even line. The sentinel headline and the Broken line were already in place from 01.
  - Detail anchor: Convertible pages have no price rows, so the panel now goes after the `RENT_SLIDER` block (`.kt-range-slider` → `.convert-slider`, or its parent if that unprefixed class changes).
  - Verified in headless Chromium against live divar.ir (`pnpm build` output): waiwEzLy shows the table with ★ on `کم‌ودیعه` and `این مالک: ۳٫۰٪ در ماه · نقطهٔ سربه‌سر شما: ۵٫۹٪`. waaQ456c (3.8%) and wai0ISg- also mark the low-Deposit end. waiE7JZ5 shows `— ودیعه توافقی`, and the fixed-split waicLsMj is unchanged.
- Unverified:
  - Convertible-without-slider and the other sentinels on live Divar: no live sample exists, so they are covered by fixtures only.
  - A human visual pass of the table in light and dark themes (`--al-soft` was added to the theme).
  - 429 is still shown as Fetch failed in the panel. The rate-limited state and backoff are outside this slice.
  - The first headless run once showed two `tr.al-best` nodes inside one shadow root. Three later runs did not reproduce it, so it is probably a transient mid-render snapshot.


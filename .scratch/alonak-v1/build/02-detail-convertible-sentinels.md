# Convertible Listings and price sentinels on the Detail panel

Status: ready-for-agent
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

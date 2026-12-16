# Comparison against Saved listings

Status: ready-for-agent
Blocked by: 07
Spec: §8.7, §5.3 item 3

## What to build

- A pure `rankAmongSaved(thisListing, savedState, outbox, costSettings)`, by TDD:
  - the pool rules (no Removed listings, no sentinels, pending outbox entries counted with their own price inputs);
  - the cheapest Conversion end on both sides;
  - this Listing counted in M when saved;
  - hidden below 3 other priced Saved listings.
- The Detail panel line, placed under Real cost over T:
  - `رتبه N از M ذخیره‌شده · X میلیون گران‌تر از ارزان‌ترین`;
  - when this Listing is the cheapest: `ارزان‌ترین از M ذخیره‌شده` + the gap to 2nd place;
  - `(با تبدیل)` when this Listing's figure is its cheapest Conversion end.

  Hidden with no sheet connected, when this Listing has a sentinel, or when the card is Broken. It recomputes on a Cost settings change and on a cache refresh.

## Acceptance criteria

- Table tests cover the rank, the gap, `(با تبدیل)` and each hide rule.
- With 3 or more Saved listings on the test Tracking sheet, the line appears on a Detail page.

# Comparison against Saved listings

Status: resolved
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

## Comments

- 2026-12-16: Done on branch `impl/10-comparison-line`.
  - `src/compare/rankAmongSaved.ts` (pure, test-first in `tests/rank-among-saved.test.ts`):
    - `rankAmongSaved({token, price}, savedState, outbox, costSettings)` returns `{rank, total, cheapest, gap, converted}`, or null when hidden. `MIN_OTHER_SAVED = 3`.
    - The pool is every token in `savedState.rows` or the outbox where `savedView(...).saved`, minus this Listing. A pending entry's `inputs.price` beats the cached row. Removed rows, pending unsaves and sentinels are left out.
    - `comparisonFigure(price, s)` gives the Real monthly cost at the cheapest of the advertised split and both Conversion ends. `converted` is true when a Conversion end is strictly cheaper than the advertised split.
    - M is the other priced Saved listings, plus 1 when this Listing is saved (by `savedView`). This Listing always uses its current Divar price, never its recorded one.
    - N is 1 + the number of others strictly cheaper. A tie with the cheapest counts as cheapest, with a gap of 0.
    - `comparisonText(r)` builds the line. The cheapest wording is `ارزان‌ترین از M ذخیره‌شده · X میلیون ارزان‌تر از دومی`; the spec only says "plus the gap to 2nd place", so the `ارزان‌تر از دومی` wording is my choice.
  - `src/ui/ComparisonLine.svelte` sits under Real cost over T (§5.3 item 3). The panel mounts it only in the figures branch, so a Broken card and a sentinel Listing never show it. It watches `savedState`, `outbox` and the connection, and takes `cost` from the panel, so it recomputes on a Cost settings change and on a cache refresh.
  - `SaveSources` gains an optional `connection` (`sheetConnectionItem` in the content script). If it is absent, the line is hidden as not connected.
  - DetailPanel changes: one import and one `{#if listing && cost}<ComparisonLine …/>{/if}` block.
  - Component tests are in `tests/comparison-line.test.ts`. They cover placement, connect, the pool threshold with a cache refresh, sentinel, Broken and a Cost settings change.
  - Open question: when this Listing is not saved and costs more than every Saved listing, N is M + 1, e.g. `رتبه ۴ از ۳ ذخیره‌شده`. This follows the spec literally (M counts this Listing only when saved). Revisit if it reads oddly.
  - Pending for the release run: with 3 or more Saved listings on the test Tracking sheet, the line appears on a Detail page (no test sheet yet).
  - Checks: `pnpm typecheck` clean; `vitest run` 557 passed. `pnpm compile` (tsc) shows one error, in `tests/sheet-connection-section.test.ts:30`, which this branch does not touch.

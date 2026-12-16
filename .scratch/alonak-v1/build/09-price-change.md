# Price change flag and history

Status: resolved
Blocked by: 07
Spec: §8.1 (`upsert` price history, `list` `price`), §8.6, §5.2 item 1 (chip), §5.3 item 6

## What to build

- Script core: the price-history shift on `upsert`. When the advertised split or the sentinel changes, copy the old values into `ودیعه قبلی` / `اجاره قبلی` and stamp `تغییر قیمت در`. One level only. Make sure `list` returns `price` for each row. Rebuild `Code.gs`.
- A pure `priceChange(current, baseline)`, by TDD:
  - compares the split, both range ends, the Convertible flag and the sentinel, in exact toman;
  - the baseline is the pending outbox entry, else the cached row;
  - never for Removed listings, Broken cards, or cards without current data.
- UI:
  - the Detail block with old → new, the Real monthly cost delta and `به‌روزرسانی در شیت`;
  - the List chip `قیمت تغییر کرده` with a tooltip, which refreshes on click.

  The refresh is an ordinary save through 07.

## Acceptance criteria

- Unit and contract tests cover:
  - the flag against the cache;
  - the flag against a pending outbox entry (never flagged for the renter's own unsent save);
  - the history shift;
  - the marker clearing after a refresh.

## Comments

- 2026-12-16: Done on branch `impl/09-price-change`.
  - Script core (`apps-script/core.ts`), test-first in `tests/script-upsert.test.ts`:
    - `upsert` reads the Deposit and rent cells before writing. If the row had a recorded split and the written split or sentinel differs, `shiftPriceHistory` copies the old cells into `prevDeposit` / `prevRent` (sentinel text stays text) and stamps `priceChangedAt` with a `Date`.
    - Numbers are compared by value, so `"500000000"` text and `500000000` count as equal. A first insert, an upsert with no `deposit`/`rent` keys, and a range-end change alone record nothing. One level only; the Note is never touched.
    - The columns already existed in `SHEET_COLUMNS` (06), so the schema version stays `1.0`. `list` already returned `price`. `Code.gs` was rebuilt.
  - `src/sheet/priceChange.ts` (pure, `tests/price-change.test.ts`):
    - `priceChange(current, baseline)` → `{before, after, splitChanged, rangeChanged} | null`, in exact toman, over the split, both range ends, the Convertible flag and the sentinel (field and kind).
    - `priceChangeFor(token, current, savedState, outbox)` applies `savedView(...).saved` (no Removed listings, no pending unsave) and `baselinePrice` (the pending entry, else the cached row).
    - `priceChangeView(change, settings)` → `{lines, delta, tooltip}`. The range line shows only when the range changed. The delta is the advertised split's Real monthly cost, and it is null when either side has a sentinel or the split is unchanged.
  - Contract tests (`tests/price-change-contract.test.ts`): eight fixtures round-trip through `upsert` and `list` with an equal `price`, so a saved Listing is never flagged against its own save. The tests also cover a flag against the cache, a refresh that clears the marker and writes the history, a queued refresh (the pending entry is the baseline), a Note save at a new price, and a Removed listing.
  - UI:
    - `SaveControl.priceChange(price)` is null while a write is in flight. `SaveControl.refresh(listing)` is an ordinary `save` that keeps the current Note optimistically.
    - Detail: new `src/ui/PriceChangeBlock.svelte` (§5.3 item 6), placed before the Save section.
    - List: an amber chip `قیمت تغییر کرده` in `.al-row1`, with the tooltip `ودیعه X ← Y · اجاره …`. Clicking it refreshes.
    - Gone, Broken, loading and failed cards pass no price, so they are never flagged. Tests are in `tests/price-change-ui.test.ts`.
  - Unverified:
    - the history shift in real Apps Script (`Date` stamp, sentinel text copied into the previous columns);
    - the chip and the block by eye, in light and dark themes, and the chip's tooltip on Divar;
    - a real Divar price change on a Saved listing.

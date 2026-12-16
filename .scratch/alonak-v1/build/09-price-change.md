# Price change flag and history

Status: ready-for-agent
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

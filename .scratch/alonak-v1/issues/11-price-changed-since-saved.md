# Price changed since saved

Type: grilling
Status: resolved

## Question

When a Saved listing's current Divar data (Deposit, Monthly rent, Convertible range) no longer matches what its Tracking sheet row recorded at the last write, should the extension notice, and if so where and how? Decide: whether to flag it at all in v1; where the flag shows (the Info card, the sheet, or both); what counts as a change (split, range ends, price sentinel appearing or disappearing, Listing deleted from Divar); and whether noticing a change may write to the sheet, given that viewing a Listing never writes (Tracking sheet integration ticket) and the saved-state cache holds only token, Note, updated-at and removedAt (Save / Note interaction flow ticket).

## Answer

Resolved 2026-12-16 by grilling.

### Scope

- v1 flags a **Price change** (new term in `CONTEXT.md`) on the Info card and lets the renter refresh the row in one click. Nothing is written automatically: viewing a Listing still never writes.
- A Listing deleted or expired on Divar is not detected in v1 (it would need a sweep of detail fetches over every Saved listing). The dead link in the Tracking sheet tells the renter. Ruled out of scope on the map.

### What counts as a change

Compared in exact toman, with no tolerance:
- the advertised split (Deposit, Monthly rent)
- both Conversion range ends (the Conversion rate follows from them)
- the Convertible flag gained or lost
- a price sentinel appearing or disappearing

Other Listing fields (title, area, floor...) are ignored. They are refreshed silently on the renter's next write.

### Baseline

- `list` also returns each row's recorded price inputs (advertised split, both range ends, the Convertible flag, the sentinel). The saved-state cache keeps them. This is a minor schema change, with no new columns for it.
- The baseline is the pending outbox entry for the token if there is one, otherwise the cached row. This way the renter's own unsent save is never flagged.
- Removed listings are never flagged, because cards show them as not saved.
- Comparison runs whenever a card has current Divar data, which List pages already fetch per visible card, so it costs no extra requests.

### Info card

- **Detail panel**: the line `قیمت از زمان ذخیره تغییر کرده`, then old → new for Deposit and Monthly rent (and the range if it changed), the Real monthly cost delta, and a `به‌روزرسانی در شیت` button.
- **List band**: a compact chip `قیمت تغییر کرده`. Its tooltip shows old → new. Clicking it refreshes directly.
- A refresh is an ordinary save (`upsert`) and goes through the Save / Note interaction flow: optimistic update, outbox on retryable failure. A successful response updates the cache, and the marker clears.

### Price history in the Tracking sheet

- New columns `ودیعه قبلی`, `اجاره قبلی` and `تغییر قیمت در` (a minor schema bump).
- On any `upsert` (refresh, re-save or Note save) that changes the advertised split or the sentinel, the script copies the old Deposit and Monthly rent into the previous columns and stamps `تغییر قیمت در`. The script does the diff, so the extension sends no extra fields.
- Only one level of history is kept, and only for the split, not the range ends. The Note is never touched.

# Save / Note interaction flow

Type: grilling
Status: resolved
Blocked by: 07, 08

## Question

What exactly happens when the renter uses the save toggle and the inline Note editor on the Info card (layout fixed by the Info card prototype: bookmark + pencil on the List band, Save and Note section on the Detail panel)? Decide: when a save or Note edit is written to the Tracking sheet (immediately vs. debounced) and what the card shows meanwhile; what happens offline or when the sheet is unreachable (queue and retry vs. error and discard); whether unsaving deletes the row or marks it; whether Note edits made directly in the sheet flow back to the card and how fresh the card's saved state is; and whether a per-Listing "no agent" switch (Commission off) belongs in this flow.

Inherited from the Tracking sheet integration ticket (08): writes go through `upsert` by Listing token and refresh the row's Listing fields. `list` returns the token, the Note and updated-at. Viewing never writes. Unsave semantics (delete the row vs. mark it, which would add a status column) are decided here.

## Answer

Resolved 2026-12-16 by grilling.

### Write timing

- The save toggle (bookmark) writes to the Tracking sheet immediately on click, with no debounce.
- A Note is written only when the inline editor's Save button is pressed, never while typing. Saving a Note also saves the Listing (from the Info card prototype ticket), including a Removed listing.
- Clearing a Note to empty and saving keeps the Listing saved with an empty Note. Only the bookmark unsaves.

### What the card shows meanwhile

The card updates optimistically: the bookmark fills (or empties) at once and the Note preview updates at once, with a small syncing dot. On success the dot disappears.

### Failures: queue and retry

- **Retryable failures** (network error, server error, quota) put the write into a persistent outbox in `chrome.storage.local`.
  - An entry holds the write type (save, Note, unsave) and the Listing's inputs (Divar fields, advertised split, range ends). Cost figures are computed when the entry is actually sent, from the Cost settings current at that moment, so a queued row never carries stale figures.
  - Entries coalesce per Listing token: only the latest is kept (save then unsave before sending leaves one unsave).
  - The outbox is retried after the next successful sheet call and on a `chrome.alarms` timer every 5 minutes while it is not empty. Entries never expire.
  - While an entry is pending, the card shows `در انتظار همگام‌سازی` and the toolbar badge (shared with the failed-`recomputeAll` badge from the Settings page ticket) is lit.
- **Non-retryable failures** (wrong secret, schema major mismatch, misconfigured deployment) block the write; the card reverts and shows the error with a link to the settings page.

### Unsave marks the row: Removed listing

- Unsaving does not delete the row. The script sets a new `حذف‌شده در` column to the unsave date; an empty cell means the Listing is saved. The row, its Note and the renter's own columns are kept. This term is now **Removed listing** in `CONTEXT.md`.
- Saving again clears `حذف‌شده در` and restores the old Note into the card's preview.
- No confirmation and no undo toast: clicking the bookmark again re-saves.
- An unsave for a token with no row is a no-op success.
- `list` returns Removed rows with a `removedAt` field; the card shows them as not saved.
- `recomputeAll` keeps recomputing Removed rows.
- The template's filter view and the Summary formulas (cheapest, average, count) exclude Removed rows.
- Schema change for the Tracking sheet integration ticket: the new column and the unsave write bump the **minor** schema version.

### Freshness and sheet edits flowing back

- The saved-state cache (token, Note, updated-at, removedAt) lives in `chrome.storage.local`.
- When a Divar tab loads and the cache is older than 5 minutes, the cards render from the cache at once and a `list` call refreshes it in the background; cards update when it returns.
- Each successful `upsert` response also updates the cache for that token.
- So a Note edited directly in the sheet reaches cards within about 5 minutes.
- Conflicts: last write wins. No `updated-at` precondition.

### Preconditions

- With no sheet connected, save and Note show an inline prompt `اول شیت را وصل کنید` linking to the settings page. There is no local-only store of Saved listings.
- The buttons are disabled while the Listing's data is still loading. A Listing with a price sentinel can be saved (stored as the Tracking sheet integration ticket describes).

### Per-Listing "no agent" switch

Not in v1. Commission stays always charged; zeroing both Commission rates globally covers owner-only hunting. Ruled out of scope on the map (Divar's `BUSINESS_SECTION` was considered as an automatic signal but is not reliable).

## Comments

- 2026-12-16: The Price changed since saved ticket (11) adds the recorded price inputs (split, range ends, Convertible flag, sentinel) to the saved-state cache via `list`, and adds a Price change refresh that is an ordinary save through this flow.

# Save, unsave and Note

Status: resolved
Blocked by: 03, 06
Spec: §8.1 (`upsert`, `unsave`), §8.2, §8.5, §5.2 items 3–4, §5.3 item 7, §5.4 (No sheet connected, Pending sync), §6 (`savedState`, `outbox`), §9 (orange badge), §11 (contract suite)

## What to build

- Script core, by TDD:
  - `upsert`: find or append by token; write only the present keys (an absent key keeps its cell); the `HYPERLINK` link cell; `savedAt` / `updatedAt`; clear `removedAt`;
  - `unsave`: set `removedAt`; a no-op success when the token has no row.

  Rebuild `Code.gs`.
- The service-worker save, Note and unsave messages:
  - figures are computed at send time from the current Cost settings;
  - every successful response updates `savedState` for that token.
- The outbox, by TDD with fake timers:
  - coalesced per token (latest wins);
  - retried after any successful call and on a 5-minute `chrome.alarms` timer;
  - entries never expire;
  - non-retryable errors revert the card and show the error.
- Saved-state freshness: when a Divar tab loads and the cache is older than 5 min, a background `list` runs while the cards render from the cache.
- UI on both cards:
  - the bookmark toggle;
  - the Note button and the inline editor (saving a Note saves the Listing);
  - the `✎` preview line on the List band and the Note preview on the Detail panel;
  - the optimistic update with a syncing dot;
  - `در انتظار همگام‌سازی`;
  - `اول شیت را وصل کنید` with no sheet connected;
  - buttons disabled while loading, Broken or Gone (unsave still allowed);
  - Removed listings shown as not saved, with their Note restored on re-save.
- The orange badge while the outbox is non-empty.

## Acceptance criteria

- The contract suite passes:
  - coalescing;
  - retry after success and on the alarm;
  - the 5-min refresh;
  - the major-version write block;
  - last write wins;
  - an absent key keeps its cell.
- Against the test Tracking sheet (the maintainer can check it, or note it for the release run):
  - save, Note, unsave and re-save behave as in §8.5;
  - an offline save drains when back online.

## Comments

- 2026-12-16: Done on branch `impl/07-save-note`.
  - Script core (`apps-script/core.ts`), test-first in `tests/script-upsert.test.ts`:
    - `upsert {row}` finds the row by token or appends one, and writes only the keys present. `null` empties a cell; an absent key keeps it. It sets `updatedAt`, sets `savedAt` when empty (first insert), and clears `removedAt`.
    - Booleans become ✓/✗. `title` becomes `=HYPERLINK("https://divar.ir/v/<token>", "<title>")`, with quotes doubled. Other text starting with `=` is stored with a leading apostrophe, so Divar text can never become a formula.
    - Tokens must match `[A-Za-z0-9_-]`. Script-only keys (`savedAt`, `updatedAt`, `removedAt`, `prev*`, `priceChangedAt`) and unknown keys are a `bad_request`, and nothing is written.
    - `unsave {token}` sets `removedAt` and returns the row summary, or `{row: null}` as a no-op success.
    - Times are written as `Date` cells. `Code.gs` was rebuilt.
    - The price-history shift is left to 09 (a comment marks the spot in `upsert`).
  - Wire types in `src/shared/sheetSchema.ts`: `UpsertRow`, `UpsertKey`, `SCRIPT_KEYS`, and `SheetActions.upsert` / `.unsave`.
  - `src/sheet/upsertRow.ts`: `upsertRow(token, listing, settings, note?)` and `costFigures(price, area, settings)`, which are also meant for 08. Figures are whole toman. A sentinel empties the cost cells. A missing optional field is left out. The Conversion rate is stored in % per month.
  - Outbox (`src/sheet/outbox.ts`):
    - `local:outbox` maps a token to `{id, type, token, inputs: ParsedListing | null, note?, queuedAt}`.
    - `coalesce` keeps the latest entry, but carries an unsent Note forward, so Note → unsave → save while offline keeps the Note.
    - `savedView` merges the outbox with `savedState` for a card. `baselinePrice` is for 09.
  - Writer (`src/sheet/writer.ts`, service worker):
    - `write` sends at once and computes figures from the current Cost settings. Its result is `synced` (with `savedState` updated), `queued` (retryable), `no-sheet` or `error`.
    - `drain` sends the oldest entries first. It stops at a retryable failure. It drops a `bad_request` entry and keeps the others; entries never expire.
    - Any success, including ones through `writer.observe(client)` such as `connectSheet`, queues a drain and calls `onSuccess` (08's hook).
    - `refreshIfStale` runs `list` when `savedState` is more than 5 minutes old.
    - All sheet calls of the writer are serialised.
  - Retry and badge:
    - `src/sheet/outboxRetry.ts` keeps a 5-minute `chrome.alarms` alarm while the outbox is non-empty, and feeds the badge input.
    - `src/badge/orange.ts` is a minimal orange badge with `setOrangeInput('outbox' | 'recomputeFailure', on)`. Slice 05's red/orange module should absorb it.
  - Messages: `sheetWrite {request}` → `WriteOutcome`, and `refreshSavedState`. The content script sends the latter on each List or Detail route.
  - UI (`src/ui/saveControl.svelte.ts`, shared by `ListBand` and `DetailPanel`):
    - the bookmark toggle and the Note editor (Save / انصراف);
    - an optimistic update with a syncing dot;
    - `در انتظار همگام‌سازی`;
    - `اول شیت را وصل کنید` and error lines with a settings link;
    - the `✎` line on the band and the Note preview on the panel;
    - the §5.4 disable rules (Gone/Broken: unsave only);
    - Removed listings shown as not saved, with their Note restored on re-save.
  - Contract suite (`tests/save-contract.test.ts`, harness plus fake timers) covers:
    - coalescing;
    - retry after a success and after a connect;
    - retry on the alarm (fake `alarms` on fake timers);
    - figures computed at send time;
    - the 5-minute refresh, with sheet edits flowing back;
    - the major-version write block;
    - a wrong secret;
    - last write wins;
    - an absent key keeping its cell.

    UI tests are in `tests/save-ui.test.ts`, for both cards. In total, 477 tests pass and typecheck is clean.
  - Headless check on live `divar.ir/s/tehran/rent-apartment` with no sheet connected: the bands' Save and Note were enabled, and clicking Save showed `اول شیت را وصل کنید` without navigating.
- Pending for the release run (no test Tracking sheet is set up yet):
  - save, Note, unsave and re-save against a real sheet (§8.5);
  - an offline save that drains when the connection is back;
  - `Code.gs` `upsert` / `unsave` in real Apps Script, including `Date` cells reading back through `list`, the apostrophe guard, and the `HYPERLINK` cell;
  - the orange badge by eye, and the alarm firing in a real service worker;
  - the Detail panel's Save section by eye, in light and dark themes.

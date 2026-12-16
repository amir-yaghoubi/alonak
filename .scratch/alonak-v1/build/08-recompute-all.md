# Recompute the Tracking sheet on Cost settings change

Status: resolved
Blocked by: 07
Spec: §7.3 (stale-sheet check on connect), §7.5, §8.1 (`recomputeAll`, `_meta`, `ping` meta), §9, §6 (`recomputeFailure`)

## What to build

- Script core: `recomputeAll` (cost columns for each listed token, Removed rows included) and the `_meta` write (schema version, Cost settings snapshot, `lastRecomputeAt`). `ping` returns `meta`. Rebuild `Code.gs`.
- After a Cost settings save, wait a short delay. Then recompute every row in `savedState` from its recorded price inputs and send one `recomputeAll`. Skip silently with no sheet connected.
- On connect, compare `ping`'s `meta.costSettings` with the current settings, and if they differ, run `recomputeAll` right away.
- On failure:
  - store `recomputeFailure`;
  - show the settings banner `شیت به‌روز نشد` with `تلاش دوباره`;
  - light the orange badge;
  - retry once after the next successful sheet call, and clear on success.

## Acceptance criteria

- Contract tests cover recompute after a save, the stale-sheet check on connect, and the failure flag with its auto-retry.
- On the test Tracking sheet, changing r12 updates the cost columns and `_meta`.

## Comments

- 2026-12-16: Done on branch `impl/08-recompute-all`.
  - Script core (`apps-script/core.ts`), test-first in `tests/script-recompute.test.ts`:
    - `recomputeAll {costSettings, rows: [{token, figures}]}` writes the cost columns of each listed token, Removed rows included, and returns `{updated: n}`. Tokens with no row are skipped. Note, timestamps, `removedAt` and the renter's columns are left alone.
    - All arguments are checked before anything is written. A missing or non-numeric setting, a bad token, an unknown figure key or a non-number figure is a `bad_request`.
    - It writes `_meta` with `metaRows`: schema version, the seven Cost settings and `lastRecomputeAt` as ISO text. `ping` reads the snapshot back.
    - Per-m² is not sent, because `savedState` has no area. The script derives `realMonthlyPerM2` from the row's own area cell and the new `realMonthly`, with the same `perSquareMetre`. A non-numeric area, or an empty `realMonthly`, empties the cell.
    - `tests/script-build.test.ts` runs `recomputeAll` through the built `Code.gs` and checks that the `_meta` tab it creates is hidden.
  - Shared schema (`src/shared/sheetSchema.ts`): `recomputeAll` in `SheetActions`, `RECOMPUTE_KEYS`, `RecomputeFigures`, `COST_SETTING_KEYS`, `metaSnapshot` and `sameCostSettings`. The core now uses `COST_SETTING_KEYS` in place of its own list.
  - Extension (`src/sheet/recompute.ts`):
    - `createRecomputer` provides `run`, `schedule` (3 s debounce, `RECOMPUTE_DELAY_MS`), `retryIfFailed` and `recomputeIfStale`. Runs are serialised.
    - Each `savedState` row, Removed ones included, is recomputed with `costFigures(price, null, settings)`.
    - With no sheet connected, a run is skipped and clears any stored failure.
    - `recomputeFailureItem` (`local:recomputeFailure`, `{failedAt, error} | null`) holds a failure.
    - `watchCostSettings` schedules a run only when a model input changed, so a `dollarEditedAt`-only write is ignored.
    - `watchRecomputeFailure` drives `badge.setOrangeInput('recomputeFailure', …)`.
  - Service worker:
    - The recomputer uses `writer.observe(client)`, so a recompute's success also drains the outbox.
    - The writer's `onSuccess` calls `retryIfFailed`. It is skipped while a run is in flight, so a failed retry never loops; the next unrelated success tries once more.
  - Connect (`src/sheet/connection.ts`): `ConnectDeps.afterConnect(meta)` runs after `list` reloads `savedState`, because the recompute needs those rows. A missing `_meta`, or one that differs from the current settings, triggers a run. Its failure never fails the connection.
  - Settings page:
    - `RecomputeBanner.svelte`, above the Cost settings, shows `شیت به‌روز نشد` with `تلاش دوباره` while `recomputeFailure` is set.
    - The button sends the new `retryRecompute` message.
  - Tests:
    - `tests/recompute-contract.test.ts` (harness plus fake timers) covers:
      - the delayed single call over Saved and Removed rows, with `_meta` checked;
      - coalescing;
      - a settings write that changes no input;
      - no sheet connected;
      - the stale-sheet check on connect (differs, missing, matches);
      - the failure flag and orange badge, the auto-retry after a save, a failed retry that does not loop, and a manual retry.
    - `tests/recompute-banner.test.ts` covers the banner.
    - 550 tests pass, typecheck is clean, and `pnpm build:script` and `pnpm build` succeed.
- Pending for the release run (no test Tracking sheet is set up yet):
  - on the test Tracking sheet, change r12 and confirm the cost columns and `_meta` update;
  - `_meta` created hidden in real Apps Script;
  - the banner and the orange badge by eye.

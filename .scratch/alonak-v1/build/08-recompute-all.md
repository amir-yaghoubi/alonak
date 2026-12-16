# Recompute the Tracking sheet on Cost settings change

Status: ready-for-agent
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

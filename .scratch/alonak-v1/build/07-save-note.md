# Save, unsave and Note

Status: ready-for-agent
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

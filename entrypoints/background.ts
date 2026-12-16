import { createBadge } from '@/src/badge';
import { createBrokenState, divarBrokenItem, divarReleaseItem } from '@/src/divar/brokenState';
import { createDetailCache } from '@/src/divar/detailCache';
import { fetchPauseItem } from '@/src/divar/fetchPause';
import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';
import { createSheetClient, fetchTransport, internalError } from '@/src/sheet/client';
import { checkStoredConnection, connectSheet, statusFromError, type ConnectDeps } from '@/src/sheet/connection';
import { outboxItem } from '@/src/sheet/outbox';
import { watchOutboxRetry } from '@/src/sheet/outboxRetry';
import {
  createRecomputer,
  recomputeFailureItem,
  watchCostSettings,
  watchRecomputeFailure,
  type Recomputer,
} from '@/src/sheet/recompute';
import { savedStateItem } from '@/src/sheet/savedState';
import { createSheetWriter } from '@/src/sheet/writer';
import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4). A pause left over from a stopped worker is void.
  void fetchPauseItem.setValue(null);
  // Toolbar badge (spec §9): red `!` while Divar looks changed (spec §4.5); orange inputs are set by their features.
  const badge = createBadge(browser.action);
  void divarBrokenItem.getValue().then((v) => badge.setDivarBroken(v !== null));
  divarBrokenItem.watch((v) => void badge.setDivarBroken(v !== null));
  const broken = createBrokenState({ store: divarBrokenItem });
  const fetcher = createDetailFetcher({
    onResult: (token, result, raw) => void broken.recordDetail(token, result, raw?.sample),
    cache: createDetailCache(),
    onPauseChange: (until) => {
      // Cards in every tab watch this to show the Rate-limited state.
      void fetchPauseItem.setValue(until);
      keepAliveWhilePaused(until !== null);
    },
  });
  // The only caller of the Tracking sheet script (spec §8.1).
  const client = createSheetClient(fetchTransport());
  // Saves, Notes and unsaves, the outbox and the saved-state refresh (spec §8.5).
  // Built after the writer, which retries it on success.
  let recompute: Recomputer;
  const writer = createSheetWriter({
    client,
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    outboxItem,
    now: () => new Date(),
    // A failed recomputeAll is retried once after the next successful sheet call (spec §7.5).
    onSuccess: () => void recompute.retryIfFailed(),
    // The stale-sheet check a connect left owed when its list failed (spec §7.3).
    afterConnect: (meta) => recompute.recomputeIfStale(meta),
  });
  const observed = writer.observe(client);
  // Recompute the sheet's cost columns after a Cost settings save (spec §7.5).
  recompute = createRecomputer({
    client: observed,
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    failureItem: recomputeFailureItem,
    now: () => new Date(),
  });
  watchCostSettings(costSettingsItem, () => recompute.schedule());
  watchRecomputeFailure(recomputeFailureItem, (on) => void badge.setOrangeInput('recomputeFailure', on));
  const sheet: ConnectDeps = {
    // Any successful sheet call, connecting included, retries the outbox.
    client: observed,
    connectionItem: sheetConnectionItem,
    savedStateItem,
    now: () => new Date(),
    // The stale-sheet check (spec §7.3).
    afterConnect: (meta) => recompute.recomputeIfStale(meta),
    // In line with saves, so a write in flight cannot land across the reset.
    exclusive: (fn) => writer.exclusive(fn),
  };
  watchOutboxRetry({
    outboxItem,
    alarms: browser.alarms,
    drain: () => writer.drain(),
    setOutboxPending: (pending) => void badge.setOrangeInput('outbox', pending),
  });

  browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    switch (message.type) {
      case 'fetchListing':
        void fetcher.fetchListing(message.token, { useCache: message.useCache }).then(sendResponse);
        return true; // respond asynchronously
      case 'reportDivarBroken':
        void broken.raise(message.dependency, { sampleToken: message.token ?? null });
        return false;
      case 'reportDivarRelease':
        void divarReleaseItem.setValue(message.release);
        return false;
      case 'openCostSettings':
        void browser.runtime.openOptionsPage();
        return false;
      case 'connectSheet':
        void connectSheet({ url: message.url, secret: message.secret }, sheet)
          .catch((err) => ({ status: statusFromError(internalError(err)), listed: null }))
          .then(sendResponse);
        return true;
      case 'checkSheetConnection':
        void checkStoredConnection(sheet)
          .catch((err) => statusFromError(internalError(err)))
          .then(sendResponse);
        return true;
      case 'sheetWrite':
        void writer
          .write(message.request)
          .catch((err) => ({ status: 'error' as const, error: internalError(err) }))
          .then(sendResponse);
        return true;
      case 'retryRecompute':
        void recompute
          .run()
          .catch(() => 'failed' as const)
          .then(sendResponse);
        return true;
      case 'refreshSavedState':
        void writer.refreshIfStale().catch(() => undefined);
        return false;
    }
    return false;
  });

  // There is no popup: the toolbar action opens the settings page (spec §7, §10).
  browser.action.onClicked.addListener(() => {
    void browser.runtime.openOptionsPage();
  });
});

let keepAlive: ReturnType<typeof setInterval> | null = null;

/**
 * A 429 pause (up to 5 min) has no events in it, and Chrome stops an idle worker
 * after 30 s, which would drop the queued requests. Extension API calls reset
 * the idle timer, so ping one while paused.
 */
function keepAliveWhilePaused(paused: boolean): void {
  if (paused && !keepAlive) keepAlive = setInterval(() => void browser.runtime.getPlatformInfo(), 20_000);
  if (!paused && keepAlive) {
    clearInterval(keepAlive);
    keepAlive = null;
  }
}

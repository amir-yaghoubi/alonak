import { createBadge } from '@/src/badge';
import { createBrokenState, divarBrokenItem } from '@/src/divar/brokenState';
import { createDetailCache } from '@/src/divar/detailCache';
import { fetchPauseItem } from '@/src/divar/fetchPause';
import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';
import { createSheetClient, fetchTransport } from '@/src/sheet/client';
import { checkStoredConnection, connectSheet, statusFromError, type ConnectDeps } from '@/src/sheet/connection';
import { savedStateItem } from '@/src/sheet/savedState';
import { sheetConnectionItem } from '@/src/settings/storage';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4). A pause left over from a stopped worker is void.
  void fetchPauseItem.setValue(null);
  // Red `!` while Divar looks changed (spec §4.5, §9). Other inputs (orange) are set by their features.
  const badge = createBadge(browser.action);
  void divarBrokenItem.getValue().then((v) => badge.set({ divarBroken: v !== null }));
  divarBrokenItem.watch((v) => void badge.set({ divarBroken: v !== null }));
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
  const sheet: ConnectDeps = {
    client: createSheetClient(fetchTransport()),
    connectionItem: sheetConnectionItem,
    savedStateItem,
    now: () => new Date(),
  };

  browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    switch (message.type) {
      case 'fetchListing':
        void fetcher.fetchListing(message.token, { useCache: message.useCache }).then(sendResponse);
        return true; // respond asynchronously
      case 'reportDivarBroken':
        void broken.raise(message.dependency, { sampleToken: message.token ?? null });
        return false;
      case 'openCostSettings':
        void browser.runtime.openOptionsPage();
        return false;
      case 'connectSheet':
        void connectSheet({ url: message.url, secret: message.secret }, sheet)
          .catch((err) => ({ status: statusFromError({ kind: 'retryable', cause: 'internal', detail: String(err) }), listed: null }))
          .then(sendResponse);
        return true;
      case 'checkSheetConnection':
        void checkStoredConnection(sheet)
          .catch((err) => statusFromError({ kind: 'retryable', cause: 'internal', detail: String(err) }))
          .then(sendResponse);
        return true;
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

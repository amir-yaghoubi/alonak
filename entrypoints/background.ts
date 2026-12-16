import { createDetailCache } from '@/src/divar/detailCache';
import { fetchPauseItem } from '@/src/divar/fetchPause';
import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4). A pause left over from a stopped worker is void.
  void fetchPauseItem.setValue(null);
  const fetcher = createDetailFetcher({
    cache: createDetailCache(),
    onPauseChange: (until) => {
      // Cards in every tab watch this to show the Rate-limited state.
      void fetchPauseItem.setValue(until);
      keepAliveWhilePaused(until !== null);
    },
  });

  browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    switch (message.type) {
      case 'fetchListing':
        void fetcher.fetchListing(message.token, { useCache: message.useCache }).then(sendResponse);
        return true; // respond asynchronously
      case 'openCostSettings':
        void browser.runtime.openOptionsPage();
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

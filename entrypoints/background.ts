import { createDetailCache } from '@/src/divar/detailCache';
import { fetchPauseItem } from '@/src/divar/fetchPause';
import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4). A pause left over from a stopped worker is void.
  void fetchPauseItem.setValue(null);
  const fetcher = createDetailFetcher({
    cache: createDetailCache(),
    // Cards in every tab watch this to show the Rate-limited state.
    onPauseChange: (until) => void fetchPauseItem.setValue(until),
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

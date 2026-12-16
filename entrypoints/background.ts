import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4).
  const fetcher = createDetailFetcher();

  browser.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    switch (message.type) {
      case 'fetchListing':
        void fetcher.fetchListing(message.token).then(sendResponse);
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

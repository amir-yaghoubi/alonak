import { createDetailFetcher } from '@/src/divar/fetchQueue';
import type { Message } from '@/src/messages';
import { createSheetClient, fetchTransport } from '@/src/sheet/client';
import { checkStoredConnection, connectSheet, statusFromError, type ConnectDeps } from '@/src/sheet/connection';
import { savedStateItem } from '@/src/sheet/savedState';
import { sheetConnectionItem } from '@/src/settings/storage';

export default defineBackground(() => {
  // One queue for all tabs (spec §4.4).
  const fetcher = createDetailFetcher();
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
        void fetcher.fetchListing(message.token).then(sendResponse);
        return true; // respond asynchronously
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

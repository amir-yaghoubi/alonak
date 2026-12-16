import type { DetailFetchResult } from '@/src/divar/fetchQueue';

/**
 * Content script → service worker messages (spec §2 "Message passing").
 * Content scripts never call Divar's API or the sheet directly.
 */
export type Message = { type: 'fetchListing'; token: string } | { type: 'openCostSettings' };

export interface MessageResponses {
  fetchListing: DetailFetchResult;
  openCostSettings: void;
}

export function sendMessage<M extends Message>(message: M): Promise<MessageResponses[M['type']]> {
  return browser.runtime.sendMessage(message) as Promise<MessageResponses[M['type']]>;
}

/** Result for a message the service worker could not answer (e.g. it was restarting). */
export function fetchFailed(err: unknown): DetailFetchResult {
  return { status: 'failed', reason: `message: ${String(err)}` };
}

import type { DivarDependency } from '@/src/divar/brokenState';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import type { ConnectionStatus, ConnectOutcome } from '@/src/sheet/connection';

/**
 * Content script → service worker messages (spec §2 "Message passing").
 * Content scripts never call Divar's API or the sheet directly. The settings page
 * uses the same channel for the sheet: only the service worker calls the script.
 */
export type Message =
  /** `useCache`: List pages read the 30-minute detail cache; Detail pages always refetch (spec §4.4). */
  | { type: 'fetchListing'; token: string; useCache?: boolean }
  | { type: 'openCostSettings' }
  /** A DOM anchor trigger fired on a Divar page (spec §4.5): raise the broken state. */
  | { type: 'reportDivarBroken'; dependency: DivarDependency; token?: string }
  /** `تست اتصال`: ping, and only on success store the connection and reload `savedState`. */
  | { type: 'connectSheet'; url: string; secret: string }
  /** Ping the stored connection for the status line; stores nothing. */
  | { type: 'checkSheetConnection' };

export interface MessageResponses {
  fetchListing: DetailFetchResult;
  openCostSettings: void;
  reportDivarBroken: void;
  connectSheet: ConnectOutcome;
  checkSheetConnection: ConnectionStatus;
}

export function sendMessage<M extends Message>(message: M): Promise<MessageResponses[M['type']]> {
  return browser.runtime.sendMessage(message) as Promise<MessageResponses[M['type']]>;
}

/** Result for a message the service worker could not answer (e.g. it was restarting). */
export function fetchFailed(err: unknown): DetailFetchResult {
  return { status: 'failed', reason: `message: ${String(err)}` };
}

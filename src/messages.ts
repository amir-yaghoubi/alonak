import type { DivarDependency } from '@/src/divar/brokenState';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import type { ConnectionStatus, ConnectOutcome } from '@/src/sheet/connection';
import { internalError } from '@/src/sheet/client';
import type { WriteRequest } from '@/src/sheet/outbox';
import type { RecomputeOutcome } from '@/src/sheet/recompute';
import type { WriteOutcome } from '@/src/sheet/writer';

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
  /** The page's `window.env.RELEASE_VERSION`, kept for the diagnostic report (spec §7.4). */
  | { type: 'reportDivarRelease'; release: string }
  /** `تست اتصال`: ping, and only on success store the connection and reload `savedState`. */
  | { type: 'connectSheet'; url: string; secret: string }
  /** Ping the stored connection for the status line; stores nothing. */
  | { type: 'checkSheetConnection' }
  /** Save, Note or unsave from a card (spec §8.5). Figures are computed in the worker when sent. */
  | { type: 'sheetWrite'; request: WriteRequest }
  /** A Divar tab loaded: `list` into `savedState` if it is older than 5 minutes (spec §8.5). */
  | { type: 'refreshSavedState' }
  /** The settings banner's `تلاش دوباره`: run `recomputeAll` now (spec §7.5). */
  | { type: 'retryRecompute' };

export interface MessageResponses {
  fetchListing: DetailFetchResult;
  openCostSettings: void;
  reportDivarBroken: void;
  reportDivarRelease: void;
  connectSheet: ConnectOutcome;
  checkSheetConnection: ConnectionStatus;
  sheetWrite: WriteOutcome;
  refreshSavedState: void;
  retryRecompute: RecomputeOutcome;
}

export function sendMessage<M extends Message>(message: M): Promise<MessageResponses[M['type']]> {
  return browser.runtime.sendMessage(message) as Promise<MessageResponses[M['type']]>;
}

/** Result for a message the service worker could not answer (e.g. it was restarting). */
export function fetchFailed(err: unknown): DetailFetchResult {
  return { status: 'failed', reason: `message: ${String(err)}` };
}

/** Outcome for a write the service worker could not answer: shown as an error, never queued. */
export function writeFailed(err: unknown): WriteOutcome {
  return { status: 'error', error: internalError(err, 'message') };
}

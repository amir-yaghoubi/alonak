/**
 * Connecting a Tracking sheet (spec §7.3): URL validation, the test-and-store flow,
 * and the settings page's status line. Runs in the service worker; the settings
 * page reaches it through the `connectSheet` / `checkSheetConnection` messages.
 */
import type { SheetMeta } from '@/src/shared/sheetSchema';
import type { StorageItem } from '@/src/shared/storageItem';
import type { SheetClient, SheetConnection, SheetError } from './client';
import { EMPTY_SAVED_STATE, savedStateFromList, type SavedState } from './savedState';

/**
 * Where the renter's setup guide (docs/setup-guide.md) is published.
 * TODO(maintainer): point at the published guide once the repo has a public home.
 */
export const SETUP_GUIDE_URL = 'https://github.com/amir-yaghoubi/alonak/blob/main/docs/setup-guide.md';
/** Where to get the current Code.gs after a schema major change. */
export const SCRIPT_UPDATE_URL = `${SETUP_GUIDE_URL}#update-the-script`;

const EXEC_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

/** Why a pasted `/exec` URL is refused: nothing entered, or not a web-app `/exec` URL. */
export type ExecUrlError = 'empty' | 'shape';

export function validateExecUrl(text: string): { ok: true; url: string } | { ok: false; error: ExecUrlError } {
  const url = text.trim();
  if (url === '') return { ok: false, error: 'empty' };
  if (!EXEC_URL.test(url)) return { ok: false, error: 'shape' };
  return { ok: true, url };
}

/**
 * Every status-line variant (spec §7.3), plus `testing` while a ping runs. Error
 * kinds keep the `SheetError` spelling. The words are in `src/ui/sheetText.ts`.
 */
export type ConnectionStatus =
  | { kind: 'not-configured' }
  | { kind: 'testing' }
  | { kind: 'connected'; schemaVersion: string; title: string }
  | { kind: 'misconfigured'; detail: string }
  | { kind: 'bad_secret' }
  | { kind: 'schema_mismatch'; scriptVersion: string | null }
  | { kind: 'unreachable'; detail: string };

export function statusFromError(error: SheetError): ConnectionStatus {
  switch (error.kind) {
    case 'misconfigured':
    case 'bad_request':
      return { kind: 'misconfigured', detail: error.detail };
    case 'bad_secret':
      return { kind: 'bad_secret' };
    case 'schema_mismatch':
      return { kind: 'schema_mismatch', scriptVersion: error.scriptVersion };
    case 'retryable':
      return { kind: 'unreachable', detail: error.detail };
  }
}

export interface ConnectDeps {
  client: SheetClient;
  connectionItem: StorageItem<SheetConnection | null>;
  savedStateItem: StorageItem<SavedState>;
  now(): Date;
  /**
   * After `list` reloaded `savedState`: the stale-sheet check (spec §7.3), given
   * `ping`'s `_meta` snapshot. Its failure never fails the connection. When `list`
   * fails, the check is left in `savedState` for the writer's next refresh.
   */
  afterConnect?(meta: SheetMeta | null): Promise<void>;
  /**
   * Runs the ping, store and `list` as one step among the writer's sheet calls
   * (`writer.exclusive`), so a write in flight cannot land across the reset.
   */
  exclusive?<T>(fn: () => Promise<T>): Promise<T>;
}

export interface ConnectOutcome {
  status: ConnectionStatus;
  /** Rows loaded by `list` after connecting; null when not connected or `list` failed. */
  listed: number | null;
}

/**
 * `تست اتصال`: ping; only on success store the connection, clear `savedState`
 * and reload it with `list`, then run the stale-sheet check. Switching sheets migrates nothing.
 */
export async function connectSheet(connection: SheetConnection, deps: ConnectDeps): Promise<ConnectOutcome> {
  const exclusive = deps.exclusive ?? (<T>(fn: () => Promise<T>) => fn());
  const step = await exclusive(async () => {
    const ping = await deps.client.call(connection, 'ping', {});
    if (!ping.ok) return { status: statusFromError(ping.error), listed: null, meta: null };
    const { meta } = ping.data;

    await deps.connectionItem.setValue(connection);
    // Until a `list` fills it, the cache owes the stale-sheet check.
    await deps.savedStateItem.setValue({ ...EMPTY_SAVED_STATE, staleCheck: { meta } });
    const status: ConnectionStatus = { kind: 'connected', schemaVersion: ping.data.schemaVersion, title: ping.data.title };

    const list = await deps.client.call(connection, 'list', {});
    if (!list.ok) return { status, listed: null, meta: null };
    await deps.savedStateItem.setValue(savedStateFromList(list.data.rows, deps.now()));
    return { status, listed: list.data.rows.length, meta };
  });
  // Recompute needs the rows, so the stale-sheet check runs after `list`.
  if (step.listed !== null) await deps.afterConnect?.(step.meta).catch(() => undefined);
  return { status: step.status, listed: step.listed };
}

/** The settings page's status on open: ping the stored connection, if any; stores nothing. */
export async function checkStoredConnection(deps: Pick<ConnectDeps, 'client' | 'connectionItem'>): Promise<ConnectionStatus> {
  const connection = await deps.connectionItem.getValue();
  if (!connection) return { kind: 'not-configured' };
  const ping = await deps.client.call(connection, 'ping', {});
  return ping.ok
    ? { kind: 'connected', schemaVersion: ping.data.schemaVersion, title: ping.data.title }
    : statusFromError(ping.error);
}

/**
 * Connecting a Tracking sheet (spec §7.3): URL validation, the test-and-store flow,
 * and the settings page's status line. Runs in the service worker; the settings
 * page reaches it through the `connectSheet` / `checkSheetConnection` messages.
 */
import { toPersianDigits } from '@/src/format/persian';
import { SCHEMA_VERSION, type SheetMeta } from '@/src/shared/sheetSchema';
import type { SheetClient, SheetConnection, SheetError } from './client';
import { EMPTY_SAVED_STATE, savedStateFromList, type SavedState } from './savedState';

/**
 * Where the renter's setup guide (docs/setup-guide.md) is published.
 * TODO(maintainer): point at the published guide once the repo has a public home.
 */
export const SETUP_GUIDE_URL = 'https://github.com/alonak/alonak/blob/main/docs/setup-guide.md';
/** Where to get the current Code.gs after a schema major change. */
export const SCRIPT_UPDATE_URL = `${SETUP_GUIDE_URL}#update-the-script`;

const EXEC_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export function validateExecUrl(text: string): { ok: true; url: string } | { ok: false; error: string } {
  const url = text.trim();
  if (url === '') return { ok: false, error: 'آدرس /exec را وارد کنید.' };
  if (!EXEC_URL.test(url)) {
    return { ok: false, error: 'آدرس باید به شکل https://script.google.com/macros/s/…/exec باشد.' };
  }
  return { ok: true, url };
}

/** Every status-line variant (spec §7.3), plus `testing` while a ping runs. */
export type ConnectionStatus =
  | { kind: 'not-configured' }
  | { kind: 'testing' }
  | { kind: 'connected'; schemaVersion: string; title: string }
  | { kind: 'misconfigured'; detail: string }
  | { kind: 'bad-secret' }
  | { kind: 'schema-mismatch'; scriptVersion: string | null }
  | { kind: 'unreachable'; detail: string };

export function statusFromError(error: SheetError): ConnectionStatus {
  switch (error.kind) {
    case 'misconfigured':
    case 'bad_request':
      return { kind: 'misconfigured', detail: error.detail };
    case 'bad_secret':
      return { kind: 'bad-secret' };
    case 'schema_mismatch':
      return { kind: 'schema-mismatch', scriptVersion: error.scriptVersion };
    case 'retryable':
      return { kind: 'unreachable', detail: error.detail };
  }
}

export interface StatusLine {
  tone: 'neutral' | 'busy' | 'ok' | 'error';
  text: string;
  link?: { href: string; text: string };
}

export function statusLine(status: ConnectionStatus): StatusLine {
  switch (status.kind) {
    case 'not-configured':
      return { tone: 'neutral', text: 'شیتی وصل نیست. آدرس و رمز را وارد کنید و «تست اتصال» را بزنید.' };
    case 'testing':
      return { tone: 'busy', text: 'در حال تست اتصال…' };
    case 'connected':
      return {
        tone: 'ok',
        text: `وصل است به «${status.title}» (نسخهٔ شیت ${toPersianDigits(status.schemaVersion)})`,
      };
    case 'misconfigured':
      return {
        tone: 'error',
        text: 'استقرار اسکریپت درست تنظیم نشده: پاسخ JSON نبود. در Deploy، گزینه‌های Execute as: Me و Who has access: Anyone را بررسی کنید.',
      };
    case 'bad-secret':
      return { tone: 'error', text: 'رمز اشتباه است.' };
    case 'schema-mismatch': {
      const theirs = status.scriptVersion ? toPersianDigits(status.scriptVersion) : 'نامعلوم';
      const ours = toPersianDigits(SCHEMA_VERSION);
      return {
        tone: 'error',
        text: `نسخهٔ اسکریپت شیت (${theirs}) با افزونه (${ours}) نمی‌خواند. اسکریپت شیت را به‌روز کنید.`,
        link: { href: SCRIPT_UPDATE_URL, text: 'دریافت اسکریپت تازه' },
      };
    }
    case 'unreachable':
      return { tone: 'error', text: 'به اسکریپت شیت نرسیدیم. اینترنت را بررسی کنید و دوباره تلاش کنید.' };
  }
}

interface Item<T> {
  getValue(): Promise<T>;
  setValue(value: T): Promise<void>;
}

export interface ConnectDeps {
  client: SheetClient;
  connectionItem: Item<SheetConnection | null>;
  savedStateItem: Item<SavedState>;
  now(): Date;
  /**
   * After `list` reloaded `savedState`: the stale-sheet check (spec §7.3), given
   * `ping`'s `_meta` snapshot. Its failure never fails the connection.
   */
  afterConnect?(meta: SheetMeta | null): Promise<void>;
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
  const ping = await deps.client.call(connection, 'ping', {});
  if (!ping.ok) return { status: statusFromError(ping.error), listed: null };

  await deps.connectionItem.setValue(connection);
  await deps.savedStateItem.setValue(EMPTY_SAVED_STATE);
  const status: ConnectionStatus = { kind: 'connected', schemaVersion: ping.data.schemaVersion, title: ping.data.title };

  const list = await deps.client.call(connection, 'list', {});
  if (!list.ok) return { status, listed: null };
  await deps.savedStateItem.setValue(savedStateFromList(list.data.rows, deps.now()));
  // Recompute needs the rows, so the stale-sheet check runs after `list`.
  await deps.afterConnect?.(ping.data.meta).catch(() => undefined);
  return { status, listed: list.data.rows.length };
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

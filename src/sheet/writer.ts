/**
 * The service worker's sheet writer (spec §8.5): sends saves, Notes and unsaves,
 * queues retryable failures in the outbox, drains the outbox after any successful
 * sheet call, and keeps the saved-state cache fresh. Every sheet call it makes runs
 * one at a time, so a `list` refresh never overwrites a newer `upsert` response.
 */
import type { CostSettings } from '@/src/cost/model';
import type { RowSummary, SheetMeta } from '@/src/shared/sheetSchema';
import type { ReadItem, StorageItem } from '@/src/shared/storageItem';
import { isRetryable, type SheetClient, type SheetConnection, type SheetError, type SheetResult } from './client';
import { coalesce, pendingEntries, type Outbox, type OutboxEntry, type WriteRequest } from './outbox';
import { savedStateFromList, type SavedState } from './savedState';
import { upsertRow } from './upsertRow';

/** What a card hears back for one write (spec §8.5). */
export type WriteOutcome =
  /** The sheet has it; `savedState` is already updated for the token. */
  | { status: 'synced' }
  /** A retryable failure: the write waits in the outbox. */
  | { status: 'queued' }
  /** No sheet connected: `اول شیت را وصل کنید`. Nothing is stored. */
  | { status: 'no-sheet' }
  /** A non-retryable failure: the card reverts and shows the error. */
  | { status: 'error'; error: SheetError };

/** How old `savedState` may get before a Divar tab refreshes it with `list` (spec §8.5). */
export const SAVED_STATE_MAX_AGE_MS = 5 * 60_000;

export interface WriterDeps {
  client: SheetClient;
  connectionItem: ReadItem<SheetConnection | null>;
  /** Cost settings, read when each write is sent. */
  settingsItem: ReadItem<CostSettings>;
  savedStateItem: StorageItem<SavedState>;
  outboxItem: StorageItem<Outbox>;
  now(): Date;
  newId?(): string;
  /**
   * Runs after every successful sheet call made through the writer or through a
   * client from `observe()`, e.g. to retry a failed `recomputeAll`.
   */
  onSuccess?(): void;
  /**
   * The stale-sheet check (spec §7.3) owed by a connect whose `list` failed; run
   * after the next `list` fills `savedState`. Its failure is ignored.
   */
  afterConnect?(meta: SheetMeta | null): Promise<void>;
}

export interface SheetWriter {
  write(req: WriteRequest): Promise<WriteOutcome>;
  /** Send every outbox entry, oldest first; stops at the first retryable failure. */
  drain(): Promise<void>;
  /** `list` into `savedState` when it is older than `maxAgeMs` (or never loaded). */
  refreshIfStale(maxAgeMs?: number): Promise<void>;
  /** Wrap a client so its successes also trigger a drain (e.g. `connectSheet`'s ping). */
  observe(client: SheetClient): SheetClient;
  /** Run `fn` as one step in line with the writer's own sheet calls (e.g. connecting a sheet). */
  exclusive<T>(fn: () => Promise<T>): Promise<T>;
}

let idCounter = 0;
const defaultId = () => `${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

export function createSheetWriter(deps: WriterDeps): SheetWriter {
  const newId = deps.newId ?? defaultId;
  let chain: Promise<unknown> = Promise.resolve();
  /** Run `fn` after every earlier sheet operation of this writer has settled. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => undefined);
    return run;
  };

  let drainQueued = false;
  /** Queue a drain behind the current operation; never awaited from inside `serial`. */
  const succeeded = async () => {
    deps.onSuccess?.();
    if (drainQueued) return;
    const outbox = await deps.outboxItem.getValue();
    if (Object.keys(outbox).length === 0) return;
    drainQueued = true;
    void drain();
  };

  async function send(connection: SheetConnection, entry: OutboxEntry): Promise<SheetResult<RowSummary | null>> {
    if (entry.type === 'unsave') {
      const res = await deps.client.call(connection, 'unsave', { token: entry.token });
      return res.ok ? { ok: true, data: res.data.row } : res;
    }
    const settings = await deps.settingsItem.getValue();
    const row = upsertRow(entry.token, entry.inputs, settings, entry.note);
    const res = await deps.client.call(connection, 'upsert', { row });
    return res.ok ? { ok: true, data: res.data.row } : res;
  }

  /** Put the sheet's answer for a token into the cache (spec §8.5: every response updates it). */
  async function applyRow(token: string, row: RowSummary | null): Promise<void> {
    const state = await deps.savedStateItem.getValue();
    const rows = { ...state.rows };
    if (row) rows[token] = row;
    else delete rows[token];
    await deps.savedStateItem.setValue({ ...state, rows });
  }

  /** Remove the token's entry, but only the version that was sent (or folded into what was sent). */
  async function settle(entry: OutboxEntry): Promise<void> {
    const outbox = await deps.outboxItem.getValue();
    if (outbox[entry.token]?.id !== entry.id) return;
    const next = { ...outbox };
    delete next[entry.token];
    await deps.outboxItem.setValue(next);
  }

  function write(req: WriteRequest): Promise<WriteOutcome> {
    return serial(async () => {
      const connection = await deps.connectionItem.getValue();
      if (!connection) return { status: 'no-sheet' } as const;
      const outbox = await deps.outboxItem.getValue();
      const entry = coalesce(outbox[req.token], req, { id: newId(), now: deps.now().toISOString() });
      const res = await send(connection, entry);
      if (res.ok) {
        await applyRow(req.token, res.data);
        // The pending entry was folded into what was sent: it is synced too.
        const folded = outbox[req.token];
        if (folded) await settle(folded);
        void succeeded();
        return { status: 'synced' } as const;
      }
      if (isRetryable(res.error)) {
        await deps.outboxItem.setValue({ ...(await deps.outboxItem.getValue()), [req.token]: entry });
        return { status: 'queued' } as const;
      }
      return { status: 'error', error: res.error } as const;
    });
  }

  function drain(): Promise<void> {
    return serial(async () => {
      drainQueued = false;
      const connection = await deps.connectionItem.getValue();
      if (!connection) return;
      let any = false;
      for (const entry of pendingEntries(await deps.outboxItem.getValue())) {
        const res = await send(connection, entry);
        if (res.ok) {
          any = true;
          await applyRow(entry.token, res.data);
          await settle(entry);
          continue;
        }
        // A bad request will never succeed: drop it rather than block the outbox.
        if (res.error.kind === 'bad_request') {
          await settle(entry);
          continue;
        }
        // Offline, or a sheet that needs the renter (secret, script version): keep
        // every entry (they never expire) and try again later.
        break;
      }
      if (any) deps.onSuccess?.();
    });
  }

  async function refreshIfStale(maxAgeMs = SAVED_STATE_MAX_AGE_MS): Promise<void> {
    const owed = await serial(async () => {
      const connection = await deps.connectionItem.getValue();
      if (!connection) return null;
      const { fetchedAt, staleCheck } = await deps.savedStateItem.getValue();
      const now = deps.now();
      if (fetchedAt && now.getTime() - Date.parse(fetchedAt) < maxAgeMs) return null;
      const res = await deps.client.call(connection, 'list', {});
      if (!res.ok) return null;
      await deps.savedStateItem.setValue(savedStateFromList(res.data.rows, now));
      void succeeded();
      return staleCheck ?? null;
    });
    // Outside the serial chain: recompute's own calls must not wait behind it.
    if (owed) await deps.afterConnect?.(owed.meta).catch(() => undefined);
  }

  function observe(client: SheetClient): SheetClient {
    return {
      async call(connection, action, args) {
        const res = await client.call(connection, action, args);
        if (res.ok) void succeeded();
        return res;
      },
    };
  }

  return { write, drain, refreshIfStale, observe, exclusive: serial };
}

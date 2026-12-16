/**
 * Recompute the Tracking sheet after a Cost settings change (spec §7.3, §7.5):
 * every row in `savedState`, Removed rows included, is recomputed from its
 * recorded price inputs and sent in one `recomputeAll`, which also writes `_meta`.
 * A failure is stored in `recomputeFailure` (settings banner, orange badge) and
 * retried once after the next successful sheet call. Runs in the service worker.
 */
import { storage } from 'wxt/utils/storage';
import type { CostSettings } from '@/src/cost/model';
import {
  RECOMPUTE_KEYS,
  metaSnapshot,
  sameCostSettings,
  type RecomputeAllArgs,
  type RecomputeFigures,
  type SheetMeta,
} from '@/src/shared/sheetSchema';
import type { SheetClient, SheetConnection } from './client';
import type { SavedState } from './savedState';
import { costFigures } from './upsertRow';

/** How long after a Cost settings save the recompute waits, so quick edits coalesce. */
export const RECOMPUTE_DELAY_MS = 3_000;

/** `recomputeFailure` (spec §6): set while the sheet's cost columns are behind the settings. */
export interface RecomputeFailure {
  failedAt: string;
  error: string;
}

export const recomputeFailureItem = storage.defineItem<RecomputeFailure | null>('local:recomputeFailure', {
  fallback: null,
});

/**
 * The `recomputeAll` args. `savedState` has no area, so per-m² is left to the
 * script, which reads the row's area cell.
 */
export function recomputeArgs(state: SavedState, settings: CostSettings): RecomputeAllArgs {
  const rows = Object.values(state.rows).map((row) => {
    const all = costFigures(row.price, null, settings);
    const figures = {} as RecomputeFigures;
    for (const k of RECOMPUTE_KEYS) figures[k] = all[k];
    return { token: row.token, figures };
  });
  return { costSettings: metaSnapshot(settings), rows };
}

export type RecomputeOutcome = 'synced' | 'no-sheet' | 'failed';

interface Item<T> {
  getValue(): Promise<T>;
  setValue(value: T): Promise<void>;
}

export interface RecomputeDeps {
  /** Pass the writer's `observe(client)` so a success also drains the outbox. */
  client: SheetClient;
  connectionItem: { getValue(): Promise<SheetConnection | null> };
  settingsItem: { getValue(): Promise<CostSettings> };
  savedStateItem: { getValue(): Promise<SavedState> };
  failureItem: Item<RecomputeFailure | null>;
  now(): Date;
  delayMs?: number;
}

export interface Recomputer {
  /** Recompute now. With no sheet it is skipped and any stored failure cleared. */
  run(): Promise<RecomputeOutcome>;
  /** Run after `RECOMPUTE_DELAY_MS`; a later call restarts the wait. */
  schedule(): void;
  /** After a successful sheet call: run once if a failure is stored. */
  retryIfFailed(): Promise<void>;
  /** On connect (spec §7.3): run when `_meta` is missing or differs from the settings. */
  recomputeIfStale(meta: SheetMeta | null): Promise<void>;
}

export function createRecomputer(deps: RecomputeDeps): Recomputer {
  const delayMs = deps.delayMs ?? RECOMPUTE_DELAY_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<RecomputeOutcome> | null = null;

  async function send(): Promise<RecomputeOutcome> {
    const connection = await deps.connectionItem.getValue();
    if (!connection) {
      await deps.failureItem.setValue(null);
      return 'no-sheet';
    }
    const args = recomputeArgs(await deps.savedStateItem.getValue(), await deps.settingsItem.getValue());
    const res = await deps.client.call(connection, 'recomputeAll', args);
    if (res.ok) {
      await deps.failureItem.setValue(null);
      return 'synced';
    }
    await deps.failureItem.setValue({ failedAt: deps.now().toISOString(), error: res.error.detail });
    return 'failed';
  }

  /** One run at a time; a call during a run waits for it and then runs again. */
  function run(): Promise<RecomputeOutcome> {
    const next = (running ?? Promise.resolve()).catch(() => undefined).then(send);
    const mine = next.finally(() => {
      if (running === mine) running = null;
    });
    running = mine;
    return mine;
  }

  function schedule(): void {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void run();
    }, delayMs);
  }

  async function retryIfFailed(): Promise<void> {
    // A run in flight (its own success lands here too) already covers it.
    if (running) return;
    if (!(await deps.failureItem.getValue())) return;
    if (running) return;
    await run();
  }

  async function recomputeIfStale(meta: SheetMeta | null): Promise<void> {
    const settings = await deps.settingsItem.getValue();
    if (meta && sameCostSettings(meta.costSettings, settings)) return;
    await run();
  }

  return { run, schedule, retryIfFailed, recomputeIfStale };
}

/** Schedule a recompute on every Cost settings change that touches a model input. */
export function watchCostSettings(
  item: { watch(cb: (next: CostSettings | null, prev: CostSettings | null) => void): () => void },
  schedule: () => void,
): () => void {
  return item.watch((next, prev) => {
    if (next && prev && sameCostSettings(next, prev)) return;
    schedule();
  });
}

/** Keep the orange badge input in step with `recomputeFailure`. Returns a stop function. */
export function watchRecomputeFailure(
  item: { getValue(): Promise<RecomputeFailure | null>; watch(cb: (v: RecomputeFailure | null) => void): () => void },
  setFailed: (on: boolean) => void,
): () => void {
  void item.getValue().then((v) => setFailed(v !== null));
  return item.watch((v) => setFailed(v !== null));
}

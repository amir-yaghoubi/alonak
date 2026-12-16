import { storage } from 'wxt/utils/storage';
import type { RowSummary, SheetMeta } from '@/src/shared/sheetSchema';

/**
 * The saved-state cache (spec §6 `savedState`, §8.5): the sheet's rows by Listing
 * token, Removed rows included, plus when `list` last filled it. The writer also
 * updates single tokens from `upsert` / `unsave` responses and refreshes it with
 * `list` when it is older than 5 minutes.
 */
export interface SavedState {
  /** ISO time of the last successful `list`; null = never loaded for this sheet. */
  fetchedAt: string | null;
  rows: Record<string, RowSummary>;
  /**
   * The stale-sheet check (spec §7.3) still owed by a connect whose `list` failed,
   * with that `ping`'s `_meta`. The next successful `list` runs it and drops this.
   */
  staleCheck?: { meta: SheetMeta | null };
}

export const EMPTY_SAVED_STATE: SavedState = { fetchedAt: null, rows: {} };

export const SAVED_STATE_VERSION = 1;
export const SAVED_STATE_MIGRATIONS: Record<number, (old: any) => SavedState> = {};

export const savedStateItem = storage.defineItem<SavedState>('local:savedState', {
  fallback: EMPTY_SAVED_STATE,
  version: SAVED_STATE_VERSION,
  migrations: SAVED_STATE_MIGRATIONS,
});

/** A fresh cache from a `list` response. */
export function savedStateFromList(rows: RowSummary[], now: Date): SavedState {
  return { fetchedAt: now.toISOString(), rows: Object.fromEntries(rows.map((r) => [r.token, r])) };
}

import { storage } from 'wxt/utils/storage';
import type { RowSummary } from '@/src/shared/sheetSchema';

/**
 * The saved-state cache (spec §6 `savedState`, §8.5): the sheet's rows by Listing
 * token, Removed rows included, plus when `list` last filled it. Slice 07 adds the
 * per-token update from `upsert` / `unsave` responses and the 5-minute refresh.
 */
export interface SavedState {
  /** ISO time of the last successful `list`; null = never loaded for this sheet. */
  fetchedAt: string | null;
  rows: Record<string, RowSummary>;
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

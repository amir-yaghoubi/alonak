/**
 * The outbox (spec §6 `outbox`, §8.5): the latest pending sheet write per Listing
 * token, persisted in storage.local until it is sent. Entries hold the parsed
 * Listing inputs, never figures: figures are computed when the entry is sent.
 * Entries never expire. Pure helpers plus the storage item; sending lives in
 * `writer.ts`.
 */
import { storage } from 'wxt/utils/storage';
import type { ParsedListing, PriceInputs } from '@/src/divar/types';
import type { SavedState } from './savedState';

/** A save, Note or unsave a card asks for (spec §8.5 "Writes"). */
export type WriteRequest =
  /** The bookmark: upsert every parsed key and the figures; the Note cell is left alone. */
  | { kind: 'save'; token: string; listing: ParsedListing }
  /** The Note editor's Save: also saves the Listing. An empty Note keeps it saved. */
  | { kind: 'note'; token: string; listing: ParsedListing; note: string }
  /** The bookmark on a saved Listing: mark the row Removed. */
  | { kind: 'unsave'; token: string };

interface OutboxEntryBase {
  /** Identifies this version of the entry, so a send removes only what it sent. */
  id: string;
  token: string;
  /**
   * An unsent Note, carried forward when a later write for the same token replaces
   * this entry, so "Note, then unsave, then save" while offline keeps the Note.
   * Sent with save/note entries; an unsave sends only the token.
   */
  note?: string;
  /** ISO time the entry was (re)queued. */
  queuedAt: string;
}

/** One pending write. Saves and Notes carry the parsed Listing (spec §8.5 "inputs"); an unsave has none. */
export type OutboxEntry =
  | (OutboxEntryBase & { type: 'save' | 'note'; inputs: ParsedListing })
  | (OutboxEntryBase & { type: 'unsave'; inputs: null });

/** Token → its latest pending write. */
export type Outbox = Record<string, OutboxEntry>;

export const OUTBOX_VERSION = 1;
export const OUTBOX_MIGRATIONS: Record<number, (old: any) => Outbox> = {};

export const outboxItem = storage.defineItem<Outbox>('local:outbox', {
  fallback: {},
  version: OUTBOX_VERSION,
  migrations: OUTBOX_MIGRATIONS,
});

/** The entry for a request, replacing `prev` (latest wins) but keeping its unsent Note. */
export function coalesce(prev: OutboxEntry | undefined, req: WriteRequest, at: { id: string; now: string }): OutboxEntry {
  const base = { id: at.id, token: req.token, queuedAt: at.now };
  const entry: OutboxEntry =
    req.kind === 'unsave' ? { ...base, type: 'unsave', inputs: null } : { ...base, type: req.kind, inputs: req.listing };
  const note = req.kind === 'note' ? req.note : prev?.note;
  if (note !== undefined) entry.note = note;
  return entry;
}

/** Entries oldest first: the order a drain sends them in. */
export function pendingEntries(outbox: Outbox): OutboxEntry[] {
  return Object.values(outbox).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

export interface SavedView {
  /** The bookmark is filled. Removed listings are not saved. */
  saved: boolean;
  /** The Note to preview; '' when none or when not saved. */
  note: string;
  /** A write for this token waits in the outbox: `در انتظار همگام‌سازی`. */
  pending: boolean;
}

/**
 * What a card shows for a token (spec §5.5, §8.5): a pending outbox entry wins over
 * the saved-state cache. A save without a Note restores the cached Note, as the
 * sheet will once it is sent.
 */
export function savedView(token: string, state: SavedState, outbox: Outbox): SavedView {
  const row = state.rows[token];
  const entry = outbox[token];
  if (entry) {
    if (entry.type === 'unsave') return { saved: false, note: '', pending: true };
    return { saved: true, note: entry.note ?? row?.note ?? '', pending: true };
  }
  if (!row || row.removedAt) return { saved: false, note: '', pending: false };
  return { saved: true, note: row.note, pending: false };
}

/**
 * The Price change baseline (spec §8.6): the pending entry's inputs, else
 * the cached row's recorded price. null when neither has one (e.g. a pending unsave
 * with no row).
 */
export function baselinePrice(token: string, state: SavedState, outbox: Outbox): PriceInputs | null {
  const entry = outbox[token];
  if (entry && entry.type !== 'unsave') return entry.inputs.price;
  return state.rows[token]?.price ?? null;
}

import { storage } from 'wxt/utils/storage';
import type { ParsedListing } from './types';

/** How long a cached Listing serves List pages (spec §4.4). */
export const CACHE_LIFETIME_MS = 30 * 60_000;

export interface DetailCacheEntry {
  listing: ParsedListing;
  /** Epoch ms of the fetch. */
  fetchedAt: number;
}

/** `detailCache` in storage.local: per token, the parsed Listing and when it was fetched (spec §6). */
export const detailCacheItem = storage.defineItem<Record<string, DetailCacheEntry>>('local:detailCache', {
  fallback: {},
});

export interface DetailCache {
  /** The Listing fetched less than 30 minutes ago, or null. */
  get(token: string): Promise<ParsedListing | null>;
  /** Store a cleanly parsed Listing. Callers never store broken or failed results. */
  set(token: string, listing: ParsedListing): Promise<void>;
}

const fresh = (e: DetailCacheEntry | undefined, now: number): e is DetailCacheEntry =>
  !!e && now - e.fetchedAt < CACHE_LIFETIME_MS;

/**
 * The detail cache over `detailCacheItem`. Writes are serialised (the queue runs
 * three fetches at once) and prune expired entries, so the item stays small.
 */
export function createDetailCache(item = detailCacheItem): DetailCache {
  let writes: Promise<void> = Promise.resolve();
  return {
    async get(token) {
      const entry = (await item.getValue())[token];
      return fresh(entry, Date.now()) ? entry.listing : null;
    },
    set(token, listing) {
      const write = writes.then(async () => {
        const now = Date.now();
        const kept = Object.entries(await item.getValue()).filter(([, e]) => fresh(e, now));
        await item.setValue({ ...Object.fromEntries(kept), [token]: { listing, fetchedAt: now } });
      });
      writes = write.catch(() => {}); // one failed write must not block the next
      return write;
    },
  };
}

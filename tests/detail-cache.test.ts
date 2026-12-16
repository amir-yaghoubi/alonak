import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { CACHE_LIFETIME_MS, createDetailCache, detailCacheItem } from '@/src/divar/detailCache';
import { createDetailFetcher } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { loadJson } from './fixtures';

const listing = (): ParsedListing => {
  const r = parseListing(loadJson('fixed-split'));
  if (r.status !== 'listing') throw new Error('fixture');
  return r.listing;
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

describe('detailCache (spec §4.4, §6)', () => {
  it('returns a stored Listing within 30 minutes', async () => {
    const c = createDetailCache();
    await c.set('t', listing());
    await vi.advanceTimersByTimeAsync(CACHE_LIFETIME_MS - 1);
    expect(await c.get('t')).toEqual(listing());
  });

  it('expires after 30 minutes', async () => {
    const c = createDetailCache();
    await c.set('t', listing());
    await vi.advanceTimersByTimeAsync(CACHE_LIFETIME_MS);
    expect(await c.get('t')).toBeNull();
    expect(CACHE_LIFETIME_MS).toBe(30 * 60_000);
  });

  it('lives in storage.local as token → {listing, fetchedAt}', async () => {
    const c = createDetailCache();
    await c.set('t', listing());
    const stored = (await fakeBrowser.storage.local.get('detailCache')).detailCache as Record<string, unknown>;
    expect(stored).toEqual({ t: { listing: listing(), fetchedAt: Date.now() } });
    expect(await detailCacheItem.getValue()).toEqual(stored);
  });

  it('prunes expired entries on write', async () => {
    const c = createDetailCache();
    await c.set('old', listing());
    await vi.advanceTimersByTimeAsync(CACHE_LIFETIME_MS);
    await c.set('new', listing());
    expect(Object.keys(await detailCacheItem.getValue())).toEqual(['new']);
  });

  it('serialises concurrent writes', async () => {
    const c = createDetailCache();
    await Promise.all(['a', 'b', 'c'].map((t) => c.set(t, listing())));
    expect(Object.keys(await detailCacheItem.getValue()).sort()).toEqual(['a', 'b', 'c']);
  });
});

describe('fetcher with the cache (List pages only)', () => {
  it('serves a cached Listing without fetching when asked to use the cache', async () => {
    const fetchFn = vi.fn(async () => json(loadJson('fixed-split')));
    const q = createDetailFetcher({ fetch: fetchFn, cache: createDetailCache() });
    await q.fetchListing('t', { useCache: true });
    await q.fetchListing('t', { useCache: true });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('refetches after the 30-minute lifetime', async () => {
    const fetchFn = vi.fn(async () => json(loadJson('fixed-split')));
    const q = createDetailFetcher({ fetch: fetchFn, cache: createDetailCache() });
    await q.fetchListing('t', { useCache: true });
    await vi.advanceTimersByTimeAsync(CACHE_LIFETIME_MS);
    await q.fetchListing('t', { useCache: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('Detail pages always refetch, but refresh the cache', async () => {
    const fetchFn = vi.fn(async () => json(loadJson('fixed-split')));
    const q = createDetailFetcher({ fetch: fetchFn, cache: createDetailCache() });
    await q.fetchListing('t');
    await q.fetchListing('t');
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await q.fetchListing('t', { useCache: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['broken', () => json(loadJson('broken-edited'))],
    ['failed (5xx)', () => new Response('x', { status: 503 })],
    ['failed (network)', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['broken (other 4xx)', () => new Response('{}', { status: 400 })],
    ['gone', () => new Response('{}', { status: 404 })],
  ])('never caches a %s result', async (_name, answer) => {
    const fetchFn = vi.fn(async () => answer());
    const q = createDetailFetcher({ fetch: fetchFn as unknown as typeof fetch, cache: createDetailCache() });
    await q.fetchListing('t', { useCache: true });
    await q.fetchListing('t', { useCache: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(await detailCacheItem.getValue()).toEqual({});
  });

  it('never caches a 429 (it is retried, then cached once it succeeds)', async () => {
    const answers = [() => new Response('{}', { status: 429 }), () => json(loadJson('fixed-split'))];
    const fetchFn = vi.fn(async () => answers.shift()!());
    const q = createDetailFetcher({ fetch: fetchFn, cache: createDetailCache() });
    const r = q.fetchListing('t', { useCache: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(await detailCacheItem.getValue()).toEqual({});
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await r).status).toBe('ok');
    expect(Object.keys(await detailCacheItem.getValue())).toEqual(['t']);
  });
});

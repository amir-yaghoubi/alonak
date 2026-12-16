import type { DetailCache } from './detailCache';
import { parseListing } from './parseListing';
import type { ListingFields, ParsedListing } from './types';

export const DETAIL_API = 'https://api.divar.ir/v8/posts-v2/web/';

/** First pause after a 429; each consecutive 429 doubles it (spec §4.4). */
export const BACKOFF_START_MS = 30_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/** What a card learns from one detail fetch (spec §4.4, §5.4). */
export type DetailFetchResult =
  | { status: 'ok'; listing: ParsedListing }
  | { status: 'not-rental'; category: string }
  /** 404 / 410: the Listing is no longer on Divar. */
  | { status: 'gone' }
  /** Network error or 5xx: retryable. (A 429 never reaches a card: the queue pauses and retries.) */
  | { status: 'failed'; reason: string }
  /**
   * Other 4xx (with its `httpStatus`), non-JSON, or an unexpected shape; `fields`
   * when the Divar fields still parsed (spec §5.4).
   */
  | { status: 'broken'; reason: string; httpStatus?: number; fields?: ListingFields };

/** The raw response behind a result, for the broken state's diagnostic sample. */
export interface RawResponse {
  /** The response body text; absent on a network error. */
  sample?: string;
}

export interface DetailFetcherOptions {
  fetch?: typeof fetch;
  /** Requests in flight at once, across all tabs. */
  concurrency?: number;
  /** The List page cache. Without it nothing is cached. */
  cache?: DetailCache;
  /** Called with the epoch ms the queue resumes at when a 429 pauses it, and with null on resume. */
  onPauseChange?: (until: number | null) => void;
  /** Every result fetched from Divar (not cache hits), e.g. for the broken-state counters. */
  onResult?: (token: string, result: DetailFetchResult, raw?: RawResponse) => void;
}

export interface FetchListingOptions {
  /** List pages: serve a Listing fetched less than 30 minutes ago. Detail pages always refetch. */
  useCache?: boolean;
}

export interface DetailFetcher {
  fetchListing(token: string, options?: FetchListingOptions): Promise<DetailFetchResult>;
  /** Epoch ms the 429 pause ends at, or null when the queue runs. */
  pausedUntil(): number | null;
}

type Attempt =
  | { result: DetailFetchResult; raw?: RawResponse }
  | { status: 'rate-limited'; retryAfterMs: number | null };

interface Job {
  token: string;
  resolve: (r: DetailFetchResult) => void;
}

/**
 * One queue for all tabs (spec §4.4): concurrency-limited, de-duplicated per token,
 * paused as a whole by a 429 with exponential backoff that honours `Retry-After`.
 * Cleanly parsed Listings go to the cache; broken and failed results never do.
 */
export function createDetailFetcher(options: DetailFetcherOptions = {}): DetailFetcher {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const concurrency = options.concurrency ?? 3;
  const { cache, onPauseChange, onResult } = options;
  const inFlight = new Map<string, Promise<DetailFetchResult>>();
  const queue: Job[] = [];
  let active = 0;
  let pausedUntil: number | null = null;
  /** Consecutive pauses without a success in between. */
  let strikes = 0;

  function pump(): void {
    while (pausedUntil === null && active < concurrency && queue.length) {
      const job = queue.shift()!;
      active++;
      void attempt(fetchFn, job.token).then((r) => settle(job, r));
    }
  }

  function settle(job: Job, r: Attempt): void {
    active--;
    if ('status' in r) {
      queue.unshift(job); // retried first once the queue resumes
      pause(r.retryAfterMs);
    } else {
      strikes = 0;
      const { result } = r;
      onResult?.(job.token, result, r.raw);
      // Resolve once the Listing is cached, so a card mounted next reads it from there.
      const stored = result.status === 'ok' && cache ? cache.set(job.token, result.listing).catch(() => {}) : null;
      if (stored) void stored.then(() => job.resolve(result));
      else job.resolve(result);
    }
    pump();
  }

  function pause(retryAfterMs: number | null): void {
    // 429s from requests that were already in flight belong to the same pause.
    if (pausedUntil !== null) return;
    const backoff = Math.min(BACKOFF_START_MS * 2 ** strikes, BACKOFF_MAX_MS);
    strikes++;
    const ms = Math.max(backoff, retryAfterMs ?? 0);
    pausedUntil = Date.now() + ms;
    onPauseChange?.(pausedUntil);
    setTimeout(() => {
      pausedUntil = null;
      onPauseChange?.(null);
      pump();
    }, ms);
  }

  async function load(token: string, useCache: boolean): Promise<DetailFetchResult> {
    if (useCache && cache) {
      const listing = await cache.get(token).catch(() => null);
      if (listing) return { status: 'ok', listing };
    }
    return new Promise((resolve) => {
      queue.push({ token, resolve });
      pump();
    });
  }

  return {
    fetchListing(token, { useCache = false } = {}) {
      const existing = inFlight.get(token);
      if (existing) return existing;
      const p = load(token, useCache).finally(() => inFlight.delete(token));
      inFlight.set(token, p);
      return p;
    },
    pausedUntil: () => pausedUntil,
  };
}

/** `Retry-After` as delta-seconds or an HTTP date, in ms from now; null when absent or invalid. */
export function parseRetryAfter(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const v = value.trim();
  if (/^\d+$/.test(v)) return Number(v) * 1000;
  const at = Date.parse(v);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

async function attempt(fetchFn: typeof fetch, token: string): Promise<Attempt> {
  let res: Response;
  try {
    res = await fetchFn(DETAIL_API + encodeURIComponent(token), {
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
  } catch (err) {
    return { result: { status: 'failed', reason: `network: ${String(err)}` } };
  }
  if (res.status === 429) return { status: 'rate-limited', retryAfterMs: parseRetryAfter(res.headers.get('retry-after')) };
  if (res.status === 404 || res.status === 410) return { result: { status: 'gone' } };
  if (res.status >= 500) return { result: { status: 'failed', reason: `HTTP ${res.status}` } };

  let text: string;
  try {
    text = await res.text();
  } catch (err) {
    return { result: { status: 'failed', reason: `network: ${String(err)}` } };
  }
  const raw = { sample: text };
  if (!res.ok) return { result: { status: 'broken', reason: `HTTP ${res.status}`, httpStatus: res.status }, raw };

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { result: { status: 'broken', reason: 'non-JSON response' }, raw };
  }
  const parsed = parseListing(body);
  if (parsed.status === 'listing') return { result: { status: 'ok', listing: parsed.listing }, raw };
  return { result: parsed, raw };
}

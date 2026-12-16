import { parseListing } from './parseListing';
import type { ParsedListing } from './types';

export const DETAIL_API = 'https://api.divar.ir/v8/posts-v2/web/';

/** What a card learns from one detail fetch (spec §4.4, §5.4). */
export type DetailFetchResult =
  | { status: 'ok'; listing: ParsedListing }
  | { status: 'not-rental'; category: string }
  /** 404 / 410: the Listing is no longer on Divar. */
  | { status: 'gone' }
  /** Network error, 5xx (and, until the 429 backoff lands, 429): retryable. */
  | { status: 'failed'; reason: string }
  /** Other 4xx, non-JSON, or an unexpected shape. */
  | { status: 'broken'; reason: string };

export interface DetailFetcherOptions {
  fetch?: typeof fetch;
  /** Requests in flight at once, across all tabs. */
  concurrency?: number;
}

export interface DetailFetcher {
  fetchListing(token: string): Promise<DetailFetchResult>;
}

/**
 * One queue for all tabs: concurrency-limited and de-duplicated per token while
 * a request is in flight. No cache: Detail pages always refetch (spec §4.4).
 * The List page cache, 429 backoff and broken-state counters come in later slices.
 */
export function createDetailFetcher(options: DetailFetcherOptions = {}): DetailFetcher {
  const fetchFn = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const concurrency = options.concurrency ?? 3;
  const inFlight = new Map<string, Promise<DetailFetchResult>>();
  const waiting: (() => void)[] = [];
  let active = 0;

  async function slot(): Promise<void> {
    if (active < concurrency) {
      active++;
      return;
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  }

  function release(): void {
    const next = waiting.shift();
    if (next) next();
    else active--;
  }

  async function run(token: string): Promise<DetailFetchResult> {
    await slot();
    try {
      return await fetchOnce(fetchFn, token);
    } finally {
      release();
    }
  }

  return {
    fetchListing(token) {
      const existing = inFlight.get(token);
      if (existing) return existing;
      const p = run(token).finally(() => inFlight.delete(token));
      inFlight.set(token, p);
      return p;
    },
  };
}

async function fetchOnce(fetchFn: typeof fetch, token: string): Promise<DetailFetchResult> {
  let res: Response;
  try {
    res = await fetchFn(DETAIL_API + encodeURIComponent(token), {
      credentials: 'omit',
      headers: { accept: 'application/json' },
    });
  } catch (err) {
    return { status: 'failed', reason: `network: ${String(err)}` };
  }
  if (res.status === 404 || res.status === 410) return { status: 'gone' };
  if (res.status === 429 || res.status >= 500) return { status: 'failed', reason: `HTTP ${res.status}` };
  if (!res.ok) return { status: 'broken', reason: `HTTP ${res.status}` };

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { status: 'broken', reason: 'non-JSON response' };
  }
  const parsed = parseListing(body);
  if (parsed.status === 'listing') return { status: 'ok', listing: parsed.listing };
  return parsed;
}

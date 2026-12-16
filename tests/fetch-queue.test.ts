import { describe, expect, it, vi } from 'vitest';
import { createDetailFetcher, DETAIL_API } from '@/src/divar/fetchQueue';
import { loadJson } from './fixtures';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('detail fetcher classification (spec §4.4)', () => {
  it('parses a 200 into a Listing', async () => {
    const fetchFn = vi.fn(async () => json(loadJson('fixed-split')));
    const f = createDetailFetcher({ fetch: fetchFn });
    const r = await f.fetchListing('waicLsMj');
    expect(r.status).toBe('ok');
    expect(fetchFn).toHaveBeenCalledWith(`${DETAIL_API}waicLsMj`, expect.anything());
  });

  it('reports a non-rental category', async () => {
    const f = createDetailFetcher({ fetch: async () => json(loadJson('not-rental')) });
    expect(await f.fetchListing('x')).toEqual({ status: 'not-rental', category: 'apartment-sell' });
  });

  it.each([404, 410])('%d is Gone', async (status) => {
    const stub = loadJson('gone-404') as { body: unknown };
    const f = createDetailFetcher({ fetch: async () => json(stub.body, status) });
    expect(await f.fetchListing('AAAAAAAA')).toEqual({ status: 'gone' });
  });

  it.each([500, 502, 503])('%d is Fetch failed', async (status) => {
    const f = createDetailFetcher({ fetch: async () => new Response('x', { status }) });
    expect((await f.fetchListing('t')).status).toBe('failed');
  });

  it('a network error is Fetch failed', async () => {
    const f = createDetailFetcher({
      fetch: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    expect((await f.fetchListing('t')).status).toBe('failed');
  });

  it('other 4xx counts as broken', async () => {
    const f = createDetailFetcher({ fetch: async () => new Response('{}', { status: 400 }) });
    expect((await f.fetchListing('t')).status).toBe('broken');
  });

  it('a non-JSON 200 is broken', async () => {
    const f = createDetailFetcher({ fetch: async () => new Response('<html>', { status: 200 }) });
    expect((await f.fetchListing('t')).status).toBe('broken');
  });
});

describe('detail fetcher queue', () => {
  it('runs at most 3 requests at once', async () => {
    const pending: ReturnType<typeof deferred<Response>>[] = [];
    let active = 0;
    let maxActive = 0;
    const fetchFn = vi.fn(() => {
      const d = deferred<Response>();
      pending.push(d);
      active++;
      maxActive = Math.max(maxActive, active);
      return d.promise.finally(() => active--);
    });
    const f = createDetailFetcher({ fetch: fetchFn });
    const all = ['a', 'b', 'c', 'd', 'e'].map((t) => f.fetchListing(t));
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(3);
    pending[0]!.resolve(json(loadJson('fixed-split')));
    await flush();
    expect(fetchFn).toHaveBeenCalledTimes(4);
    for (let i = 1; i < 5; i++) {
      await flush();
      pending[i]?.resolve(json(loadJson('fixed-split')));
    }
    const results = await Promise.all(all);
    expect(results.every((r) => r.status === 'ok')).toBe(true);
    expect(maxActive).toBe(3);
  });

  it('de-duplicates in-flight requests per token', async () => {
    const d = deferred<Response>();
    const fetchFn = vi.fn(() => d.promise);
    const f = createDetailFetcher({ fetch: fetchFn });
    const a = f.fetchListing('same');
    const b = f.fetchListing('same');
    await flush();
    d.resolve(json(loadJson('fixed-split')));
    expect(await a).toBe(await b);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('refetches a token once its request settled (no cache for Detail pages)', async () => {
    const fetchFn = vi.fn(async () => json(loadJson('fixed-split')));
    const f = createDetailFetcher({ fetch: fetchFn });
    await f.fetchListing('t');
    await f.fetchListing('t');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

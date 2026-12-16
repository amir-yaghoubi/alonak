import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  BROKEN_WINDOW_MS,
  createBrokenState,
  divarBrokenItem,
  readReleaseVersion,
  trimSample,
  type DivarBroken,
} from '@/src/divar/brokenState';
import { createDetailFetcher, type DetailFetchResult } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import { loadJson } from './fixtures';

const ok = (): DetailFetchResult => {
  const r = parseListing(loadJson('fixed-split'));
  if (r.status !== 'listing') throw new Error('fixture');
  return { status: 'ok', listing: r.listing };
};
const brokenParse: DetailFetchResult = { status: 'broken', reason: 'no price rows' };
const broken4xx = (status = 403): DetailFetchResult => ({ status: 'broken', reason: `HTTP ${status}`, httpStatus: status });

const read = () => divarBrokenItem.getValue();

beforeEach(() => {
  fakeBrowser.reset();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-16T10:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('Divar broken state counters (spec §4.5)', () => {
  it('raises on 3 distinct Broken tokens within 10 minutes', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.recordDetail('a', brokenParse, '{"a":1}');
    await s.recordDetail('b', brokenParse);
    expect(await read()).toBeNull();
    await s.recordDetail('c', brokenParse, '{"c":1}');
    expect(await read()).toEqual<DivarBroken>({
      dependency: 'detail API',
      firstSeenAt: '2026-12-16T10:00:00.000Z',
      sampleToken: 'c',
      sample: '{"c":1}',
    });
  });

  it('does not count the same token twice', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    for (let i = 0; i < 5; i++) await s.recordDetail('a', brokenParse);
    await s.recordDetail('b', brokenParse);
    expect(await read()).toBeNull();
  });

  it('forgets Broken tokens older than 10 minutes', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.recordDetail('a', brokenParse);
    vi.advanceTimersByTime(BROKEN_WINDOW_MS / 2);
    await s.recordDetail('b', brokenParse);
    vi.advanceTimersByTime(BROKEN_WINDOW_MS / 2 + 1);
    await s.recordDetail('c', brokenParse);
    expect(await read()).toBeNull();
    await s.recordDetail('d', brokenParse);
    expect((await read())?.sampleToken).toBe('d');
  });

  it('raises on 3 other-4xx responses, even for one token', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.recordDetail('a', broken4xx(403));
    await s.recordDetail('a', broken4xx(400));
    expect(await read()).toBeNull();
    await s.recordDetail('a', broken4xx(403), 'forbidden');
    expect(await read()).toMatchObject({ dependency: 'detail API', sampleToken: 'a', sample: 'forbidden' });
  });

  it('clears after 5 clean parses', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    for (const t of ['a', 'b', 'c']) await s.recordDetail(t, brokenParse);
    expect(await read()).not.toBeNull();
    for (let i = 0; i < 4; i++) await s.recordDetail(`ok${i}`, ok());
    expect(await read()).not.toBeNull();
    await s.recordDetail('ok4', ok());
    expect(await read()).toBeNull();
  });

  it('ignores Gone, Fetch failed and non-rental results', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.raise('List page');
    for (let i = 0; i < 6; i++) {
      await s.recordDetail('g', { status: 'gone' });
      await s.recordDetail('f', { status: 'failed', reason: 'HTTP 502' });
      await s.recordDetail('n', { status: 'not-rental', category: 'apartment-sell' });
    }
    expect(await read()).toMatchObject({ dependency: 'List page' });
  });

  it('new Broken evidence restarts the clean count', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.raise('Detail page', { sampleToken: 'x' });
    for (let i = 0; i < 4; i++) await s.recordDetail(`ok${i}`, ok());
    await s.raise('Detail page', { sampleToken: 'y' });
    for (let i = 0; i < 4; i++) await s.recordDetail(`ok${i}`, ok());
    expect(await read()).not.toBeNull();
    await s.recordDetail('ok9', ok());
    expect(await read()).toBeNull();
  });

  it('keeps the first dependency and time while raised', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.raise('Detail page', { sampleToken: 'x' });
    vi.advanceTimersByTime(60_000);
    await s.raise('List page');
    expect(await read()).toEqual<DivarBroken>({
      dependency: 'Detail page',
      firstSeenAt: '2026-12-16T10:00:00.000Z',
      sampleToken: 'x',
      sample: null,
    });
  });

  it('a clean parse resets the other-4xx count', async () => {
    const s = createBrokenState({ store: divarBrokenItem });
    await s.recordDetail('a', broken4xx());
    await s.recordDetail('b', broken4xx());
    await s.recordDetail('ok', ok());
    await s.recordDetail('c', broken4xx());
    expect(await read()).toBeNull();
  });
});

describe('broken state fed by the detail fetcher', () => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('3 broken fixtures raise the state, 5 clean parses clear it', async () => {
    vi.useRealTimers();
    const state = createBrokenState({ store: divarBrokenItem });
    const pending: Promise<void>[] = [];
    let body: unknown = loadJson('broken-edited');
    const fetcher = createDetailFetcher({
      fetch: async () => json(body),
      onResult: (token, r, raw) => void pending.push(state.recordDetail(token, r, raw?.sample)),
    });
    for (const t of ['b1', 'b2', 'b3']) expect((await fetcher.fetchListing(t)).status).toBe('broken');
    await Promise.all(pending);
    const raised = await read();
    expect(raised).toMatchObject({ dependency: 'detail API', sampleToken: 'b3' });
    expect(raised?.sample).toContain('LIST_DATA');

    body = loadJson('fixed-split');
    for (const t of ['c1', 'c2', 'c3', 'c4', 'c5']) expect((await fetcher.fetchListing(t)).status).toBe('ok');
    await Promise.all(pending);
    expect(await read()).toBeNull();
  });

  it('reports other 4xx with their status', async () => {
    vi.useRealTimers();
    const seen: DetailFetchResult[] = [];
    const fetcher = createDetailFetcher({
      fetch: async () => new Response('nope', { status: 403 }),
      onResult: (_t, r, raw) => {
        seen.push(r);
        expect(raw?.sample).toBe('nope');
      },
    });
    await fetcher.fetchListing('a');
    expect(seen).toEqual([{ status: 'broken', reason: 'HTTP 403', httpStatus: 403 }]);
  });
});

describe('trimSample', () => {
  it('caps the length and redacts phone numbers', () => {
    const s = trimSample(`{"phone":"09121234567","x":"${'a'.repeat(10_000)}"}`);
    expect(s.length).toBeLessThanOrEqual(4_001);
    expect(s).not.toContain('09121234567');
  });
});

describe('readReleaseVersion', () => {
  it("reads RELEASE_VERSION from the page's inline window.env script", () => {
    const scripts = ['var a=1', 'window.env = {"SERVING_MODE":"desktop","RELEASE_VERSION":"the-wall-v16-34-6","X":1}'];
    expect(readReleaseVersion(scripts)).toBe('the-wall-v16-34-6');
  });
  it('is null when absent', () => expect(readReleaseVersion(['window.env = {}'])).toBeNull());
});

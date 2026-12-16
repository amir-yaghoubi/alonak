import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BACKOFF_MAX_MS, BACKOFF_START_MS, createDetailFetcher } from '@/src/divar/fetchQueue';
import { loadJson } from './fixtures';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const ok = () => json(loadJson('fixed-split'));
const tooMany = (retryAfter?: string) =>
  new Response('{}', { status: 429, headers: retryAfter ? { 'retry-after': retryAfter } : {} });

/** A fetch whose answers are scripted per call, in order. */
function scripted(...answers: (() => Response)[]) {
  const calls: string[] = [];
  const fn = vi.fn(async (url: string | URL | Request) => {
    calls.push(String(url).split('/').pop()!);
    const next = answers.shift() ?? ok;
    return next();
  });
  return { fn: fn as unknown as typeof fetch, calls, mock: fn };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('429 backoff (spec §4.4)', () => {
  it('pauses the whole queue for 30 s and then retries the throttled token', async () => {
    const f = scripted(() => tooMany());
    const pauses: (number | null)[] = [];
    const q = createDetailFetcher({ fetch: f.fn, concurrency: 1, onPauseChange: (u) => pauses.push(u) });
    const a = q.fetchListing('a');
    const b = q.fetchListing('b');
    await vi.advanceTimersByTimeAsync(0);
    expect(f.calls).toEqual(['a']);
    expect(pauses).toEqual([Date.now() + BACKOFF_START_MS]);

    await vi.advanceTimersByTimeAsync(BACKOFF_START_MS - 1);
    expect(f.calls).toEqual(['a']);

    await vi.advanceTimersByTimeAsync(1);
    expect((await a).status).toBe('ok');
    expect((await b).status).toBe('ok');
    expect(f.calls).toEqual(['a', 'a', 'b']);
    expect(pauses.at(-1)).toBeNull();
  });

  it('does not start queued tokens while paused, even with free slots', async () => {
    const f = scripted(() => tooMany());
    const q = createDetailFetcher({ fetch: f.fn, concurrency: 3 });
    void q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(0);
    void q.fetchListing('b');
    void q.fetchListing('c');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f.calls).toEqual(['a']);
  });

  it('doubles the pause on consecutive 429s up to 5 minutes', async () => {
    const f = scripted(...Array.from({ length: 7 }, () => () => tooMany()));
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      concurrency: 1,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    const a = q.fetchListing('a');
    for (let i = 0; i < 8; i++) await vi.advanceTimersByTimeAsync(BACKOFF_MAX_MS);
    expect((await a).status).toBe('ok');
    expect(pauses).toEqual([30_000, 60_000, 120_000, 240_000, 300_000, 300_000, 300_000]);
    expect(BACKOFF_MAX_MS).toBe(300_000);
  });

  it('resets the backoff after a success', async () => {
    const f = scripted(() => tooMany(), ok, () => tooMany());
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      concurrency: 1,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    const a = q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(BACKOFF_START_MS);
    await a;
    const b = q.fetchListing('b');
    await vi.advanceTimersByTimeAsync(BACKOFF_START_MS);
    await b;
    expect(pauses).toEqual([30_000, 30_000]);
  });

  it('honours a longer Retry-After in seconds', async () => {
    const f = scripted(() => tooMany('90'));
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      concurrency: 1,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    const a = q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(pauses).toEqual([90_000]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(f.calls).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(30_000);
    expect((await a).status).toBe('ok');
  });

  it('honours Retry-After as an HTTP date', async () => {
    const at = new Date(Date.now() + 120_000).toUTCString();
    const f = scripted(() => tooMany(at));
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      concurrency: 1,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    void q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(0);
    // HTTP dates have whole-second precision.
    expect(pauses[0]).toBeGreaterThan(119_000);
    expect(pauses[0]).toBeLessThanOrEqual(120_000);
  });

  it('a shorter Retry-After does not cut the backoff', async () => {
    const f = scripted(() => tooMany('5'));
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    void q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(pauses).toEqual([30_000]);
  });

  it('several 429s from requests already in flight count as one step', async () => {
    const f = scripted(() => tooMany(), () => tooMany(), () => tooMany());
    const pauses: number[] = [];
    const q = createDetailFetcher({
      fetch: f.fn,
      concurrency: 3,
      onPauseChange: (u) => {
        if (u !== null) pauses.push(u - Date.now());
      },
    });
    const all = ['a', 'b', 'c'].map((t) => q.fetchListing(t));
    await vi.advanceTimersByTimeAsync(0);
    expect(pauses).toEqual([30_000]);
    await vi.advanceTimersByTimeAsync(BACKOFF_START_MS);
    expect((await Promise.all(all)).map((r) => r.status)).toEqual(['ok', 'ok', 'ok']);
  });

  it('reports the pause through isPaused for late subscribers', async () => {
    const f = scripted(() => tooMany());
    const q = createDetailFetcher({ fetch: f.fn });
    void q.fetchListing('a');
    await vi.advanceTimersByTimeAsync(0);
    expect(q.pausedUntil()).toBe(Date.now() + BACKOFF_START_MS);
    await vi.advanceTimersByTimeAsync(BACKOFF_START_MS);
    expect(q.pausedUntil()).toBeNull();
  });
});

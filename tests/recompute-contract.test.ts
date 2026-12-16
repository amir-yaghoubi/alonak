/**
 * Extension ↔ script contract for recompute after a Cost settings change
 * (spec §7.3, §7.5, §11): the real recomputer, writer and sheet client, through
 * the harness transport, into the real script core, with fake timers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { readMeta } from '@/apps-script/core';
import { BADGE_ORANGE, createBadge } from '@/src/badge';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { connectSheet } from '@/src/sheet/connection';
import { outboxItem } from '@/src/sheet/outbox';
import {
  createRecomputer,
  RECOMPUTE_DELAY_MS,
  recomputeFailureItem,
  watchCostSettings,
  watchRecomputeFailure,
  type Recomputer,
} from '@/src/sheet/recompute';
import { savedStateItem } from '@/src/sheet/savedState';
import { costFigures } from '@/src/sheet/upsertRow';
import { createSheetWriter, type SheetWriter } from '@/src/sheet/writer';
import { COST_SETTINGS_FALLBACK, costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
import { HEADERS, metaSnapshot, type ColumnKey } from '@/src/shared/sheetSchema';
import { loadJson } from './fixtures';
import { createSheetHarness, type SheetHarness } from './support/sheetHarness';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const L = listing('fixed-split');
const START = new Date('2026-12-20T10:00:00.000Z');
const R12 = { ...COST_SETTINGS_FALLBACK, dollarRate12m: 900_000 };

let h: SheetHarness;
let writer: SheetWriter;
let recompute: Recomputer;
let stops: (() => void)[] = [];
/** When set, recomputeAll fails like an offline fetch without reaching the sheet. */
let breakRecompute = false;
let brokenAttempts = 0;

function setup() {
  writer = createSheetWriter({
    client: h.client,
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    outboxItem,
    now: () => new Date(),
    onSuccess: () => void recompute.retryIfFailed(),
    afterConnect: (meta) => recompute.recomputeIfStale(meta),
  });
  recompute = createRecomputer({
    client: writer.observe({
      call: (conn, action, args) => {
        if (action === 'recomputeAll' && breakRecompute) {
          brokenAttempts++;
          return Promise.resolve({ ok: false, error: { kind: 'retryable', cause: 'network', detail: 'offline' } });
        }
        return h.client.call(conn, action, args);
      },
    }),
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    failureItem: recomputeFailureItem,
    now: () => new Date(),
  });
  stops.push(watchCostSettings(costSettingsItem, () => recompute.schedule()));
}

function cell(token: string, key: ColumnKey) {
  const head = h.store.main[0]!;
  const r = h.store.main.find((row, i) => i > 0 && row[head.indexOf(HEADERS.token)] === token);
  return r?.[head.indexOf(HEADERS[key])];
}

const recomputeCalls = () => h.requests.filter((r) => r.action === 'recomputeAll');

const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  vi.setSystemTime(START);
  fakeBrowser.reset();
  breakRecompute = false;
  brokenAttempts = 0;
  h = createSheetHarness({ now: () => new Date() });
  await sheetConnectionItem.setValue(h.connection);
  setup();
  // Two Saved listings, one then unsaved (Removed).
  await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
  await writer.write({ kind: 'save', token: 'CcDd34', listing: L });
  await writer.write({ kind: 'unsave', token: 'CcDd34' });
  await flush();
  h.requests.length = 0;
});

afterEach(() => {
  for (const stop of stops) stop();
  stops = [];
  vi.useRealTimers();
});

describe('recompute after a Cost settings save (spec §7.5)', () => {
  it('waits a short delay, then sends one recomputeAll for Saved and Removed rows', async () => {
    await costSettingsItem.setValue(R12);
    await flush();
    expect(recomputeCalls()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(recomputeCalls()).toHaveLength(1);
    const req = recomputeCalls()[0]!;
    expect((req.rows as { token: string }[]).map((r) => r.token).sort()).toEqual(['AaBb12', 'CcDd34']);
    expect(req.costSettings).toEqual(metaSnapshot(R12));

    const want = costFigures(L.price, L.area?.value ?? null, R12);
    for (const token of ['AaBb12', 'CcDd34']) {
      expect(cell(token, 'realMonthly')).toBe(want.realMonthly);
      expect(cell(token, 'realTotal')).toBe(want.realTotal);
      expect(cell(token, 'commission')).toBe(want.commission);
    }
    expect(cell('CcDd34', 'removedAt')).not.toBe('');
    expect(readMeta(h.store.meta)).toEqual({ costSettings: metaSnapshot(R12), lastRecomputeAt: new Date().toISOString() });
    expect(await recomputeFailureItem.getValue()).toBeNull();
  });

  it('coalesces saves within the delay into one call with the latest settings', async () => {
    await costSettingsItem.setValue({ ...COST_SETTINGS_FALLBACK, dollarRate12m: 800_000 });
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS / 2);
    await costSettingsItem.setValue(R12);
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(recomputeCalls()).toHaveLength(1);
    expect(recomputeCalls()[0]!.costSettings).toMatchObject({ dollarRate12m: 900_000 });
  });

  it('ignores a write that changes no model input', async () => {
    await costSettingsItem.setValue({ ...COST_SETTINGS_FALLBACK, dollarEditedAt: '2027-01-01T00:00:00.000Z' });
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS * 2);
    await flush();
    expect(recomputeCalls()).toHaveLength(0);
  });

  it('is skipped silently with no sheet connected', async () => {
    await sheetConnectionItem.setValue(null);
    await costSettingsItem.setValue(R12);
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(h.requests).toHaveLength(0);
    expect(await recomputeFailureItem.getValue()).toBeNull();
  });
});

describe('stale-sheet check on connect (spec §7.3)', () => {
  const connect = () =>
    connectSheet(h.connection, {
      client: writer.observe(h.client),
      connectionItem: sheetConnectionItem,
      savedStateItem,
      now: () => new Date(),
      afterConnect: (meta) => recompute.recomputeIfStale(meta),
    });

  it('runs recomputeAll right away when _meta differs from the current settings', async () => {
    await recompute.run(); // _meta = fallback settings
    await costSettingsItem.setValue(R12);
    stops.forEach((s) => s()); // no scheduled run: only the connect check
    stops = [];
    h.requests.length = 0;

    await connect();
    await flush();
    expect(h.requests.map((r) => r.action)).toEqual(['ping', 'list', 'recomputeAll']);
    expect(recomputeCalls()[0]!.rows).toHaveLength(2);
    expect(readMeta(h.store.meta)!.costSettings).toEqual(metaSnapshot(R12));
  });

  it('runs it when the sheet has no _meta yet', async () => {
    expect(h.store.meta).toBeNull();
    await connect();
    await flush();
    expect(recomputeCalls()).toHaveLength(1);
  });

  it('when list fails on connect, the check runs after the next successful refresh', async () => {
    const call = h.client.call.bind(h.client);
    let failList = true;
    h.client.call = (async (conn, action, args) => {
      if (action === 'list' && failList) {
        failList = false;
        h.fail('network');
      }
      return call(conn, action, args);
    }) as typeof h.client.call;

    const out = await connect();
    await flush();
    expect(out.listed).toBeNull();
    expect(recomputeCalls()).toHaveLength(0);

    await writer.refreshIfStale();
    await flush();
    expect(h.requests.map((r) => r.action)).toEqual(['ping', 'list', 'list', 'recomputeAll']);
    expect(recomputeCalls()[0]!.rows).toHaveLength(2);

    // Owed once: a later refresh does not run it again.
    await savedStateItem.setValue({ ...(await savedStateItem.getValue()), fetchedAt: null });
    await writer.refreshIfStale();
    await flush();
    expect(recomputeCalls()).toHaveLength(1);
  });

  it('does nothing more when _meta matches', async () => {
    await recompute.run();
    h.requests.length = 0;
    await connect();
    await flush();
    expect(h.requests.map((r) => r.action)).toEqual(['ping', 'list']);
  });
});

describe('recompute failure (spec §7.5)', () => {
  it('stores the failure, lights the orange badge, and retries once after the next successful call', async () => {
    const action = { setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn() };
    const badge = createBadge(action);
    stops.push(watchRecomputeFailure(recomputeFailureItem, (on) => void badge.setOrangeInput('recomputeFailure', on)));

    h.fail('network');
    await costSettingsItem.setValue(R12);
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(await recomputeFailureItem.getValue()).toMatchObject({ failedAt: new Date(START.getTime() + RECOMPUTE_DELAY_MS).toISOString() });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });
    expect(h.store.meta).toBeNull();

    // The next successful sheet call (a save) triggers exactly one retry.
    await writer.write({ kind: 'save', token: 'EeFf56', listing: L });
    await flush();
    expect(recomputeCalls()).toHaveLength(2);
    expect(await recomputeFailureItem.getValue()).toBeNull();
    expect(readMeta(h.store.meta)!.costSettings).toEqual(metaSnapshot(R12));
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });

  it('a failed retry keeps the flag and does not loop', async () => {
    breakRecompute = true;
    await costSettingsItem.setValue(R12);
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(brokenAttempts).toBe(1);

    // A successful refresh triggers one retry, which fails again.
    await savedStateItem.setValue({ ...(await savedStateItem.getValue()), fetchedAt: null });
    await writer.refreshIfStale();
    await flush();
    expect(brokenAttempts).toBe(2);
    expect(await recomputeFailureItem.getValue()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(10 * 60_000);
    await flush();
    expect(brokenAttempts).toBe(2);
  });

  it('the banner’s retry runs it again and clears the flag on success', async () => {
    h.fail('network');
    await costSettingsItem.setValue(R12);
    await vi.advanceTimersByTimeAsync(RECOMPUTE_DELAY_MS);
    await flush();
    expect(await recomputeFailureItem.getValue()).not.toBeNull();

    expect(await recompute.run()).toBe('synced');
    expect(await recomputeFailureItem.getValue()).toBeNull();
  });
});

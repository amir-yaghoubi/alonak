/**
 * Extension ↔ script contract for the Save / Note flow (spec §8.5, §11): the real
 * writer and sheet client, through the harness transport, into the real script
 * core over an in-memory sheet, with fake timers.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { BADGE_ORANGE, createBadge } from '@/src/badge';
import { connectSheet } from '@/src/sheet/connection';
import { outboxItem } from '@/src/sheet/outbox';
import { OUTBOX_ALARM, watchOutboxRetry, type AlarmsApi } from '@/src/sheet/outboxRetry';
import { savedStateItem } from '@/src/sheet/savedState';
import { createSheetWriter, SAVED_STATE_MAX_AGE_MS, type SheetWriter } from '@/src/sheet/writer';
import { costFigures } from '@/src/sheet/upsertRow';
import { COST_SETTINGS_FALLBACK, costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
import { HEADERS, type ColumnKey } from '@/src/shared/sheetSchema';
import { createSheetHarness, type SheetHarness } from './support/sheetHarness';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const L = listing('fixed-split');
const START = new Date('2026-12-20T10:00:00.000Z');

let h: SheetHarness;
let writer: SheetWriter;

function newWriter(onSuccess?: () => void) {
  return createSheetWriter({
    client: h.client,
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    outboxItem,
    now: () => new Date(),
    onSuccess,
  });
}

/** The cell under `key` in the sheet row holding `token`, or undefined without a row. */
function cell(token: string, key: ColumnKey) {
  const head = h.store.main[0]!;
  const r = h.store.main.find((row, i) => i > 0 && row[head.indexOf(HEADERS.token)] === token);
  return r?.[head.indexOf(HEADERS[key])];
}

/** Let queued promise chains (a drain behind a write) run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'] });
  vi.setSystemTime(START);
  fakeBrowser.reset();
  h = createSheetHarness({ now: () => new Date() });
  await sheetConnectionItem.setValue(h.connection);
  writer = newWriter();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('save, Note and unsave (spec §8.5)', () => {
  it('a save upserts the row and updates savedState from the response', async () => {
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: L })).toEqual({ status: 'synced' });
    expect(cell('AaBb12', 'rent')).toBe(L.price.rent);
    expect(cell('AaBb12', 'note')).toBe('');
    const state = await savedStateItem.getValue();
    expect(state.rows.AaBb12).toMatchObject({ token: 'AaBb12', removedAt: null, price: { rent: L.price.rent } });
  });

  it('a Note saves the Listing; a later save leaves the Note alone; an empty Note keeps it saved', async () => {
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'نزدیک مترو' });
    expect(cell('AaBb12', 'note')).toBe('نزدیک مترو');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect(cell('AaBb12', 'note')).toBe('نزدیک مترو');
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: '' });
    expect((await savedStateItem.getValue()).rows.AaBb12).toMatchObject({ note: '', removedAt: null });
  });

  it('unsave marks the row Removed; re-saving restores it with its old Note', async () => {
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'n' });
    await writer.write({ kind: 'unsave', token: 'AaBb12' });
    expect((await savedStateItem.getValue()).rows.AaBb12!.removedAt).toBe(START.toISOString());
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect((await savedStateItem.getValue()).rows.AaBb12).toMatchObject({ removedAt: null, note: 'n' });
  });

  it('an unsave with no row is a no-op success', async () => {
    expect(await writer.write({ kind: 'unsave', token: 'Zz99' })).toEqual({ status: 'synced' });
    expect(h.store.main).toHaveLength(1);
  });

  it('with no sheet connected, nothing is sent or stored', async () => {
    await sheetConnectionItem.setValue(null);
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: L })).toEqual({ status: 'no-sheet' });
    expect(h.requests).toHaveLength(0);
    expect(await outboxItem.getValue()).toEqual({});
  });

  it('computes figures when sent, from the Cost settings current at that moment', async () => {
    const s2 = { ...COST_SETTINGS_FALLBACK, dollarRate12m: COST_SETTINGS_FALLBACK.dollarRate12m * 2 };
    await costSettingsItem.setValue(s2);
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect(cell('AaBb12', 'realMonthly')).toBe(costFigures(L.price, 85, s2).realMonthly);
  });

  it('an absent key keeps its cell: a later parse without optional fields erases nothing', async () => {
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    const missing = listing('optional-missing-edited');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: { ...missing, area: null } });
    expect(cell('AaBb12', 'area')).toBe(85);
  });

  it('last write wins: two writers, no precondition', async () => {
    const other = newWriter();
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'first' });
    await other.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'second' });
    expect(cell('AaBb12', 'note')).toBe('second');
  });
});

describe('non-retryable failures', () => {
  it('a schema major mismatch blocks the write: nothing is queued or written', async () => {
    h.env.schemaVersion = '2.0';
    const out = await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect(out).toMatchObject({ status: 'error', error: { kind: 'schema_mismatch', scriptVersion: '2.0' } });
    expect(await outboxItem.getValue()).toEqual({});
    expect(h.store.writes).toBe(0);
  });

  it('a wrong secret is an error, not queued', async () => {
    await sheetConnectionItem.setValue({ ...h.connection, secret: 'wrong' });
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: L })).toMatchObject({
      status: 'error',
      error: { kind: 'bad_secret' },
    });
    expect(await outboxItem.getValue()).toEqual({});
  });
});

describe('the outbox (spec §8.5)', () => {
  it('queues a retryable failure with the inputs, not figures', async () => {
    h.fail('network');
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: L })).toEqual({ status: 'queued' });
    const outbox = await outboxItem.getValue();
    expect(outbox.AaBb12).toMatchObject({ type: 'save', token: 'AaBb12', inputs: L });
    expect(h.store.main).toHaveLength(1);
  });

  it.each([{ status: 503 }, { status: 429 }])('queues HTTP %o', async (fault) => {
    h.fail(fault);
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: L })).toEqual({ status: 'queued' });
  });

  it('coalesces per token: save then unsave before sending leaves one unsave', async () => {
    h.fail('network', 'network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    await writer.write({ kind: 'unsave', token: 'AaBb12' });
    const outbox = await outboxItem.getValue();
    expect(Object.keys(outbox)).toEqual(['AaBb12']);
    expect(outbox.AaBb12!.type).toBe('unsave');
    await writer.drain();
    expect(await outboxItem.getValue()).toEqual({});
    expect(h.store.main).toHaveLength(1); // the unsave of a token with no row did nothing
  });

  it('retries after the next successful call, oldest first', async () => {
    h.fail('network', 'network');
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'offline note' });
    vi.advanceTimersByTime(1000);
    await writer.write({ kind: 'save', token: 'CcDd34', listing: L });
    expect(Object.keys(await outboxItem.getValue()).sort()).toEqual(['AaBb12', 'CcDd34']);

    expect(await writer.write({ kind: 'save', token: 'EeFf56', listing: L })).toEqual({ status: 'synced' });
    await flush();
    expect(await outboxItem.getValue()).toEqual({});
    expect(cell('AaBb12', 'note')).toBe('offline note');
    expect(cell('CcDd34', 'rent')).toBe(L.price.rent);
    const actions = h.requests.map((r) => `${r.action}:${(r.row as { token?: string } | undefined)?.token}`);
    expect(actions.slice(-3)).toEqual(['upsert:EeFf56', 'upsert:AaBb12', 'upsert:CcDd34']);
    expect(Object.keys((await savedStateItem.getValue()).rows).sort()).toEqual(['AaBb12', 'CcDd34', 'EeFf56']);
  });

  it('retries after a successful connect (any sheet call counts)', async () => {
    h.fail('network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    await connectSheet(h.connection, {
      client: writer.observe(h.client),
      connectionItem: sheetConnectionItem,
      savedStateItem,
      now: () => new Date(),
    });
    await flush();
    expect(await outboxItem.getValue()).toEqual({});
    expect((await savedStateItem.getValue()).rows.AaBb12).toBeDefined();
  });

  it('a queued write drains with the figures of the Cost settings at send time', async () => {
    h.fail('network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    const s2 = { ...COST_SETTINGS_FALLBACK, leaseTermMonths: 24 };
    await costSettingsItem.setValue(s2);
    await writer.drain();
    expect(cell('AaBb12', 'realMonthly')).toBe(costFigures(L.price, 85, s2).realMonthly);
  });

  it('a drain stops at the first retryable failure and keeps the entries (they never expire)', async () => {
    h.fail('network', 'network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    vi.advanceTimersByTime(30 * 24 * 3600_000);
    await writer.write({ kind: 'save', token: 'CcDd34', listing: L });
    h.fail('network');
    await writer.drain();
    expect(Object.keys(await outboxItem.getValue()).sort()).toEqual(['AaBb12', 'CcDd34']);
    await writer.drain();
    expect(await outboxItem.getValue()).toEqual({});
  });

  it('a drain keeps entries on a schema mismatch until the script is updated', async () => {
    h.fail('network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    h.env.schemaVersion = '2.0';
    await writer.drain();
    expect(Object.keys(await outboxItem.getValue())).toEqual(['AaBb12']);
    h.env.schemaVersion = '1.0';
    await writer.drain();
    expect(await outboxItem.getValue()).toEqual({});
  });

  it('a failed write leaves an earlier pending entry alone', async () => {
    h.fail('network');
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'kept' });
    h.env.schemaVersion = '2.0';
    await writer.write({ kind: 'unsave', token: 'AaBb12' });
    expect((await outboxItem.getValue()).AaBb12).toMatchObject({ type: 'note', note: 'kept' });
  });

  it('a synced write replaces the pending entry for its token', async () => {
    h.fail('network');
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'offline' });
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect(await outboxItem.getValue()).toEqual({});
    // The unsent Note was carried into the save.
    expect(cell('AaBb12', 'note')).toBe('offline');
  });

  it('calls onSuccess after successful calls (slice 08 hooks its recompute retry here)', async () => {
    const onSuccess = vi.fn();
    writer = newWriter(onSuccess);
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    expect(onSuccess).toHaveBeenCalled();
  });
});

describe('the 5-minute alarm and the orange badge input', () => {
  /** `browser.alarms` on fake timers. */
  function fakeAlarms() {
    const timers = new Map<string, ReturnType<typeof setInterval>>();
    const listeners: ((a: { name: string }) => void)[] = [];
    const api: AlarmsApi = {
      get: async (name) => (timers.has(name) ? { name } : undefined),
      create(name, info) {
        clearInterval(timers.get(name));
        timers.set(
          name,
          setInterval(() => listeners.forEach((l) => l({ name })), info.periodInMinutes * 60_000),
        );
      },
      clear: async (name) => {
        clearInterval(timers.get(name));
        return timers.delete(name);
      },
      onAlarm: { addListener: (cb) => void listeners.push(cb) },
    };
    return { api, timers };
  }

  it('drains on the alarm every 5 minutes while non-empty, then clears it and the badge', async () => {
    const alarms = fakeAlarms();
    const action = { setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn() };
    const badge = createBadge(action);
    const stop = watchOutboxRetry({
      outboxItem,
      alarms: alarms.api,
      drain: () => writer.drain(),
      setOutboxPending: (on) => void badge.setOrangeInput('outbox', on),
    });
    await flush();
    expect(alarms.timers.has(OUTBOX_ALARM)).toBe(false);

    h.fail('network', 'network');
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    await flush();
    expect(alarms.timers.has(OUTBOX_ALARM)).toBe(true);
    expect(badge.orange).toBe(true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });

    await vi.advanceTimersByTimeAsync(5 * 60_000); // still offline
    await flush();
    expect(Object.keys(await outboxItem.getValue())).toEqual(['AaBb12']);

    await vi.advanceTimersByTimeAsync(5 * 60_000); // back online
    await flush();
    expect(await outboxItem.getValue()).toEqual({});
    expect(cell('AaBb12', 'rent')).toBe(L.price.rent);
    expect(alarms.timers.has(OUTBOX_ALARM)).toBe(false);
    expect(badge.orange).toBe(false);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
    stop();
  });
});

describe('saved-state freshness (spec §8.5)', () => {
  it('refreshes with list only when the cache is older than 5 minutes, so sheet edits flow back', async () => {
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'from card' });
    await writer.refreshIfStale(); // never listed: fetchedAt is null
    const lists = () => h.requests.filter((r) => r.action === 'list').length;
    expect(lists()).toBe(1);

    // The renter edits the Note in the sheet.
    const head = h.store.main[0]!;
    h.store.main[1]![head.indexOf(HEADERS.note)] = 'from sheet';

    await vi.advanceTimersByTimeAsync(SAVED_STATE_MAX_AGE_MS - 1000);
    await writer.refreshIfStale();
    expect(lists()).toBe(1);
    expect((await savedStateItem.getValue()).rows.AaBb12!.note).toBe('from card');

    await vi.advanceTimersByTimeAsync(2000);
    await writer.refreshIfStale();
    expect(lists()).toBe(2);
    expect((await savedStateItem.getValue()).rows.AaBb12!.note).toBe('from sheet');
  });

  it('keeps the cache when list fails, and does nothing without a sheet', async () => {
    h.fail('network');
    await writer.refreshIfStale();
    expect((await savedStateItem.getValue()).fetchedAt).toBeNull();
    await sheetConnectionItem.setValue(null);
    await writer.refreshIfStale();
    expect(h.requests).toHaveLength(1);
  });
});

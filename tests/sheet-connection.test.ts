import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import {
  checkStoredConnection,
  connectSheet,
  statusFromError,
  validateExecUrl,
  type ConnectDeps,
} from '@/src/sheet/connection';
import { parseListing } from '@/src/divar/parseListing';
import { outboxItem } from '@/src/sheet/outbox';
import { EMPTY_SAVED_STATE, savedStateItem } from '@/src/sheet/savedState';
import { createSheetWriter } from '@/src/sheet/writer';
import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
import { loadJson } from './fixtures';
import { statusLine } from '@/src/ui/sheetText';
import { HEADERS, SCHEMA_VERSION } from '@/src/shared/sheetSchema';
import { createSheetHarness, EXEC_URL, type SheetHarness } from './support/sheetHarness';

const NOW = new Date('2026-12-20T10:00:00.000Z');

const listing = (name: string) => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};

function deps(h: SheetHarness): ConnectDeps {
  return { client: h.client, connectionItem: sheetConnectionItem, savedStateItem, now: () => NOW };
}

describe('validateExecUrl', () => {
  it('accepts a web-app /exec URL, trimmed', () => {
    expect(validateExecUrl(`  ${EXEC_URL} `)).toEqual({ ok: true, url: EXEC_URL });
  });

  it.each([
    '',
    'http://script.google.com/macros/s/abc/exec',
    'https://script.google.com/macros/s/abc/dev',
    'https://script.google.com/home/projects/abc/edit',
    'https://docs.google.com/spreadsheets/d/abc/edit',
  ])('rejects %j', (text) => {
    expect(validateExecUrl(text)).toMatchObject({ ok: false });
  });
});

describe('statusLine', () => {
  it('has a line for every variant', () => {
    expect(statusLine({ kind: 'not-configured' }).text).toContain('وصل نیست');
    expect(statusLine({ kind: 'testing' }).tone).toBe('busy');
    const connected = statusLine({ kind: 'connected', schemaVersion: '2.0', title: 'خانه' });
    expect(connected).toMatchObject({ tone: 'ok' });
    expect(connected.text).toContain('«خانه»');
    expect(connected.text).toContain('۲٫۰');
    expect(statusLine({ kind: 'misconfigured', detail: '' }).text).toContain('استقرار');
    expect(statusLine({ kind: 'bad_secret' }).text).toBe('رمز شیت اشتباه است.');
    const mismatch = statusLine({ kind: 'schema_mismatch', scriptVersion: '2.0' });
    expect(mismatch.text).toContain('۲٫۰');
    expect(mismatch.link).toBeDefined();
    expect(statusLine({ kind: 'unreachable', detail: 'x' }).tone).toBe('error');
  });

  it('maps every SheetError', () => {
    expect(statusFromError({ kind: 'misconfigured', detail: 'd' })).toEqual({ kind: 'misconfigured', detail: 'd' });
    expect(statusFromError({ kind: 'bad_request', detail: 'd' })).toEqual({ kind: 'misconfigured', detail: 'd' });
    expect(statusFromError({ kind: 'bad_secret', detail: 'd' })).toEqual({ kind: 'bad_secret' });
    expect(statusFromError({ kind: 'schema_mismatch', scriptVersion: null, detail: 'd' })).toEqual({
      kind: 'schema_mismatch',
      scriptVersion: null,
    });
    expect(statusFromError({ kind: 'retryable', cause: 'internal', detail: 'd' })).toEqual({
      kind: 'unreachable',
      detail: 'd',
    });
  });
});

describe('connectSheet (contract)', () => {
  beforeEach(() => fakeBrowser.reset());

  const sheetRows = [
    [HEADERS.token, HEADERS.note],
    ['tok1', 'نزدیک مترو'],
    ['tok2', ''],
  ];

  it('stores the connection only after ping succeeds, then reloads savedState from list', async () => {
    const h = createSheetHarness({ main: sheetRows, title: 'خانه' });
    await savedStateItem.setValue({ fetchedAt: '2026-01-01T00:00:00.000Z', rows: { old: {} as never } });

    const out = await connectSheet(h.connection, deps(h));

    expect(out).toEqual({ status: { kind: 'connected', schemaVersion: SCHEMA_VERSION, title: 'خانه' }, listed: 2 });
    expect(await sheetConnectionItem.getValue()).toEqual(h.connection);
    const saved = await savedStateItem.getValue();
    expect(saved.fetchedAt).toBe(NOW.toISOString());
    expect(Object.keys(saved.rows)).toEqual(['tok1', 'tok2']);
    expect(saved.rows.tok1!.note).toBe('نزدیک مترو');
    expect(h.requests.map((r) => r.action)).toEqual(['ping', 'list']);
  });

  it('a wrong secret stores nothing and keeps the previous connection and cache', async () => {
    const h = createSheetHarness();
    const previous = { url: EXEC_URL, secret: 'previous' };
    await sheetConnectionItem.setValue(previous);
    await savedStateItem.setValue({ fetchedAt: '2026-01-01T00:00:00.000Z', rows: {} });

    const out = await connectSheet({ ...h.connection, secret: 'wrong' }, deps(h));

    expect(out).toEqual({ status: { kind: 'bad_secret' }, listed: null });
    expect(await sheetConnectionItem.getValue()).toEqual(previous);
    expect((await savedStateItem.getValue()).fetchedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('a Google login page is misconfigured', async () => {
    const h = createSheetHarness();
    h.fail('login-html');
    expect((await connectSheet(h.connection, deps(h))).status.kind).toBe('misconfigured');
    expect(await sheetConnectionItem.getValue()).toBeNull();
  });

  it('a network failure is unreachable', async () => {
    const h = createSheetHarness();
    h.fail('network');
    expect((await connectSheet(h.connection, deps(h))).status.kind).toBe('unreachable');
  });

  it('a script of another major is schema_mismatch', async () => {
    const h = createSheetHarness();
    h.env.schemaVersion = '3.0';
    expect((await connectSheet(h.connection, deps(h))).status).toEqual({
      kind: 'schema_mismatch',
      scriptVersion: '3.0',
    });
    expect(await sheetConnectionItem.getValue()).toBeNull();
  });

  it('when list fails after ping, it stays connected with an empty cache to refresh later', async () => {
    const h = createSheetHarness({ main: sheetRows });
    await savedStateItem.setValue({ fetchedAt: '2026-01-01T00:00:00.000Z', rows: { old: {} as never } });
    // ping passes, list hits a network error.
    const call = h.client.call.bind(h.client);
    h.client.call = (async (conn, action, args) => {
      if (action === 'list') h.fail('network');
      return call(conn, action, args);
    }) as typeof h.client.call;

    const out = await connectSheet(h.connection, deps(h));

    expect(out.status.kind).toBe('connected');
    expect(out.listed).toBeNull();
    expect(await sheetConnectionItem.getValue()).toEqual(h.connection);
    // The stale-sheet check is owed to the next successful list (spec §7.3).
    expect(await savedStateItem.getValue()).toEqual({ ...EMPTY_SAVED_STATE, staleCheck: { meta: null } });
  });
});

describe('connectSheet and the writer', () => {
  beforeEach(() => fakeBrowser.reset());

  it('waits for a write in flight before it resets savedState', async () => {
    const old = createSheetHarness({ main: [[HEADERS.token, HEADERS.note]] });
    const next = createSheetHarness({ main: [[HEADERS.token, HEADERS.note], ['tokNew', '']] });
    await sheetConnectionItem.setValue(old.connection);
    await savedStateItem.setValue({ fetchedAt: NOW.toISOString(), rows: {} });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const writer = createSheetWriter({
      client: {
        call: async (conn, action, args) => {
          if (action === 'upsert') await gate;
          return old.client.call(conn, action, args);
        },
      },
      connectionItem: sheetConnectionItem,
      settingsItem: costSettingsItem,
      savedStateItem,
      outboxItem,
      now: () => NOW,
    });

    const write = writer.write({ kind: 'save', token: 'tokOld', listing: listing('fixed-split') });
    const connect = connectSheet(next.connection, { ...deps(next), exclusive: writer.exclusive });
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(next.requests).toHaveLength(0); // ping waits for the write

    release();
    await write;
    const out = await connect;
    expect(out.listed).toBe(1);
    // The old sheet's row never lands in the new sheet's cache.
    expect(Object.keys((await savedStateItem.getValue()).rows)).toEqual(['tokNew']);
  });
});

describe('checkStoredConnection', () => {
  beforeEach(() => fakeBrowser.reset());

  it('is not-configured with nothing stored, and makes no call', async () => {
    const h = createSheetHarness();
    expect(await checkStoredConnection(deps(h))).toEqual({ kind: 'not-configured' });
    expect(h.requests).toHaveLength(0);
  });

  it('pings the stored connection without touching storage', async () => {
    const h = createSheetHarness({ title: 'خانه' });
    await sheetConnectionItem.setValue(h.connection);
    expect(await checkStoredConnection(deps(h))).toEqual({
      kind: 'connected',
      schemaVersion: SCHEMA_VERSION,
      title: 'خانه',
    });
    expect(h.requests.map((r) => r.action)).toEqual(['ping']);
  });
});

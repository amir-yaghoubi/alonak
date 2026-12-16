import { describe, expect, it } from 'vitest';
import { handleRequest, readMeta, readPrice, SheetTable, type Cell, type CoreEnv } from '@/apps-script/core';
import { createMemoryStore } from '@/apps-script/memoryStore';
import { DEFAULT_COST_SETTINGS } from '@/src/settings/defaults';
import { HEADERS, META_SHEET, SCHEMA_VERSION, SHEET_COLUMNS, type Envelope } from '@/src/shared/sheetSchema';

const SECRET = 'top-secret';
const NOW = new Date('2026-12-20T10:00:00.000Z');
const ALL_HEADERS = SHEET_COLUMNS.map((c) => c.header);

function env(store = createMemoryStore(), overrides: Partial<CoreEnv> = {}): CoreEnv {
  return { store, secret: SECRET, now: () => NOW, ...overrides };
}

function call(e: CoreEnv, body: Record<string, unknown>): Envelope<any> {
  return handleRequest(JSON.stringify({ secret: SECRET, schemaVersion: SCHEMA_VERSION, ...body }), e);
}

/** A sheet whose header row is `headers` and whose rows are key → value maps. */
function sheet(headers: string[], rows: Record<string, Cell>[]): Cell[][] {
  return [headers, ...rows.map((r) => headers.map((h) => r[h] ?? ''))];
}

describe('SheetTable', () => {
  it('finds columns by header name, wherever they sit', () => {
    const t = SheetTable.from([
      ['mine', ` ${HEADERS.note} `, HEADERS.token],
      ['x', 'a note', 'tok1'],
    ]);
    expect(t.col('token')).toBe(2);
    expect(t.col('note')).toBe(1);
    expect(t.col('rent')).toBeNull();
    expect(t.rowOf('tok1')).toBe(1);
    expect(t.get(1, 'note')).toBe('a note');
    expect(t.rowOf('nope')).toBeNull();
  });

  it('creates every header, in schema order, on a blank sheet', () => {
    const t = SheetTable.from([['']]);
    expect(t.ensureHeaders()).toHaveLength(SHEET_COLUMNS.length);
    expect(t.edits()).toEqual([{ row: 0, col: 0, values: ALL_HEADERS }]);
  });

  it('appends only the missing headers after the existing ones and never over an unheaded data column', () => {
    const t = SheetTable.from([
      [HEADERS.token, 'my column', ''],
      ['tok1', 'keep me', 'stray value'],
    ]);
    const created = t.ensureHeaders();
    expect(created).not.toContain('token');
    expect(created).toHaveLength(SHEET_COLUMNS.length - 1);
    const [run] = t.edits();
    expect(run).toMatchObject({ row: 0, col: 3 });
    expect(run!.values[0]).toBe(HEADERS.title);
    expect(t.col('title')).toBe(3);
  });

  it('records edits as contiguous runs, so cells in between are never rewritten', () => {
    const t = SheetTable.from([
      [HEADERS.token, 'mine', HEADERS.note, HEADERS.updatedAt],
      ['tok1', '=A2*2', 'old', ''],
    ]);
    t.set(1, 'token', 'tok1');
    t.set(1, 'note', 'new');
    t.set(1, 'updatedAt', 'now');
    expect(t.edits()).toEqual([
      { row: 1, col: 0, values: ['tok1'] },
      { row: 1, col: 2, values: ['new', 'now'] },
    ]);
  });

  it('appends a row below the last one', () => {
    const t = SheetTable.from([[HEADERS.token], ['tok1']]);
    const r = t.appendRow();
    expect(r).toBe(2);
    t.set(r, 'token', 'tok2');
    expect(t.rowOf('tok2')).toBe(2);
    expect(t.edits()).toEqual([{ row: 2, col: 0, values: ['tok2'] }]);
  });
});

describe('readPrice', () => {
  const headers = ALL_HEADERS;
  const read = (row: Record<string, Cell>) => readPrice(SheetTable.from(sheet(headers, [row])), 1);

  it('reads a fixed split', () => {
    expect(read({ [HEADERS.deposit]: 300_000_000, [HEADERS.rent]: 12_000_000, [HEADERS.convertible]: '✗' })).toEqual({
      deposit: 300_000_000,
      rent: 12_000_000,
      sentinel: null,
      convertible: false,
      lowEnd: null,
      highEnd: null,
    });
  });

  it('reads a sentinel stored as text', () => {
    expect(read({ [HEADERS.deposit]: 'توافقی', [HEADERS.rent]: '' })).toEqual({
      deposit: null,
      rent: null,
      sentinel: { field: 'deposit', kind: 'negotiable' },
      convertible: false,
      lowEnd: null,
      highEnd: null,
    });
    expect(read({ [HEADERS.deposit]: 100, [HEADERS.rent]: 'معاوضه' }).sentinel).toEqual({ field: 'rent', kind: 'swap' });
  });

  it('reads a Convertible row with both range ends, accepting numeric text', () => {
    const price = read({
      [HEADERS.deposit]: 200,
      [HEADERS.rent]: 10,
      [HEADERS.convertible]: '✓',
      [HEADERS.lowEndDeposit]: '50',
      [HEADERS.lowEndRent]: 17.5,
      [HEADERS.highEndDeposit]: 400,
      [HEADERS.highEndRent]: 3,
    });
    expect(price.convertible).toBe(true);
    expect(price.lowEnd).toEqual({ deposit: 50, rent: 17.5 });
    expect(price.highEnd).toEqual({ deposit: 400, rent: 3 });
  });

  it('leaves a half-filled range end out', () => {
    const price = read({ [HEADERS.convertible]: true, [HEADERS.lowEndDeposit]: 50 });
    expect(price.convertible).toBe(true);
    expect(price.lowEnd).toBeNull();
  });
});

describe('readMeta', () => {
  it('reads the key | value pairs', () => {
    const s = DEFAULT_COST_SETTINGS;
    expect(
      readMeta([
        ['schemaVersion', '1.0'],
        ['leaseTermMonths', s.leaseTermMonths],
        ['dollarRateNow', s.dollarRateNow],
        ['dollarRate6m', s.dollarRate6m],
        ['dollarRate12m', s.dollarRate12m],
        ['depositCommissionRate', s.depositCommissionRate],
        ['rentCommissionRate', s.rentCommissionRate],
        ['vatRate', s.vatRate],
        ['lastRecomputeAt', NOW],
      ]),
    ).toEqual({ costSettings: s, lastRecomputeAt: NOW.toISOString() });
  });

  it('is null when the snapshot is missing or incomplete', () => {
    expect(readMeta(null)).toBeNull();
    expect(readMeta([['schemaVersion', '1.0']])).toBeNull();
  });
});

describe('handleRequest: envelope, secret and schema version', () => {
  it('rejects a body that is not JSON', () => {
    expect(handleRequest('<html>', env())).toMatchObject({ ok: false, error: { code: 'bad_request' } });
  });

  it('rejects a wrong secret, and any secret before setup has stored one', () => {
    expect(call(env(), { secret: 'nope', action: 'ping' })).toMatchObject({ ok: false, error: { code: 'bad_secret' } });
    expect(call(env(undefined, { secret: null }), { action: 'ping' })).toMatchObject({
      ok: false,
      error: { code: 'bad_secret' },
    });
  });

  it('rejects a missing schema version as a bad request', () => {
    const r = handleRequest(JSON.stringify({ secret: SECRET, action: 'ping' }), env());
    expect(r).toMatchObject({ ok: false, error: { code: 'bad_request' } });
  });

  it('answers schema_mismatch on a different major, with its own version', () => {
    expect(call(env(), { action: 'ping', schemaVersion: '2.0' })).toEqual({
      ok: false,
      error: { code: 'schema_mismatch', message: expect.any(String), scriptVersion: SCHEMA_VERSION },
    });
  });

  it('accepts a different minor', () => {
    expect(call(env(), { action: 'ping', schemaVersion: '1.7' })).toMatchObject({ ok: true });
  });

  it('rejects an unknown action', () => {
    expect(call(env(), { action: 'dropTable' })).toMatchObject({ ok: false, error: { code: 'bad_request' } });
  });

  it('turns a thrown error into internal', () => {
    const store = createMemoryStore();
    store.readMain = () => {
      throw new Error('Service Spreadsheets timed out');
    };
    expect(call(env(store), { action: 'list' })).toEqual({
      ok: false,
      error: { code: 'internal', message: 'Error: Service Spreadsheets timed out' },
    });
  });

  it('runs every action under the lock', () => {
    const store = createMemoryStore();
    call(env(store), { action: 'ping' });
    call(env(store), { action: 'list' });
    expect(store.lockCount).toBe(2);
  });
});

describe('ping', () => {
  it('returns the schema version, the title and null meta on a fresh sheet, creating the headers', () => {
    const store = createMemoryStore({ title: 'خانه‌یابی ۱۴۰۵' });
    expect(call(env(store), { action: 'ping' })).toEqual({
      ok: true,
      data: { schemaVersion: SCHEMA_VERSION, title: 'خانه‌یابی ۱۴۰۵', meta: null },
    });
    expect(store.main[0]).toEqual(ALL_HEADERS);
  });

  it('returns the _meta snapshot when there is one', () => {
    const s = DEFAULT_COST_SETTINGS;
    const store = createMemoryStore({
      meta: [
        ['schemaVersion', '1.0'],
        ...Object.entries(s),
        ['lastRecomputeAt', '2026-12-18T08:00:00.000Z'],
      ] as Cell[][],
    });
    const r = call(env(store), { action: 'ping' });
    expect(r).toMatchObject({ ok: true, data: { meta: { costSettings: s, lastRecomputeAt: '2026-12-18T08:00:00.000Z' } } });
    expect(META_SHEET).toBe('_meta');
  });
});

describe('list', () => {
  const headers = ['ستون من', ...ALL_HEADERS];
  const rows = sheet(headers, [
    {
      'ستون من': 'renter stuff',
      [HEADERS.token]: 'AaBb12',
      [HEADERS.note]: 'نزدیک مترو',
      [HEADERS.deposit]: 300_000_000,
      [HEADERS.rent]: 12_000_000,
      [HEADERS.convertible]: '✗',
      [HEADERS.updatedAt]: new Date('2026-12-19T09:00:00.000Z'),
    },
    {},
    {
      [HEADERS.token]: 'CcDd34',
      [HEADERS.deposit]: 'نامشخص',
      [HEADERS.updatedAt]: '2026-12-01T00:00:00.000Z',
      [HEADERS.removedAt]: new Date('2026-12-02T00:00:00.000Z'),
    },
  ]);

  it('returns every row with a token, Removed rows included, with ISO times and recorded prices', () => {
    const store = createMemoryStore({ main: rows });
    const r = call(env(store), { action: 'list' });
    expect(r).toEqual({
      ok: true,
      data: {
        rows: [
          {
            token: 'AaBb12',
            note: 'نزدیک مترو',
            updatedAt: '2026-12-19T09:00:00.000Z',
            removedAt: null,
            price: {
              deposit: 300_000_000,
              rent: 12_000_000,
              sentinel: null,
              convertible: false,
              lowEnd: null,
              highEnd: null,
            },
          },
          {
            token: 'CcDd34',
            note: '',
            updatedAt: '2026-12-01T00:00:00.000Z',
            removedAt: '2026-12-02T00:00:00.000Z',
            price: {
              deposit: null,
              rent: null,
              sentinel: { field: 'deposit', kind: 'unspecified' },
              convertible: false,
              lowEnd: null,
              highEnd: null,
            },
          },
        ],
      },
    });
  });

  it('leaves unknown columns and existing cells untouched', () => {
    const store = createMemoryStore({ main: structuredClone(rows) });
    call(env(store), { action: 'list' });
    expect(store.main).toEqual(rows);
    expect(store.writes).toBe(0);
  });

  it('is empty on a blank sheet', () => {
    expect(call(env(), { action: 'list' })).toEqual({ ok: true, data: { rows: [] } });
  });
});

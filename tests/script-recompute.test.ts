import { describe, expect, it } from 'vitest';
import { handleRequest, readMeta, type Cell, type CoreEnv } from '@/apps-script/core';
import { createMemoryStore } from '@/apps-script/memoryStore';
import { DEFAULT_COST_SETTINGS } from '@/src/settings/defaults';
import { HEADERS, META_KEYS, SCHEMA_VERSION, SHEET_COLUMNS, type Envelope, type RecomputeFigures } from '@/src/shared/sheetSchema';

const SECRET = 'top-secret';
const NOW = new Date('2026-12-20T10:00:00.000Z');
const ALL_HEADERS: string[] = [...SHEET_COLUMNS.map((c) => c.header), 'نظر من'];

function env(store = createMemoryStore()): CoreEnv {
  return { store, secret: SECRET, now: () => NOW };
}

function call(e: CoreEnv, body: Record<string, unknown>): Envelope<any> {
  return handleRequest(JSON.stringify({ secret: SECRET, schemaVersion: SCHEMA_VERSION, ...body }), e);
}

function sheet(rows: Record<string, Cell>[]): Cell[][] {
  return [ALL_HEADERS, ...rows.map((r) => ALL_HEADERS.map((h) => r[h] ?? ''))];
}

const at = (store: ReturnType<typeof createMemoryStore>, row: number, key: keyof typeof HEADERS) =>
  store.main[row]![ALL_HEADERS.indexOf(HEADERS[key])];

const FIG: RecomputeFigures = {
  realMonthly: 30_000_000,
  realTotal: 360_000_000,
  realRent: 20_000_000,
  commission: 5_000_000,
  depositErosion: 9_000_000,
  cheapestEndMonthly: null,
};

const S = { ...DEFAULT_COST_SETTINGS, dollarRate12m: 700_000 };

function twoRows() {
  return createMemoryStore({
    main: sheet([
      {
        [HEADERS.token]: 'AaBb12',
        [HEADERS.area]: 100,
        [HEADERS.realMonthly]: 1,
        [HEADERS.cheapestEndMonthly]: 7,
        [HEADERS.note]: 'نزدیک مترو',
        'نظر من': 'خوب',
      },
      {
        [HEADERS.token]: 'CcDd34',
        [HEADERS.area]: 'نامشخص',
        [HEADERS.removedAt]: '2026-12-02T00:00:00.000Z',
        [HEADERS.realMonthlyPerM2]: 5,
      },
    ]),
  });
}

describe('recomputeAll (spec §8.1)', () => {
  it('writes the cost columns of each listed token, Removed rows included, and nothing else', () => {
    const store = twoRows();
    const r = call(env(store), {
      action: 'recomputeAll',
      costSettings: S,
      rows: [
        { token: 'AaBb12', figures: FIG },
        { token: 'CcDd34', figures: { ...FIG, realMonthly: 12_345 } },
      ],
    });
    expect(r).toEqual({ ok: true, data: { updated: 2 } });
    expect(at(store, 1, 'realMonthly')).toBe(30_000_000);
    expect(at(store, 1, 'realTotal')).toBe(360_000_000);
    expect(at(store, 1, 'cheapestEndMonthly')).toBe('');
    expect(at(store, 2, 'realMonthly')).toBe(12_345);
    // Note, renter columns, removedAt and timestamps are untouched.
    expect(at(store, 1, 'note')).toBe('نزدیک مترو');
    expect(store.main[1]![ALL_HEADERS.indexOf('نظر من')]).toBe('خوب');
    expect(at(store, 2, 'removedAt')).toBe('2026-12-02T00:00:00.000Z');
    expect(at(store, 1, 'updatedAt')).toBe('');
  });

  it('derives the per-m² column from the row’s area cell', () => {
    const store = twoRows();
    call(env(store), {
      action: 'recomputeAll',
      costSettings: S,
      rows: [
        { token: 'AaBb12', figures: FIG },
        { token: 'CcDd34', figures: FIG },
      ],
    });
    expect(at(store, 1, 'realMonthlyPerM2')).toBe(300_000);
    // A non-numeric area empties it.
    expect(at(store, 2, 'realMonthlyPerM2')).toBe('');
  });

  it('empties the per-m² column when realMonthly is empty (a sentinel)', () => {
    const store = twoRows();
    call(env(store), {
      action: 'recomputeAll',
      costSettings: S,
      rows: [{ token: 'AaBb12', figures: { ...FIG, realMonthly: null } }],
    });
    expect(at(store, 1, 'realMonthly')).toBe('');
    expect(at(store, 1, 'realMonthlyPerM2')).toBe('');
  });

  it('skips tokens with no row and does not count them', () => {
    const store = twoRows();
    const r = call(env(store), {
      action: 'recomputeAll',
      costSettings: S,
      rows: [{ token: 'Gone99', figures: FIG }],
    });
    expect(r).toEqual({ ok: true, data: { updated: 0 } });
    expect(store.main).toHaveLength(3);
  });

  it('writes _meta: schema version, the Cost settings snapshot and lastRecomputeAt; ping reads it back', () => {
    const store = twoRows();
    call(env(store), { action: 'recomputeAll', costSettings: { ...S, dollarEditedAt: 'x' }, rows: [] });
    expect(store.meta!.map((r) => r[0])).toEqual([...META_KEYS]);
    expect(store.meta![0]).toEqual(['schemaVersion', SCHEMA_VERSION]);
    expect(readMeta(store.meta)).toEqual({ costSettings: S, lastRecomputeAt: NOW.toISOString() });
    expect(call(env(store), { action: 'ping' })).toMatchObject({
      ok: true,
      data: { meta: { costSettings: S, lastRecomputeAt: NOW.toISOString() } },
    });
  });

  it.each([
    ['missing costSettings', { rows: [] }],
    ['a non-number setting', { costSettings: { ...S, vatRate: '0.1' }, rows: [] }],
    ['rows not an array', { costSettings: S, rows: {} }],
    ['a bad token', { costSettings: S, rows: [{ token: '=1+1', figures: FIG }] }],
    ['an unknown figure key', { costSettings: S, rows: [{ token: 'AaBb12', figures: { ...FIG, note: 'x' } }] }],
    ['a non-number figure', { costSettings: S, rows: [{ token: 'AaBb12', figures: { ...FIG, realRent: '1' } }] }],
  ])('rejects %s with bad_request and writes nothing', (_name, args) => {
    const store = twoRows();
    const before = structuredClone(store.main);
    expect(call(env(store), { action: 'recomputeAll', ...args })).toMatchObject({
      ok: false,
      error: { code: 'bad_request' },
    });
    expect(store.main).toEqual(before);
    expect(store.meta).toBeNull();
  });
});

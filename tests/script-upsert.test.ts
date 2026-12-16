import { describe, expect, it } from 'vitest';
import { handleRequest, type Cell, type CoreEnv } from '@/apps-script/core';
import { createMemoryStore, type MemoryStore } from '@/apps-script/memoryStore';
import { CHECK, CROSS, HEADERS, SCHEMA_VERSION, SHEET_COLUMNS, type Envelope } from '@/src/shared/sheetSchema';

const SECRET = 'top-secret';
const T1 = new Date('2026-12-20T10:00:00.000Z');
const T2 = new Date('2026-12-21T11:00:00.000Z');
const ALL_HEADERS = SHEET_COLUMNS.map((c) => c.header);

function env(store: MemoryStore, now = T1): CoreEnv {
  return { store, secret: SECRET, now: () => now };
}

/** The envelope, loosely typed so tests can read `data` or `error` directly. */
function call(e: CoreEnv, body: Record<string, unknown>): Envelope<any> & { data?: any } {
  return handleRequest(JSON.stringify({ secret: SECRET, schemaVersion: SCHEMA_VERSION, ...body }), e);
}

/** The cell under `key`'s header in the row holding `token`. */
function cell(store: MemoryStore, token: string, key: keyof typeof HEADERS): Cell | undefined {
  const head = store.main[0]!;
  const tc = head.indexOf(HEADERS.token);
  const row = store.main.find((r, i) => i > 0 && r[tc] === token);
  return row?.[head.indexOf(HEADERS[key])];
}

const FULL_ROW = {
  token: 'AaBb12',
  title: 'آپارتمان ۸۵ متری',
  neighbourhood: 'ونک',
  deposit: 500_000_000,
  rent: 20_000_000,
  area: 85,
  rooms: 2,
  yearBuilt: 1398,
  floor: '۲ از ۴',
  elevator: true,
  parking: false,
  realMonthly: 63_200_000,
  convertible: false,
  lowEndDeposit: null,
};

describe('upsert (spec §8.1)', () => {
  it('appends a row on a blank sheet, with the link cell, ✓/✗, savedAt and updatedAt', () => {
    const store = createMemoryStore();
    const res = call(env(store), { action: 'upsert', row: FULL_ROW });
    expect(res.ok).toBe(true);
    expect(store.main[0]).toEqual(ALL_HEADERS);
    expect(store.main).toHaveLength(2);
    expect(cell(store, 'AaBb12', 'title')).toBe('=HYPERLINK("https://divar.ir/v/AaBb12", "آپارتمان ۸۵ متری")');
    expect(cell(store, 'AaBb12', 'deposit')).toBe(500_000_000);
    expect(cell(store, 'AaBb12', 'elevator')).toBe(CHECK);
    expect(cell(store, 'AaBb12', 'parking')).toBe(CROSS);
    expect(cell(store, 'AaBb12', 'savedAt')).toEqual(T1);
    expect(cell(store, 'AaBb12', 'updatedAt')).toEqual(T1);
    expect(cell(store, 'AaBb12', 'removedAt')).toBe('');
    expect(res.data.row).toMatchObject({
      token: 'AaBb12',
      note: '',
      updatedAt: T1.toISOString(),
      removedAt: null,
      price: { deposit: 500_000_000, rent: 20_000_000, sentinel: null, convertible: false },
    });
  });

  it('updates the existing row in place, keeping savedAt and every absent key', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: { ...FULL_ROW, note: 'دیدنی' } });
    const res = call(env(store, T2), { action: 'upsert', row: { token: 'AaBb12', rent: 22_000_000 } });
    expect(store.main).toHaveLength(2);
    expect(cell(store, 'AaBb12', 'rent')).toBe(22_000_000);
    // An absent key keeps its cell: a Divar parse gap never erases a recorded value.
    expect(cell(store, 'AaBb12', 'neighbourhood')).toBe('ونک');
    expect(cell(store, 'AaBb12', 'area')).toBe(85);
    expect(cell(store, 'AaBb12', 'note')).toBe('دیدنی');
    expect(cell(store, 'AaBb12', 'savedAt')).toEqual(T1);
    expect(cell(store, 'AaBb12', 'updatedAt')).toEqual(T2);
    expect(res.data.row.note).toBe('دیدنی');
  });

  it('empties a cell for a present null key', () => {
    const store = createMemoryStore();
    call(env(store), { action: 'upsert', row: { token: 'AaBb12', realMonthly: 1, lowEndDeposit: 5 } });
    call(env(store), { action: 'upsert', row: { token: 'AaBb12', realMonthly: null } });
    expect(cell(store, 'AaBb12', 'realMonthly')).toBe('');
    expect(cell(store, 'AaBb12', 'lowEndDeposit')).toBe(5);
  });

  it('clears removedAt and keeps the old Note when a Removed listing is saved again', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: { token: 'AaBb12', note: 'نزدیک مترو' } });
    call(env(store, T1), { action: 'unsave', token: 'AaBb12' });
    expect(cell(store, 'AaBb12', 'removedAt')).toEqual(T1);
    const res = call(env(store, T2), { action: 'upsert', row: { token: 'AaBb12', rent: 1 } });
    expect(cell(store, 'AaBb12', 'removedAt')).toBe('');
    expect(res.data.row).toMatchObject({ removedAt: null, note: 'نزدیک مترو' });
  });

  it('never touches unknown columns and finds columns wherever the renter moved them', () => {
    const store = createMemoryStore({
      main: [
        ['mine', HEADERS.note, HEADERS.token],
        ['keep me', 'old', 'AaBb12'],
      ],
    });
    call(env(store), { action: 'upsert', row: { token: 'AaBb12', note: 'new' } });
    expect(store.main[1]!.slice(0, 3)).toEqual(['keep me', 'new', 'AaBb12']);
  });

  it('stores an empty Note as an empty cell', () => {
    const store = createMemoryStore();
    call(env(store), { action: 'upsert', row: { token: 'AaBb12', note: 'x' } });
    const res = call(env(store), { action: 'upsert', row: { token: 'AaBb12', note: '' } });
    expect(cell(store, 'AaBb12', 'note')).toBe('');
    expect(res.data.row.note).toBe('');
  });

  it('escapes quotes in the title and stores text that looks like a formula as text', () => {
    const store = createMemoryStore();
    const res = call(env(store), {
      action: 'upsert',
      row: { token: 'AaBb12', title: 'say "hi"', neighbourhood: '=IMPORTXML("x")', note: '=1+1' },
    });
    expect(cell(store, 'AaBb12', 'title')).toBe('=HYPERLINK("https://divar.ir/v/AaBb12", "say ""hi""")');
    expect(cell(store, 'AaBb12', 'neighbourhood')).toBe("'=IMPORTXML(\"x\")");
    expect(res.data.row.note).toBe('=1+1');
  });

  it('last write wins: no precondition on updatedAt', () => {
    const store = createMemoryStore();
    call(env(store, T2), { action: 'upsert', row: { token: 'AaBb12', note: 'newer' } });
    call(env(store, T1), { action: 'upsert', row: { token: 'AaBb12', note: 'older clock' } });
    expect(cell(store, 'AaBb12', 'note')).toBe('older clock');
  });

  it.each([
    ['no row', {}],
    ['no token', { row: { note: 'x' } }],
    ['a token with odd characters', { row: { token: 'a/b' } }],
    ['a script-only key', { row: { token: 'AaBb12', savedAt: 'x' } }],
    ['an unknown key', { row: { token: 'AaBb12', colour: 'red' } }],
    ['an object value', { row: { token: 'AaBb12', note: { a: 1 } } }],
  ])('rejects %s as a bad request, writing nothing', (_name, args) => {
    const store = createMemoryStore();
    const res = call(env(store), { action: 'upsert', ...args });
    expect(res).toMatchObject({ ok: false, error: { code: 'bad_request' } });
    expect(store.writes).toBe(0);
  });
});

describe('unsave (spec §8.1)', () => {
  it('sets removedAt and keeps the row, its Note and the renter’s columns', () => {
    const store = createMemoryStore({ main: [[...ALL_HEADERS, 'mine']] });
    call(env(store, T1), { action: 'upsert', row: { token: 'AaBb12', note: 'n', rent: 1 } });
    store.main[1]![ALL_HEADERS.length] = 'renter text';
    const res = call(env(store, T2), { action: 'unsave', token: 'AaBb12' });
    expect(res.data.row).toMatchObject({ token: 'AaBb12', note: 'n', removedAt: T2.toISOString() });
    expect(store.main).toHaveLength(2);
    expect(store.main[1]![ALL_HEADERS.length]).toBe('renter text');
    expect(cell(store, 'AaBb12', 'rent')).toBe(1);
  });

  it('is a no-op success when the token has no row', () => {
    const store = createMemoryStore({ main: [ALL_HEADERS] });
    expect(call(env(store), { action: 'unsave', token: 'Nope99' })).toEqual({ ok: true, data: { row: null } });
    expect(store.writes).toBe(0);
  });

  it('rejects a missing token', () => {
    expect(call(env(createMemoryStore()), { action: 'unsave' })).toMatchObject({
      ok: false,
      error: { code: 'bad_request' },
    });
  });
});

describe('upsert price history (spec §8.1 "Price history", §8.6)', () => {
  const SAVED = { token: 'AaBb12', deposit: 500_000_000, rent: 20_000_000, note: 'n' };

  it('a first insert records no history', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    expect(cell(store, 'AaBb12', 'prevDeposit')).toBe('');
    expect(cell(store, 'AaBb12', 'prevRent')).toBe('');
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toBe('');
  });

  it('a changed split copies the old Deposit and rent and stamps the change; the Note is untouched', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T2), { action: 'upsert', row: { token: 'AaBb12', deposit: 400_000_000, rent: 25_000_000 } });
    expect(cell(store, 'AaBb12', 'deposit')).toBe(400_000_000);
    expect(cell(store, 'AaBb12', 'prevDeposit')).toBe(500_000_000);
    expect(cell(store, 'AaBb12', 'prevRent')).toBe(20_000_000);
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toEqual(T2);
    expect(cell(store, 'AaBb12', 'note')).toBe('n');
  });

  it('an unchanged split (a Note save, a re-save) keeps the history as it was', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T1), { action: 'upsert', row: { ...SAVED, rent: 22_000_000 } });
    const before = store.writes;
    call(env(store, T2), { action: 'upsert', row: { ...SAVED, rent: 22_000_000, note: 'm' } });
    expect(store.writes).toBe(before + 1);
    expect(cell(store, 'AaBb12', 'prevRent')).toBe(20_000_000);
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toEqual(T1);
  });

  it('a row without deposit/rent keys never shifts', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T2), { action: 'upsert', row: { token: 'AaBb12', note: 'x', realMonthly: 1 } });
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toBe('');
  });

  it('keeps one level only: a second change overwrites the previous values', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T1), { action: 'upsert', row: { ...SAVED, rent: 22_000_000 } });
    call(env(store, T2), { action: 'upsert', row: { ...SAVED, rent: 24_000_000 } });
    expect(cell(store, 'AaBb12', 'prevDeposit')).toBe(500_000_000);
    expect(cell(store, 'AaBb12', 'prevRent')).toBe(22_000_000);
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toEqual(T2);
  });

  it('a sentinel appearing or disappearing is a change; sentinel text is copied as text', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T1), { action: 'upsert', row: { ...SAVED, rent: 'توافقی' } });
    expect(cell(store, 'AaBb12', 'prevRent')).toBe(20_000_000);
    call(env(store, T2), { action: 'upsert', row: { ...SAVED, rent: 21_000_000 } });
    expect(cell(store, 'AaBb12', 'prevRent')).toBe('توافقی');
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toEqual(T2);
  });

  it('the same amount as text or number is not a change', () => {
    const store = createMemoryStore({
      main: [
        [HEADERS.token, HEADERS.deposit, HEADERS.rent],
        ['AaBb12', '500000000', '20000000'],
      ],
    });
    call(env(store, T2), { action: 'upsert', row: SAVED });
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toBe('');
  });

  it('a range-end change alone records no history (split only)', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: { ...SAVED, lowEndDeposit: 100, lowEndRent: 30 } });
    call(env(store, T2), { action: 'upsert', row: { ...SAVED, lowEndDeposit: 200, lowEndRent: 25 } });
    expect(cell(store, 'AaBb12', 'priceChangedAt')).toBe('');
  });

  it('re-saving a Removed listing at a new price shifts too', () => {
    const store = createMemoryStore();
    call(env(store, T1), { action: 'upsert', row: SAVED });
    call(env(store, T1), { action: 'unsave', token: 'AaBb12' });
    call(env(store, T2), { action: 'upsert', row: { ...SAVED, deposit: 450_000_000 } });
    expect(cell(store, 'AaBb12', 'prevDeposit')).toBe(500_000_000);
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_COST_SETTINGS } from '@/src/settings/defaults';
import type { PriceInputs } from '@/src/divar/types';
import type { Outbox } from '@/src/sheet/outbox';
import { priceChange, priceChangeFor, priceChangeView } from '@/src/sheet/priceChange';
import type { SavedState } from '@/src/sheet/savedState';
import type { RowSummary } from '@/src/shared/sheetSchema';

const AT = '2026-12-20T10:00:00.000Z';
const P: PriceInputs = { deposit: 500_000_000, rent: 20_000_000, sentinel: null, convertible: false, lowEnd: null, highEnd: null };
const CONV: PriceInputs = {
  deposit: 500_000_000,
  rent: 20_000_000,
  sentinel: null,
  convertible: true,
  lowEnd: { deposit: 100_000_000, rent: 32_000_000 },
  highEnd: { deposit: 500_000_000, rent: 20_000_000 },
};
const row = (price: PriceInputs, over: Partial<RowSummary> = {}): RowSummary => ({
  token: 'AaBb12',
  note: '',
  updatedAt: AT,
  removedAt: null,
  price,
  ...over,
});
const state = (...rows: RowSummary[]): SavedState => ({ fetchedAt: AT, rows: Object.fromEntries(rows.map((r) => [r.token, r])) });
const listingWith = (price: PriceInputs) => ({ price }) as any;
const pending = (type: 'save' | 'note' | 'unsave', price: PriceInputs | null): Outbox => ({
  AaBb12: { id: 'x', type, token: 'AaBb12', inputs: price ? listingWith(price) : null, queuedAt: AT },
});

describe('priceChange (spec §8.6, exact toman)', () => {
  it('is null when nothing compared differs', () => {
    expect(priceChange(P, { ...P })).toBeNull();
    expect(priceChange(CONV, structuredClone(CONV))).toBeNull();
  });

  it.each([
    ['Deposit', { ...P, deposit: 500_000_001 }],
    ['Monthly rent', { ...P, rent: 19_000_000 }],
    ['the Convertible flag', { ...P, convertible: true }],
    ['a sentinel appearing', { ...P, rent: null, sentinel: { field: 'rent', kind: 'negotiable' } }],
  ] as [string, PriceInputs][])('flags a change in %s', (_n, current) => {
    expect(priceChange(current, P)).toMatchObject({ before: P, after: current });
  });

  it('flags a sentinel disappearing, and a sentinel changing kind or field', () => {
    const neg: PriceInputs = { ...P, rent: null, sentinel: { field: 'rent', kind: 'negotiable' } };
    expect(priceChange(P, neg)).not.toBeNull();
    expect(priceChange({ ...neg, sentinel: { field: 'rent', kind: 'swap' } }, neg)).not.toBeNull();
  });

  it('flags either range end changing, and the range appearing', () => {
    expect(priceChange({ ...CONV, lowEnd: { deposit: 100_000_000, rent: 31_000_000 } }, CONV)).toMatchObject({
      rangeChanged: true,
      splitChanged: false,
    });
    expect(priceChange({ ...CONV, highEnd: { deposit: 600_000_000, rent: 20_000_000 } }, CONV)?.rangeChanged).toBe(true);
    expect(priceChange(CONV, { ...CONV, lowEnd: null, highEnd: null })?.rangeChanged).toBe(true);
  });

  it('is null without current data or without a baseline', () => {
    expect(priceChange(null, P)).toBeNull();
    expect(priceChange(P, null)).toBeNull();
  });
});

describe('priceChangeFor (baseline: pending outbox entry, else the cache)', () => {
  const cur = { ...P, rent: 22_000_000 };

  it('flags against the cached row', () => {
    expect(priceChangeFor('AaBb12', cur, state(row(P)), {})).toMatchObject({ before: P, after: cur });
  });

  it('is cleared once the cache holds the current price (after a refresh)', () => {
    expect(priceChangeFor('AaBb12', cur, state(row(cur)), {})).toBeNull();
  });

  it('never flags the renter’s own unsent save: the pending entry is the baseline', () => {
    expect(priceChangeFor('AaBb12', cur, state(row(P)), pending('save', cur))).toBeNull();
    expect(priceChangeFor('AaBb12', cur, state(row(P)), pending('note', cur))).toBeNull();
  });

  it('flags against a pending entry whose inputs differ from the current data', () => {
    expect(priceChangeFor('AaBb12', cur, state(row(cur)), pending('save', P))).toMatchObject({ before: P });
  });

  it('never flags a Removed listing, a pending unsave, or an unsaved one', () => {
    expect(priceChangeFor('AaBb12', cur, state(row(P, { removedAt: AT })), {})).toBeNull();
    expect(priceChangeFor('AaBb12', cur, state(row(P)), pending('unsave', null))).toBeNull();
    expect(priceChangeFor('AaBb12', cur, state(), {})).toBeNull();
  });

  it('never flags a card without current data (loading, failed, Gone, Broken)', () => {
    expect(priceChangeFor('AaBb12', null, state(row(P)), {})).toBeNull();
  });
});

describe('priceChangeView (Detail block and List tooltip)', () => {
  it('shows old ← new for Deposit and rent, and the Real monthly cost delta', () => {
    const v = priceChangeView(priceChange({ ...P, rent: 22_000_000 }, P)!, DEFAULT_COST_SETTINGS);
    expect(v.lines).toEqual([
      { label: 'ودیعه', before: '۵۰۰٫۰ میلیون', after: '۵۰۰٫۰ میلیون' },
      { label: 'اجاره', before: '۲۰٫۰ میلیون', after: '۲۲٫۰ میلیون' },
    ]);
    expect(v.delta).toMatch(/^\+.* میلیون در ماه$/);
    expect(v.tooltip).toBe('ودیعه ۵۰۰٫۰ میلیون ← ۵۰۰٫۰ میلیون · اجاره ۲۰٫۰ میلیون ← ۲۲٫۰ میلیون');
  });

  it('shows a sentinel as its word and no delta', () => {
    const v = priceChangeView(priceChange({ ...P, rent: null, sentinel: { field: 'rent', kind: 'negotiable' } }, P)!, DEFAULT_COST_SETTINGS);
    expect(v.lines[1]).toEqual({ label: 'اجاره', before: '۲۰٫۰ میلیون', after: 'توافقی' });
    expect(v.delta).toBeNull();
  });

  it('adds the range line only when the range changed; a cheaper price has a minus delta', () => {
    const cur = { ...CONV, rent: 18_000_000, highEnd: { deposit: 500_000_000, rent: 18_000_000 } };
    const v = priceChangeView(priceChange(cur, CONV)!, DEFAULT_COST_SETTINGS);
    expect(v.lines.map((l) => l.label)).toEqual(['ودیعه', 'اجاره', 'بازهٔ تبدیل']);
    expect(v.delta).toMatch(/^−/);
    expect(priceChangeView(priceChange({ ...P, rent: 1 }, P)!, DEFAULT_COST_SETTINGS).lines).toHaveLength(2);
  });
});

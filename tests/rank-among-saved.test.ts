import { describe, expect, it } from 'vitest';
import { computeRealCost, type Split } from '@/src/cost/model';
import { comparisonText, MIN_OTHER_SAVED, rankAmongSaved } from '@/src/compare/rankAmongSaved';
import type { PriceInputs } from '@/src/divar/types';
import type { Outbox, OutboxEntry } from '@/src/sheet/outbox';
import type { SavedState } from '@/src/sheet/savedState';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import type { RowSummary } from '@/src/shared/sheetSchema';
import { AT, summary } from './support/saveSources';

const S = COST_SETTINGS_FALLBACK;
const M = 1_000_000;
const monthly = (split: Split) => computeRealCost(S, split).realMonthly;

/** A fixed split: Deposit 0, Monthly rent `rent` millions. */
const fixed = (rent: number): PriceInputs => ({
  deposit: 0,
  rent: rent * M,
  sentinel: null,
  convertible: false,
  lowEnd: null,
  highEnd: null,
});
const sentinel: PriceInputs = {
  deposit: 100 * M,
  rent: null,
  sentinel: { field: 'rent', kind: 'negotiable' },
  convertible: false,
  lowEnd: null,
  highEnd: null,
};
/**
 * A Convertible advertised at its high-Deposit end, with a token-rent low end that
 * costs less at the defaults (break-even ≈ 5.9%, this range converts at 2% a month).
 */
const LOW: Split = { deposit: 0, rent: 10 * M };
const HIGH: Split = { deposit: 500 * M, rent: 0 };
const convertible = (advertised: 'low' | 'high'): PriceInputs => {
  const a = advertised === 'low' ? LOW : HIGH;
  return { deposit: a.deposit, rent: a.rent, sentinel: null, convertible: true, lowEnd: LOW, highEnd: HIGH };
};

const row = (token: string, price: PriceInputs, over: Partial<RowSummary> = {}) => summary(token, { price, ...over });
const state = (...rows: RowSummary[]): SavedState => ({ fetchedAt: AT, rows: Object.fromEntries(rows.map((r) => [r.token, r])) });
const entry = (token: string, type: OutboxEntry['type'], price?: PriceInputs): OutboxEntry => ({
  id: 'x',
  type,
  token,
  inputs: price ? ({ price } as OutboxEntry['inputs']) : null,
  queuedAt: AT,
});
const box = (...entries: OutboxEntry[]): Outbox => Object.fromEntries(entries.map((e) => [e.token, e]));

/** Three plain Saved listings at 20, 30 and 40 million rent. */
const THREE = [row('a', fixed(20)), row('b', fixed(30)), row('c', fixed(40))];

const rank = (price: PriceInputs, s: SavedState, o: Outbox = {}, token = 'me') =>
  rankAmongSaved({ token, price }, s, o, S);

describe('rankAmongSaved (spec §8.7)', () => {
  it('needs at least 3 other priced Saved listings', () => {
    expect(MIN_OTHER_SAVED).toBe(3);
  });

  describe.each([
    {
      name: 'middle of the pool: rank 2 of 3, gap to the cheapest',
      price: fixed(25),
      s: state(...THREE),
      want: { rank: 2, total: 3, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'dearer than every Saved listing: rank M+1 when not saved',
      price: fixed(50),
      s: state(...THREE),
      want: { rank: 4, total: 3, cheapest: false, gap: monthly(LOW_OF(50)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'the cheapest: gap to 2nd place',
      price: fixed(10),
      s: state(...THREE),
      want: { rank: 1, total: 3, cheapest: true, gap: monthly(LOW_OF(20)) - monthly(LOW_OF(10)), converted: false },
    },
    {
      name: 'a tie with the cheapest counts as the cheapest, gap 0',
      price: fixed(20),
      s: state(...THREE),
      want: { rank: 1, total: 3, cheapest: true, gap: 0, converted: false },
    },
    {
      name: 'this Listing saved: counted in M, compared with current Divar data, not its recorded price',
      price: fixed(35),
      s: state(...THREE, row('me', fixed(5))),
      want: { rank: 3, total: 4, cheapest: false, gap: monthly(LOW_OF(35)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'this Listing Removed: not counted in M',
      price: fixed(35),
      s: state(...THREE, row('me', fixed(5), { removedAt: AT })),
      want: { rank: 3, total: 3, cheapest: false, gap: monthly(LOW_OF(35)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'this Listing pending save: counted in M',
      price: fixed(35),
      s: state(...THREE),
      o: box(entry('me', 'save', fixed(35))),
      want: { rank: 3, total: 4, cheapest: false, gap: monthly(LOW_OF(35)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'Removed listings and sentinels leave the pool',
      price: fixed(25),
      s: state(...THREE, row('gone', fixed(1), { removedAt: AT }), row('neg', sentinel)),
      want: { rank: 2, total: 3, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'a pending save counts with its own price inputs, over the cached row',
      price: fixed(25),
      s: state(...THREE, row('d', fixed(100))),
      o: box(entry('d', 'save', fixed(1))),
      want: { rank: 3, total: 4, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW_OF(1)), converted: false },
    },
    {
      name: 'a pending save with no cached row joins the pool',
      price: fixed(25),
      s: state(...THREE),
      o: box(entry('new', 'note', fixed(22))),
      want: { rank: 3, total: 4, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'a pending unsave leaves the pool',
      price: fixed(25),
      s: state(...THREE, row('d', fixed(1))),
      o: box(entry('d', 'unsave')),
      want: { rank: 2, total: 3, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW_OF(20)), converted: false },
    },
    {
      name: 'a Saved Convertible counts at its cheapest end',
      price: fixed(25),
      s: state(...THREE, row('conv', convertible('high'))),
      want: { rank: 3, total: 4, cheapest: false, gap: monthly(LOW_OF(25)) - monthly(LOW), converted: false },
    },
    {
      name: 'this Listing Convertible, cheaper converted: (با تبدیل)',
      price: convertible('high'),
      s: state(row('a', fixed(9)), row('b', fixed(30)), row('c', fixed(40))),
      want: { rank: 2, total: 3, cheapest: false, gap: monthly(LOW) - monthly(LOW_OF(9)), converted: true },
    },
    {
      name: 'this Listing Convertible, advertised at its cheapest end: no (با تبدیل)',
      price: convertible('low'),
      s: state(row('a', fixed(9)), row('b', fixed(30)), row('c', fixed(40))),
      want: { rank: 2, total: 3, cheapest: false, gap: monthly(LOW) - monthly(LOW_OF(9)), converted: false },
    },
  ])('$name', ({ price, s, o, want }) => {
    it('ranks', () => {
      const r = rank(price, s, o ?? {});
      expect(r).not.toBeNull();
      expect({ ...r!, gap: Math.round(r!.gap) }).toEqual({ ...want, gap: Math.round(want.gap) });
    });
  });

  describe.each([
    { name: 'only 2 other Saved listings', price: fixed(25), s: state(THREE[0]!, THREE[1]!) },
    {
      name: '3 Saved but one is this Listing (2 others)',
      price: fixed(25),
      s: state(THREE[0]!, THREE[1]!, row('me', fixed(25))),
    },
    {
      name: '3 others but one is Removed',
      price: fixed(25),
      s: state(THREE[0]!, THREE[1]!, row('c', fixed(40), { removedAt: AT })),
    },
    { name: '3 others but one has a sentinel', price: fixed(25), s: state(THREE[0]!, THREE[1]!, row('c', sentinel)) },
    {
      name: '3 others but one waits on an unsave',
      price: fixed(25),
      s: state(...THREE),
      o: box(entry('c', 'unsave')),
    },
    { name: 'this Listing has a sentinel', price: sentinel, s: state(...THREE) },
    { name: 'empty cache', price: fixed(25), s: state() },
  ])('hidden: $name', ({ price, s, o }) => {
    it('returns null', () => {
      expect(rank(price, s, o ?? {})).toBeNull();
    });
  });
});

describe('comparisonText (spec §8.7 line)', () => {
  it('reads `گران‌تر از همهٔ M` for an unsaved Listing dearer than every Saved one', () => {
    const r = rank(fixed(50), state(...THREE))!;
    expect(r.rank).toBe(4);
    expect(comparisonText(r)).toMatch(/^گران‌تر از همهٔ ۳ ذخیره‌شده · .+ میلیون گران‌تر از ارزان‌ترین$/);
  });

  it.each([
    [{ rank: 2, total: 12, cheapest: false, gap: 3_240_000, converted: false }, 'رتبه ۲ از ۱۲ ذخیره‌شده · ۳٫۲ میلیون گران‌تر از ارزان‌ترین'],
    [{ rank: 1, total: 4, cheapest: true, gap: 1_500_000, converted: false }, 'ارزان‌ترین از ۴ ذخیره‌شده · ۱٫۵ میلیون ارزان‌تر از دومی'],
    [
      { rank: 3, total: 5, cheapest: false, gap: 800_000, converted: true },
      'رتبه ۳ از ۵ ذخیره‌شده · ۰٫۸ میلیون گران‌تر از ارزان‌ترین (با تبدیل)',
    ],
    [{ rank: 1, total: 3, cheapest: true, gap: 0, converted: true }, 'ارزان‌ترین از ۳ ذخیره‌شده · ۰٫۰ میلیون ارزان‌تر از دومی (با تبدیل)'],
    // Not saved and dearer than every Saved listing: no `رتبه ۴ از ۳`.
    [{ rank: 4, total: 3, cheapest: false, gap: 30_000_000, converted: false }, 'گران‌تر از همهٔ ۳ ذخیره‌شده · ۳۰٫۰ میلیون گران‌تر از ارزان‌ترین'],
    [
      { rank: 6, total: 5, cheapest: false, gap: 2_000_000, converted: true },
      'گران‌تر از همهٔ ۵ ذخیره‌شده · ۲٫۰ میلیون گران‌تر از ارزان‌ترین (با تبدیل)',
    ],
    // A tie with the dearest still ranks: M of M.
    [{ rank: 3, total: 3, cheapest: false, gap: 20_000_000, converted: false }, 'رتبه ۳ از ۳ ذخیره‌شده · ۲۰٫۰ میلیون گران‌تر از ارزان‌ترین'],
  ])('%o', (r, text) => {
    expect(comparisonText(r)).toBe(text);
  });
});

function LOW_OF(rentMillions: number): Split {
  return { deposit: 0, rent: rentMillions * M };
}

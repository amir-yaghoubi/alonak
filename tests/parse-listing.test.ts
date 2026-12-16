import { describe, expect, it } from 'vitest';
import { normalizeTitle, parseListing } from '@/src/divar/parseListing';
import type { ParsedListing, ParseResult } from '@/src/divar/types';
import { loadJson } from './fixtures';

function expectListing(result: ParseResult): ParsedListing {
  if (result.status !== 'listing') throw new Error(`expected a listing, got ${JSON.stringify(result)}`);
  return result.listing;
}

/** A minimal detail body with the given LIST_DATA widgets. */
function body(widgets: unknown[], extra: Record<string, unknown> = {}) {
  return {
    category: 'apartment-rent',
    seo: { web_info: { title: 'seo title', district_persian: 'ونک' } },
    sections: [{ section_name: 'LIST_DATA', widgets }],
    ...extra,
  };
}
const row = (title: string, value?: string) => ({
  widget_type: 'UNEXPANDABLE_ROW',
  data: { title, ...(value === undefined ? {} : { value }) },
});

describe('normalizeTitle', () => {
  it.each([
    ['اجارهٔ ماهانه', 'اجاره ماهانه'],
    ['اجارۀ ماهانه', 'اجاره ماهانه'],
    ['اجاره ماهانه', 'اجاره ماهانه'],
    ['تصویر‌ها برای همین ملک است؟', 'تصویرها برای همین ملک است؟'],
    ['‏ودیعه ', 'ودیعه'],
    ['علي  آباد\n', 'علی آباد'],
    ['كمك', 'کمک'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeTitle(input)).toBe(expected);
  });
});

describe('parseListing on recorded fixtures', () => {
  it('fixed split (waicLsMj)', () => {
    const l = expectListing(parseListing(loadJson('fixed-split')));
    expect(l).toEqual<ParsedListing>({
      category: 'apartment-rent',
      title: 'اجاره آپارتمان ۸۵ متری',
      neighbourhood: 'سعادت‌آباد',
      area: { text: '۸۵', value: 85 },
      yearBuilt: { text: '۱۴۰۰', value: 1400 },
      rooms: { text: '۲', value: 2 },
      floor: { text: '۳', floor: 3, of: null },
      elevator: true,
      parking: true,
      price: {
        deposit: 500_000_000,
        rent: 20_000_000,
        sentinel: null,
        convertible: false,
        lowEnd: null,
        highEnd: null,
      },
    });
  });

  it('fixed split without elevator or parking (… ندارد)', () => {
    const l = expectListing(parseListing(loadJson('fixed-split-no-amenities')));
    expect(l.elevator).toBe(false);
    expect(l.parking).toBe(false);
    expect(l.price).toMatchObject({ deposit: 300_000_000, rent: 17_000_000, convertible: false });
    expect(l.floor).toEqual({ text: '۳', floor: 3, of: null });
  });

  it('full Deposit: رایگان rent = 0', () => {
    const l = expectListing(parseListing(loadJson('full-deposit')));
    expect(l.price).toMatchObject({ deposit: 2_100_000_000, rent: 0, sentinel: null });
  });

  it('rare shapes are kept as text with a missing numeric value', () => {
    const l = expectListing(parseListing(loadJson('rare-shapes')));
    expect(l.rooms).toEqual({ text: 'بدون اتاق', value: null });
    expect(l.floor).toEqual({ text: 'همکف', floor: null, of: null });
    expect(l.area?.value).toBeTypeOf('number');
  });

  it('optional fields missing (hand-edited) are null, not broken', () => {
    const l = expectListing(parseListing(loadJson('optional-missing-edited')));
    expect(l.area).toBeNull();
    expect(l.rooms).toBeNull();
    expect(l.yearBuilt).toBeNull();
    expect(l.floor).toBeNull();
    expect(l.price).toMatchObject({ deposit: 500_000_000, rent: 12_000_000 });
  });

  it('a non-rental Listing is reported as not-rental', () => {
    expect(parseListing(loadJson('not-rental'))).toEqual({
      status: 'not-rental',
      category: 'apartment-sell',
    });
  });
});

describe('parseListing rules', () => {
  const prices = [row('ودیعه', '‏۷۰۰,۰۰۰,۰۰۰ تومان'), row('اجارهٔ ماهانه', '‏۴۵,۰۰۰,۰۰۰ تومان')];

  it('falls back to seo.web_info.title without a TITLE section', () => {
    expect(expectListing(parseListing(body(prices))).title).toBe('seo title');
  });

  it('matches titles after normalisation', () => {
    const l = expectListing(parseListing(body([row('‏ودیعه', '۱۰۰'), row('اجارۀ  ماهانه', '۲۰')])));
    expect(l.price).toMatchObject({ deposit: 100, rent: 20 });
  });

  it('parses "X از Y" floors', () => {
    const l = expectListing(parseListing(body([...prices, row('طبقه', '۲ از ۴')])));
    expect(l.floor).toEqual({ text: '۲ از ۴', floor: 2, of: 4 });
  });

  it('keeps unusual floor totals as text', () => {
    const l = expectListing(parseListing(body([...prices, row('طبقه', '۹ از +۳۰')])));
    expect(l.floor).toEqual({ text: '۹ از +۳۰', floor: 9, of: null });
  });

  it('marks the ودیعه و اجاره row "غیر قابل تبدیل" as not convertible', () => {
    const l = expectListing(parseListing(body([...prices, row('ودیعه و اجاره', 'غیر قابل تبدیل')])));
    expect(l.price.convertible).toBe(false);
  });

  it('elevator and parking absent means ✗', () => {
    const l = expectListing(parseListing(body(prices)));
    expect(l.elevator).toBe(false);
    expect(l.parking).toBe(false);
  });

  it.each([
    ['توافقی', 'negotiable'],
    ['معاوضه', 'swap'],
    ['نامشخص', 'unspecified'],
  ] as const)('rent %s is a price sentinel', (text, kind) => {
    const l = expectListing(parseListing(body([prices[0], row('اجارهٔ ماهانه', text)])));
    expect(l.price).toMatchObject({ deposit: 700_000_000, rent: null, sentinel: { field: 'rent', kind } });
  });
});

describe('parseListing shape check → Broken', () => {
  it.each<[string, unknown]>([
    ['non-JSON text', '<html>'],
    ['null', null],
    ['no sections', { category: 'apartment-rent' }],
    ['sections not an array', { category: 'apartment-rent', sections: {} }],
    ['no LIST_DATA', { category: 'apartment-rent', sections: [{ section_name: 'TITLE', widgets: [] }] }],
    ['no price rows', body([row('طبقه', '۲')])],
    ['unparseable Deposit', body([row('ودیعه', 'بسیار'), row('اجارهٔ ماهانه', '۱۰')])],
    ['rent row missing', body([row('ودیعه', '۱۰۰')])],
  ])('%s', (_label, input) => {
    expect(parseListing(input).status).toBe('broken');
  });

  it('the 404 stub body is broken, not a Listing', () => {
    const stub = loadJson('gone-404') as { body: unknown };
    expect(parseListing(stub.body).status).toBe('broken');
  });
});

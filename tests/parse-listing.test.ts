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

  it('Convertible with RENT_SLIDER (waiwEzLy): advertised split and both range ends', () => {
    const l = expectListing(parseListing(loadJson('convertible-slider')));
    expect(l.price).toEqual({
      deposit: 400_000_000,
      rent: 25_000_000,
      sentinel: null,
      convertible: true,
      lowEnd: { deposit: 400_000_000, rent: 25_000_000 },
      highEnd: { deposit: 500_000_000, rent: 22_000_000 },
    });
    expect(l.area).toEqual({ text: '۵۵', value: 55 });
  });

  it('Convertible with a full-Deposit advertised split (wai0ISg-): absent rent means 0', () => {
    const l = expectListing(parseListing(loadJson('convertible-slider-full-deposit')));
    expect(l.price).toMatchObject({
      deposit: 24_500_000_000,
      rent: 0,
      convertible: true,
      lowEnd: { deposit: 10_000_000_000, rent: 430_000_000 },
      highEnd: { deposit: 24_500_000_000, rent: 0 },
    });
  });

  it('Convertible with the token 1,000-toman rent (waOA5Pvt) keeps it as-is', () => {
    const l = expectListing(parseListing(loadJson('convertible-slider-token-rent')));
    expect(l.price).toMatchObject({
      deposit: 17_000_000_000,
      rent: 1000,
      lowEnd: { deposit: 2_000_000_000, rent: 450_000_000 },
      highEnd: { deposit: 17_000_000_000, rent: 1000 },
    });
  });

  it('Convertible without slider data (hand-edited): only the advertised split', () => {
    const l = expectListing(parseListing(loadJson('convertible-no-slider-edited')));
    expect(l.price).toEqual({
      deposit: 400_000_000,
      rent: 25_000_000,
      sentinel: null,
      convertible: true,
      lowEnd: null,
      highEnd: null,
    });
  });

  it.each([
    ['sentinel-deposit-negotiable', 'deposit', 'negotiable'],
    ['sentinel-rent-swap-edited', 'rent', 'swap'],
    ['sentinel-rent-unspecified-edited', 'rent', 'unspecified'],
    ['sentinel-slider-negotiable-edited', 'deposit', 'negotiable'],
    ['sentinel-slider-swap-edited', 'rent', 'swap'],
    ['sentinel-slider-unspecified-edited', 'deposit', 'unspecified'],
  ] as const)('price sentinel fixture %s', (name, field, kind) => {
    const l = expectListing(parseListing(loadJson(name)));
    expect(l.price.sentinel).toEqual({ field, kind });
    expect(l.price[field]).toBeNull();
    expect(l.price.lowEnd).toBeNull();
    expect(l.price.highEnd).toBeNull();
  });

  it('the live negotiable sample (waiE7JZ5) keeps its rent', () => {
    const l = expectListing(parseListing(loadJson('sentinel-deposit-negotiable')));
    expect(l.price).toMatchObject({ deposit: null, rent: 10_000_000, convertible: false });
  });

  it('a broken response (hand-edited: price rows renamed) is Broken', () => {
    expect(parseListing(loadJson('broken-edited')).status).toBe('broken');
  });

  it('a Broken result keeps the optional fields that parsed (spec §5.4 "fields row if parsed")', () => {
    const r = parseListing(loadJson('broken-edited'));
    if (r.status !== 'broken') throw new Error(r.status);
    expect(r.fields).toBeDefined();
    expect(r.fields!.area?.value).toBeGreaterThan(0);
    expect(typeof r.fields!.elevator).toBe('boolean');
  });

  it('a shape-Broken result has no fields', () => {
    const r = parseListing({ category: 'apartment-rent', sections: [] });
    expect(r).toEqual({ status: 'broken', reason: 'no LIST_DATA section' });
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

describe('parseListing RENT_SLIDER rules', () => {
  const slider = (credit: Record<string, string>, rent: Record<string, string>) => ({
    widget_type: 'RENT_SLIDER',
    data: { credit, rent, label: 'برای تبدیل بکشید' },
  });

  it('orders the ends by Deposit', () => {
    const l = expectListing(
      parseListing(body([slider({ value: '1500000000', transformed_value: '700000000' }, { value: '30000000', transformed_value: '60000000' })])),
    );
    expect(l.price).toMatchObject({
      deposit: 1_500_000_000,
      rent: 30_000_000,
      convertible: true,
      lowEnd: { deposit: 700_000_000, rent: 60_000_000 },
      highEnd: { deposit: 1_500_000_000, rent: 30_000_000 },
    });
  });

  it('an absent transformed rent means 0', () => {
    const l = expectListing(parseListing(body([slider({ value: '2000000000', transformed_value: '4000000000' }, { value: '60000000' })])));
    expect(l.price.highEnd).toEqual({ deposit: 4_000_000_000, rent: 0 });
  });

  it('a slider without transformed values is Convertible without slider data', () => {
    const l = expectListing(parseListing(body([slider({ value: '400000000' }, { value: '25000000' })])));
    expect(l.price).toMatchObject({ deposit: 400_000_000, rent: 25_000_000, convertible: true, lowEnd: null, highEnd: null });
  });

  it('a range whose ends share a Deposit gives no range', () => {
    const l = expectListing(
      parseListing(body([slider({ value: '400000000', transformed_value: '400000000' }, { value: '25000000', transformed_value: '20000000' })])),
    );
    expect(l.price).toMatchObject({ deposit: 400_000_000, rent: 25_000_000, lowEnd: null, highEnd: null });
  });

  it.each([
    ['-1', 'negotiable'],
    ['-2', 'swap'],
    ['-3', 'unspecified'],
  ] as const)('a %s Monthly rent is a sentinel', (value, kind) => {
    const l = expectListing(parseListing(body([slider({ value: '400000000', transformed_value: '500000000' }, { value })])));
    expect(l.price).toMatchObject({ deposit: 400_000_000, rent: null, sentinel: { field: 'rent', kind }, lowEnd: null, highEnd: null });
  });

  it('a sentinel only on the other end keeps the advertised split but drops the range', () => {
    const l = expectListing(parseListing(body([slider({ value: '400000000', transformed_value: '-1' }, { value: '25000000' })])));
    expect(l.price).toMatchObject({ deposit: 400_000_000, rent: 25_000_000, sentinel: null, lowEnd: null, highEnd: null });
  });

  it('falls back to price rows when the slider does not parse', () => {
    const l = expectListing(
      parseListing(body([slider({ value: 'abc' }, {}), row('ودیعه', '۱۰۰'), row('اجارهٔ ماهانه', '۲۰')])),
    );
    expect(l.price).toMatchObject({ deposit: 100, rent: 20, convertible: true, lowEnd: null, highEnd: null });
  });

  it.each<[string, unknown[]]>([
    ['an unparseable slider and no price rows', [slider({ value: '4e8' }, { value: '25000000' })]],
    ['a slider with no values at all', [slider({}, {})]],
    ['an out-of-range negative', [slider({ value: '-7' }, { value: '25000000' })]],
    ['a slider without data', [{ widget_type: 'RENT_SLIDER' }]],
  ])('%s is Broken', (_label, widgets) => {
    expect(parseListing(body(widgets)).status).toBe('broken');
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

  it('the 429 stub body (hand-written) is broken, not a Listing', () => {
    const stub = loadJson('rate-limited-429-edited') as { status: number; body: unknown };
    expect(stub.status).toBe(429);
    expect(parseListing(stub.body).status).toBe('broken');
  });

  it('the 404 stub body is broken, not a Listing', () => {
    const stub = loadJson('gone-404') as { body: unknown };
    expect(parseListing(stub.body).status).toBe('broken');
  });
});

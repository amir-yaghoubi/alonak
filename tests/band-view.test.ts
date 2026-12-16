import { describe, expect, it } from 'vitest';
import { compareConvertible } from '@/src/cost/convertible';
import { computeRealCost } from '@/src/cost/model';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { formatMillions } from '@/src/format/persian';
import { COST_SETTINGS_FALLBACK, type StoredCostSettings } from '@/src/settings/storage';
import { bandFigures, divarFields } from '@/src/ui/bandView';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const S = COST_SETTINGS_FALLBACK;

describe('bandFigures (spec §5.2)', () => {
  it('headline and per-m² for a fixed split', () => {
    const l = listing('fixed-split');
    const c = computeRealCost(S, { deposit: l.price.deposit!, rent: l.price.rent! });
    const f = bandFigures(l, S);
    expect(f).toMatchObject({
      kind: 'figures',
      headline: formatMillions(c.realMonthly),
      perM2: formatMillions(c.realMonthly / 85),
      hint: null,
    });
  });

  it('hides per-m² when the area is missing', () => {
    expect(bandFigures(listing('optional-missing-edited'), S)).toMatchObject({ kind: 'figures', perM2: null });
  });

  it('the convertible hint follows compareConvertible.cheaperWhenConverted', () => {
    const l = listing('convertible-slider');
    const variants: StoredCostSettings[] = [
      S,
      { ...S, dollarRate6m: S.dollarRateNow, dollarRate12m: S.dollarRateNow },
      { ...S, dollarRate6m: S.dollarRateNow * 3, dollarRate12m: S.dollarRateNow * 6 },
    ];
    const seen = new Set<boolean>();
    for (const s of variants) {
      const c = compareConvertible(
        s,
        { deposit: l.price.deposit!, rent: l.price.rent! },
        { lowEnd: l.price.lowEnd!, highEnd: l.price.highEnd! },
      );
      seen.add(c.cheaperWhenConverted);
      const f = bandFigures(l, s);
      expect(f.kind === 'figures' && f.hint).toBe(
        c.cheaperWhenConverted ? `با تبدیل: ${formatMillions(c.cheapestCost.realMonthly)}` : null,
      );
    }
    expect(seen).toEqual(new Set([true, false]));
  });

  it('a price sentinel shows — and the reason, with the fields row', () => {
    const f = bandFigures(listing('sentinel-deposit-negotiable'), S);
    expect(f).toMatchObject({ kind: 'sentinel', reason: 'ودیعه توافقی' });
    expect(f.fields.length).toBeGreaterThan(0);
  });
});

describe('divarFields (spec §5.2 line 2)', () => {
  it('lists area, rooms, year, floor, elevator and parking in order', () => {
    expect(divarFields(listing('fixed-split'))).toEqual([
      { text: '۸۵ م²' },
      { text: '۲ اتاق' },
      { text: 'ساخت ۱۴۰۰' },
      { text: 'طبقه ۳' },
      { text: 'آسانسور', mark: true },
      { text: 'پارکینگ', mark: true },
    ]);
  });

  it('leaves missing fields out; amenities are always shown', () => {
    expect(divarFields(listing('optional-missing-edited'))).toEqual([
      { text: 'آسانسور', mark: false },
      { text: 'پارکینگ', mark: false },
    ]);
  });

  it('keeps rare shapes as Divar wrote them', () => {
    const f = divarFields(listing('rare-shapes')).map((x) => x.text);
    expect(f).toContain('بدون اتاق');
    expect(f).toContain('طبقه همکف');
  });
});

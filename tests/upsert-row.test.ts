import { describe, expect, it } from 'vitest';
import { compareConvertible } from '@/src/cost/convertible';
import { computeRealCost } from '@/src/cost/model';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import { costFigures, upsertRow } from '@/src/sheet/upsertRow';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const S = COST_SETTINGS_FALLBACK;

describe('costFigures (figures computed when sent)', () => {
  it('fixed split: cost keys in whole toman, no range, per-m² from the area', () => {
    const l = listing('fixed-split');
    const c = computeRealCost(S, { deposit: l.price.deposit!, rent: l.price.rent! });
    expect(costFigures(l.price, 85, S)).toEqual({
      realMonthly: Math.round(c.realMonthly),
      realTotal: Math.round(c.realCost),
      realRent: Math.round(c.realRent),
      commission: Math.round(c.commission),
      depositErosion: Math.round(c.depositErosion),
      realMonthlyPerM2: Math.round(c.realMonthly / 85),
      cheapestEndMonthly: null,
    });
  });

  it('empties per-m² without an area', () => {
    expect(costFigures(listing('fixed-split').price, null, S).realMonthlyPerM2).toBeNull();
  });

  it('a Convertible Listing with slider data adds its cheapest end', () => {
    const l = listing('convertible-slider');
    const { deposit, rent, lowEnd, highEnd } = l.price;
    const cmp = compareConvertible(S, { deposit: deposit!, rent: rent! }, { lowEnd: lowEnd!, highEnd: highEnd! });
    expect(costFigures(l.price, null, S).cheapestEndMonthly).toBe(Math.round(cmp.cheapestCost.realMonthly));
  });

  it('a sentinel empties every cost cell', () => {
    const f = costFigures(listing('sentinel-deposit-negotiable').price, 85, S);
    expect(Object.values(f).every((v) => v === null)).toBe(true);
  });

  it('follows the Cost settings it is given', () => {
    const l = listing('fixed-split');
    const a = costFigures(l.price, null, S).realMonthly!;
    const b = costFigures(l.price, null, { ...S, dollarRate12m: S.dollarRate12m * 2 }).realMonthly!;
    expect(b).not.toBe(a);
  });
});

describe('upsertRow (spec §8.2)', () => {
  it('carries every parsed key, the figures, and no Note unless given', () => {
    const l = listing('fixed-split');
    const row = upsertRow('AaBb12', l, S);
    expect(row).toMatchObject({
      token: 'AaBb12',
      title: l.title,
      deposit: l.price.deposit,
      rent: l.price.rent,
      area: 85,
      elevator: l.elevator,
      parking: l.parking,
      convertible: false,
      conversionRate: null,
      lowEndDeposit: null,
      highEndRent: null,
    });
    expect(row.realMonthly).toBeGreaterThan(0);
    expect('note' in row).toBe(false);
    expect(upsertRow('AaBb12', l, S, '').note).toBe('');
  });

  it('leaves a missing optional field out, so its recorded cell is kept', () => {
    const l = listing('optional-missing-edited');
    const row = upsertRow('AaBb12', l, S);
    for (const key of ['area', 'yearBuilt', 'rooms', 'floor', 'neighbourhood'] as const) {
      if (l[key] === null) expect(key in row).toBe(false);
    }
  });

  it('stores a sentinel as its text in the field that carries it', () => {
    const l = listing('sentinel-deposit-negotiable');
    const row = upsertRow('AaBb12', l, S);
    expect(row.deposit).toBe('توافقی');
    expect(row.realMonthly).toBeNull();
  });

  it('records both Conversion range ends and the Conversion rate in % per month', () => {
    const l = listing('convertible-slider');
    const row = upsertRow('AaBb12', l, S);
    expect(row).toMatchObject({
      convertible: true,
      lowEndDeposit: l.price.lowEnd!.deposit,
      lowEndRent: l.price.lowEnd!.rent,
      highEndDeposit: l.price.highEnd!.deposit,
      highEndRent: l.price.highEnd!.rent,
    });
    expect(typeof row.conversionRate).toBe('number');
  });
});

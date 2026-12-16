import { describe, expect, it } from 'vitest';
import { breakEvenRate, compareConvertible, conversionRate } from '@/src/cost/convertible';
import { computeRealCost, type CostSettings, type Split } from '@/src/cost/model';
import { DEFAULT_COST_SETTINGS } from '@/src/settings/defaults';

const M = 1_000_000;
const defaults: CostSettings = DEFAULT_COST_SETTINGS;

/** waiwEzLy: advertised 400M / 25M, other end 500M / 22M (3.00% per month). */
const adv: Split = { deposit: 400 * M, rent: 25 * M };
const hi: Split = { deposit: 500 * M, rent: 22 * M };

describe('breakEvenRate (spec §3.4)', () => {
  it('is ≈ 5.9% per month at the defaults', () => {
    // 0.517 / 8.81, computed independently in Python: 0.0587207…
    expect(breakEvenRate(defaults)).toBeCloseTo(0.05872, 5);
  });

  it('is the ratio of cost per toman of Deposit to cost per toman of Monthly rent', () => {
    const s = { ...defaults, leaseTermMonths: 24 };
    const perDeposit = computeRealCost(s, { deposit: 1, rent: 0 }).realCost;
    const perRent = computeRealCost(s, { deposit: 0, rent: 1 }).realCost;
    expect(breakEvenRate(s)).toBeCloseTo(perDeposit / perRent, 12);
  });

  it('is zero with a flat Dollar rate scenario and no Deposit Commission', () => {
    const flat = { ...defaults, dollarRateNow: 3e5, dollarRate6m: 3e5, dollarRate12m: 3e5, depositCommissionRate: 0 };
    expect(breakEvenRate(flat)).toBeCloseTo(0, 12);
  });
});

describe('conversionRate', () => {
  it.each<[string, Split, Split, number]>([
    ['waiwEzLy 400M→500M, 25M→22M', { deposit: 400 * M, rent: 25 * M }, { deposit: 500 * M, rent: 22 * M }, 0.03],
    ['wai0IaX- 2B→4B, 60M→0', { deposit: 2000 * M, rent: 60 * M }, { deposit: 4000 * M, rent: 0 }, 0.03],
    ['waaQ456c 1.5B→700M, 30M→60M', { deposit: 1500 * M, rent: 30 * M }, { deposit: 700 * M, rent: 60 * M }, 0.0375],
  ])('%s', (_label, a, b, rate) => {
    expect(conversionRate(a, b)).toBeCloseTo(rate, 10);
    // Symmetric: the slope does not depend on which end is advertised.
    expect(conversionRate(b, a)).toBeCloseTo(rate, 10);
  });

  it('is null when both ends have the same Deposit', () => {
    expect(conversionRate(adv, { deposit: adv.deposit, rent: 1 })).toBeNull();
  });
});

describe('compareConvertible', () => {
  it('costs the three points', () => {
    const c = compareConvertible(defaults, adv, { lowEnd: adv, highEnd: hi });
    expect(c.advertised).toEqual(computeRealCost(defaults, adv));
    expect(c.lowEnd).toEqual(computeRealCost(defaults, adv));
    expect(c.highEnd).toEqual(computeRealCost(defaults, hi));
  });

  it('marks the low-Deposit end cheapest for a 3%/month Listing at the defaults', () => {
    const c = compareConvertible(defaults, hi, { lowEnd: adv, highEnd: hi });
    expect(c.cheapest).toBe('low');
    expect(c.cheapestCost.realMonthly).toBeCloseTo(35.587 * M, -3);
    expect(c.conversionRate).toBeCloseTo(0.03, 10);
    expect(c.breakEvenRate).toBeCloseTo(0.05872, 5);
    // 35.6M vs 37.7M: more than 1% cheaper.
    expect(c.cheaperWhenConverted).toBe(true);
  });

  it('marks the high-Deposit end cheapest when the rate is above break-even', () => {
    const low = { deposit: 400 * M, rent: 25 * M };
    const high = { deposit: 500 * M, rent: 25 * M - 0.08 * 100 * M };
    const c = compareConvertible(defaults, low, { lowEnd: low, highEnd: high });
    expect(c.conversionRate).toBeCloseTo(0.08, 10);
    expect(c.cheapest).toBe('high');
    expect(c.cheaperWhenConverted).toBe(true);
  });

  it('gives no hint when the advertised split is already the cheapest end', () => {
    const c = compareConvertible(defaults, adv, { lowEnd: adv, highEnd: hi });
    expect(c.cheapest).toBe('low');
    expect(c.cheaperWhenConverted).toBe(false);
  });

  it('needs the cheapest end to be at least 1% below the advertised split', () => {
    // Pick a rate a little under break-even so the ends differ by about 0.5%.
    const be = breakEvenRate(defaults);
    const low = { deposit: 400 * M, rent: 25 * M };
    const close = (rate: number) => ({ deposit: 500 * M, rent: 25 * M - rate * 100 * M });
    const near = compareConvertible(defaults, close(be * 0.95), { lowEnd: low, highEnd: close(be * 0.95) });
    const gap = 1 - near.cheapestCost.realMonthly / near.advertised.realMonthly;
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(0.01);
    expect(near.cheaperWhenConverted).toBe(false);

    const far = compareConvertible(defaults, close(be * 0.5), { lowEnd: low, highEnd: close(be * 0.5) });
    expect(1 - far.cheapestCost.realMonthly / far.advertised.realMonthly).toBeGreaterThanOrEqual(0.01);
    expect(far.cheaperWhenConverted).toBe(true);
  });

  it('gives no hint when the ends cost the same (rate = break-even)', () => {
    const be = breakEvenRate(defaults);
    const low = { deposit: 400 * M, rent: 25 * M };
    const high = { deposit: 500 * M, rent: 25 * M - be * 100 * M };
    const c = compareConvertible(defaults, high, { lowEnd: low, highEnd: high });
    expect(c.lowEnd.realCost).toBeCloseTo(c.highEnd.realCost, 0);
    expect(c.cheaperWhenConverted).toBe(false);
  });

  it('keeps the token 1,000-toman rent as-is', () => {
    const advertised = { deposit: 17_000 * M, rent: 1000 };
    const other = { deposit: 2000 * M, rent: 450 * M };
    const c = compareConvertible(defaults, advertised, { lowEnd: other, highEnd: advertised });
    expect(c.advertised).toEqual(computeRealCost(defaults, advertised));
    expect(c.cheapest).toBe('low');
    expect(c.cheaperWhenConverted).toBe(true);
  });
});

describe('Convertible properties (spec §3.6)', () => {
  const settings: CostSettings[] = [
    defaults,
    { ...defaults, leaseTermMonths: 1 },
    { ...defaults, leaseTermMonths: 36 },
    { ...defaults, dollarRateNow: 600_000, dollarRate6m: 450_000, dollarRate12m: 300_000 },
    { ...defaults, depositCommissionRate: 0, rentCommissionRate: 0, vatRate: 0 },
  ];
  const ranges: [Split, Split][] = [
    [{ deposit: 400 * M, rent: 25 * M }, { deposit: 500 * M, rent: 22 * M }],
    [{ deposit: 2000 * M, rent: 60 * M }, { deposit: 4000 * M, rent: 0 }],
    [{ deposit: 2000 * M, rent: 450 * M }, { deposit: 17_000 * M, rent: 1000 }],
    [{ deposit: 700 * M, rent: 60 * M }, { deposit: 1500 * M, rent: 30 * M }],
  ];
  const lerp = (a: Split, b: Split, t: number): Split => ({
    deposit: a.deposit + (b.deposit - a.deposit) * t,
    rent: a.rent + (b.rent - a.rent) * t,
  });

  it('Real cost is linear along the Conversion range', () => {
    for (const s of settings) {
      for (const [a, b] of ranges) {
        const ca = computeRealCost(s, a).realCost;
        const cb = computeRealCost(s, b).realCost;
        for (const t of [0.1, 0.25, 0.5, 0.9]) {
          const ct = computeRealCost(s, lerp(a, b, t)).realCost;
          expect(ct).toBeCloseTo(ca + (cb - ca) * t, -1);
        }
      }
    }
  });

  it('the cheapest end is ≤ the advertised split and ≤ the other end', () => {
    for (const s of settings) {
      for (const [a, b] of ranges) {
        for (const advertised of [a, b, lerp(a, b, 0.3)]) {
          const c = compareConvertible(s, advertised, { lowEnd: a, highEnd: b });
          const cheapest = c.cheapestCost.realCost;
          expect(cheapest).toBeLessThanOrEqual(c.advertised.realCost + 1e-6);
          expect(cheapest).toBeLessThanOrEqual(c.lowEnd.realCost + 1e-6);
          expect(cheapest).toBeLessThanOrEqual(c.highEnd.realCost + 1e-6);
        }
      }
    }
  });
});

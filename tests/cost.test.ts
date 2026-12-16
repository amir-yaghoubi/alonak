import { describe, expect, it } from 'vitest';
import { computeRealCost, dollarRate, type CostSettings } from '@/src/cost/model';
import { DEFAULT_COST_SETTINGS } from '@/src/settings/defaults';

const M = 1_000_000;
const defaults: CostSettings = DEFAULT_COST_SETTINGS;

/** Round to 0.1M, the precision the card shows. */
const inMillions = (toman: number) => Math.round(toman / 100_000) / 10;

describe('dollarRate (piecewise geometric, spec §3.2)', () => {
  it('hits the three scenario points', () => {
    expect(dollarRate(defaults, 0)).toBeCloseTo(293_000, 6);
    expect(dollarRate(defaults, 6)).toBeCloseTo(450_000, 6);
    expect(dollarRate(defaults, 12)).toBeCloseTo(600_000, 6);
  });

  it('is geometric inside each half', () => {
    const r3 = dollarRate(defaults, 3);
    expect(r3).toBeCloseTo(Math.sqrt(293_000 * 450_000), 6);
    const r9 = dollarRate(defaults, 9);
    expect(r9).toBeCloseTo(Math.sqrt(450_000 * 600_000), 6);
  });

  it('keeps the 6→12 monthly growth past 12 months', () => {
    expect(dollarRate(defaults, 18)).toBeCloseTo((600_000 * 600_000) / 450_000, 4);
  });

  it('allows falling rates', () => {
    const falling = { ...defaults, dollarRateNow: 600_000, dollarRate6m: 450_000, dollarRate12m: 300_000 };
    expect(dollarRate(falling, 12)).toBeCloseTo(300_000, 6);
    expect(dollarRate(falling, 3)).toBeLessThan(600_000);
  });
});

describe('computeRealCost golden cases (spec §3.3, research/reference-sheet.md)', () => {
  it('D = 700M, R = 45M at defaults gives 63.2M/month', () => {
    const c = computeRealCost(defaults, { deposit: 700 * M, rent: 45 * M });
    expect(inMillions(c.realRent)).toBe(384.0);
    // The reference sheet's Commission (16.2M) is unchanged by the model.
    expect(inMillions(c.commission)).toBe(16.2);
    // The reference sheet's erosion is 358M; same formula at T = 12.
    expect(inMillions(c.depositErosion)).toBe(358.2);
    // The reference sheet's 914M becomes 758.3M because rent is deflated.
    expect(inMillions(c.realCost)).toBe(758.3);
    expect(inMillions(c.realMonthly)).toBe(63.2);
    expect(Math.round(c.realMonthlyDollars)).toBe(216);
  });

  it.each([
    // deposit, rent, realMonthly (M); expected values computed independently in Python
    [300 * M, 17 * M, 25.4],
    [1500 * M, 50 * M, 101.3],
    [2100 * M, 0, 90.5],
  ])('D = %d, R = %d', (deposit, rent, monthly) => {
    const c = computeRealCost(defaults, { deposit, rent });
    expect(inMillions(c.realMonthly)).toBe(monthly);
  });

  it('full Deposit (rent 0) has only Deposit Commission and erosion', () => {
    const c = computeRealCost(defaults, { deposit: 1000 * M, rent: 0 });
    expect(c.realRent).toBe(0);
    expect(c.commission).toBeCloseTo(1000 * M * 0.005 * 1.1, 6);
  });

  it('T = 1: rent is not deflated in month 0', () => {
    const c = computeRealCost({ ...defaults, leaseTermMonths: 1 }, { deposit: 0, rent: 10 * M });
    expect(c.realRent).toBeCloseTo(10 * M, 6);
    expect(c.realMonthly).toBeCloseTo(c.realCost, 6);
  });
});

describe('computeRealCost properties (spec §3.6)', () => {
  it('zero Commission rates give zero Commission', () => {
    const s = { ...defaults, depositCommissionRate: 0, rentCommissionRate: 0 };
    for (const [deposit, rent] of [[700 * M, 45 * M], [0, 10 * M], [5000 * M, 0]] as const) {
      expect(computeRealCost(s, { deposit, rent }).commission).toBe(0);
    }
  });

  it('a flat Dollar rate scenario gives zero Deposit erosion and undeflated rent', () => {
    const flat = { ...defaults, dollarRateNow: 300_000, dollarRate6m: 300_000, dollarRate12m: 300_000 };
    for (const T of [1, 6, 12, 24, 36]) {
      const c = computeRealCost({ ...flat, leaseTermMonths: T }, { deposit: 700 * M, rent: 45 * M });
      expect(c.depositErosion).toBeCloseTo(0, 6);
      expect(c.realRent).toBeCloseTo(45 * M * T, 3);
    }
  });

  it('is linear in Deposit and Monthly rent', () => {
    const a = computeRealCost(defaults, { deposit: 400 * M, rent: 25 * M });
    const b = computeRealCost(defaults, { deposit: 500 * M, rent: 22 * M });
    const mid = computeRealCost(defaults, { deposit: 450 * M, rent: 23.5 * M });
    expect(mid.realCost).toBeCloseTo((a.realCost + b.realCost) / 2, 3);
  });

  it('derives the headline outputs from Real cost', () => {
    const c = computeRealCost(defaults, { deposit: 700 * M, rent: 45 * M });
    expect(c.realCost).toBeCloseTo(c.realRent + c.commission + c.depositErosion, 6);
    expect(c.realMonthly).toBeCloseTo(c.realCost / 12, 6);
    expect(c.realMonthlyDollars).toBeCloseTo(c.realMonthly / 293_000, 9);
  });
});

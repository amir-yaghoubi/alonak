/**
 * Convertible comparison (spec §3.4). Pure: no DOM, no browser APIs.
 *
 * Real cost is linear in Deposit and Monthly rent and a Conversion range is a line,
 * so the cheapest split is always one of the two ends.
 */
import { computeRealCost, dollarRate, rentDeflationSum, type CostSettings, type RealCost, type Split } from './model';

/** The two ends of a Listing's Conversion range, ordered by Deposit. */
export interface ConversionRange {
  lowEnd: Split;
  highEnd: Split;
}

export interface ConvertibleComparison {
  advertised: RealCost;
  lowEnd: RealCost;
  highEnd: RealCost;
  /** The cheaper end; the low-Deposit end on a tie. */
  cheapest: 'low' | 'high';
  cheapestCost: RealCost;
  /** The Listing's Conversion rate as a fraction per month (0.03 = 3%); null for a degenerate range. */
  conversionRate: number | null;
  /** The renter's break-even Conversion rate as a fraction per month. */
  breakEvenRate: number;
  /** The cheapest end's Real monthly cost is at least 1% below the advertised split's. */
  cheaperWhenConverted: boolean;
}

/** The share of Real monthly cost the cheapest end must save to count as "cheaper when converted". */
export const CHEAPER_WHEN_CONVERTED_MARGIN = 0.01;

/**
 * Conversion rate: the Monthly rent change per toman of Deposit along the range,
 * `(rent_t − rent_v) / (credit_v − credit_t)`. Symmetric in its arguments.
 */
export function conversionRate(a: Split, b: Split): number | null {
  if (a.deposit === b.deposit) return null;
  return (b.rent - a.rent) / (a.deposit - b.deposit);
}

/** Real cost of one toman of Deposit over the Lease term (erosion + Commission). */
function costPerTomanOfDeposit(s: CostSettings): number {
  return 1 - s.dollarRateNow / dollarRate(s, s.leaseTermMonths) + s.commissionConversionRate * s.commissionShare * (1 + s.vatRate);
}

/** Real cost of one toman of Monthly rent over the Lease term (deflated rent + Commission). */
function costPerTomanOfMonthlyRent(s: CostSettings): number {
  return rentDeflationSum(s) + s.commissionShare * (1 + s.vatRate);
}

/**
 * The Conversion rate at which both ends cost the same. Above it the high-Deposit
 * end is cheaper; below it the low-Deposit end is (≈ 5.9% per month at the defaults).
 */
export function breakEvenRate(s: CostSettings): number {
  return costPerTomanOfDeposit(s) / costPerTomanOfMonthlyRent(s);
}

/** Cost the advertised split and both Conversion range ends, and pick the cheapest end. */
export function compareConvertible(
  s: CostSettings,
  advertised: Split,
  range: ConversionRange,
): ConvertibleComparison {
  const adv = computeRealCost(s, advertised);
  const lowEnd = computeRealCost(s, range.lowEnd);
  const highEnd = computeRealCost(s, range.highEnd);
  const cheapest = highEnd.realCost < lowEnd.realCost ? 'high' : 'low';
  const cheapestCost = cheapest === 'high' ? highEnd : lowEnd;
  return {
    advertised: adv,
    lowEnd,
    highEnd,
    cheapest,
    cheapestCost,
    conversionRate: conversionRate(range.lowEnd, range.highEnd),
    breakEvenRate: breakEvenRate(s),
    cheaperWhenConverted: cheapestCost.realMonthly <= adv.realMonthly * (1 - CHEAPER_WHEN_CONVERTED_MARGIN),
  };
}

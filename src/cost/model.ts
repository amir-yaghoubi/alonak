/**
 * Real cost model (spec §3.2–3.3). Pure: no DOM, no browser APIs.
 * All amounts are in toman; results are in Today's toman.
 */

/** The cost-model inputs of the Cost settings (spec §3.1). Rates are fractions (0.005 = 0.5%). */
export interface CostSettings {
  /** Lease term T in months, integer 1–36. */
  leaseTermMonths: number;
  /** Dollar rate now r0, toman per dollar. */
  dollarRateNow: number;
  /** Dollar rate in 6 months r6. */
  dollarRate6m: number;
  /** Dollar rate in 12 months r12. */
  dollarRate12m: number;
  /** Renter's Commission share, as a fraction of the Deposit. */
  depositCommissionRate: number;
  /** Renter's Commission share, as a fraction of one Monthly rent. */
  rentCommissionRate: number;
  /** VAT on the Commission, as a fraction. */
  vatRate: number;
}

/** A Deposit / Monthly rent pair, in toman. */
export interface Split {
  deposit: number;
  rent: number;
}

export interface RealCost {
  /** Σ Monthly rent deflated to Today's toman over T months. */
  realRent: number;
  /** Paid at month 0, not deflated. */
  commission: number;
  /** Purchasing power the Deposit loses by month T. */
  depositErosion: number;
  /** Real cost over the Lease term. */
  realCost: number;
  /** Real monthly cost: the headline. */
  realMonthly: number;
  /** Real monthly cost in today's dollars. */
  realMonthlyDollars: number;
}

/** Dollar rate for month m, piecewise geometric through r0, r6, r12 (spec §3.2). */
export function dollarRate(s: CostSettings, month: number): number {
  if (month <= 6) {
    return s.dollarRateNow * Math.pow(s.dollarRate6m / s.dollarRateNow, month / 6);
  }
  return s.dollarRate6m * Math.pow(s.dollarRate12m / s.dollarRate6m, (month - 6) / 6);
}

/** Σ_{k=0}^{T−1} r0 / rate(k): how many Today's toman one toman of monthly rent costs over T. */
export function rentDeflationSum(s: CostSettings): number {
  let sum = 0;
  for (let k = 0; k < s.leaseTermMonths; k++) sum += s.dollarRateNow / dollarRate(s, k);
  return sum;
}

/** Real cost of one Deposit / Monthly rent split (spec §3.3). */
export function computeRealCost(s: CostSettings, split: Split): RealCost {
  const T = s.leaseTermMonths;
  const realRent = split.rent * rentDeflationSum(s);
  const commission =
    (split.deposit * s.depositCommissionRate + split.rent * s.rentCommissionRate) * (1 + s.vatRate);
  const depositErosion = split.deposit * (1 - s.dollarRateNow / dollarRate(s, T));
  const realCost = realRent + commission + depositErosion;
  const realMonthly = realCost / T;
  return {
    realRent,
    commission,
    depositErosion,
    realCost,
    realMonthly,
    realMonthlyDollars: realMonthly / s.dollarRateNow,
  };
}

/** Real monthly cost per m², or null when the area is unknown. */
export function perSquareMetre(realMonthly: number, area: number | null): number | null {
  return area && area > 0 ? realMonthly / area : null;
}

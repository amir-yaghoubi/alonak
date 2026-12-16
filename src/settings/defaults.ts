import type { CostSettings } from '@/src/cost/model';

/** Hardcoded Cost settings defaults (spec §3.1). */
export const DEFAULT_COST_SETTINGS: CostSettings = {
  leaseTermMonths: 12,
  dollarRateNow: 293_000,
  dollarRate6m: 450_000,
  dollarRate12m: 600_000,
  depositCommissionRate: 0.005,
  rentCommissionRate: 0.25,
  vatRate: 0.1,
};

/** The date the default dollar figures were set (ISO). Reset-to-defaults stamps this. */
export const DEFAULTS_DATE = '2026-12-16T00:00:00.000Z';

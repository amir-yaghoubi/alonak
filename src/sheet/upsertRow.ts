/**
 * The `upsert` row for a Listing (spec §8.2). Figures are computed here, when the
 * write is sent, from the Cost settings current at that moment (spec §8.5), so a
 * queued write never carries stale figures. Pure: no browser APIs.
 */
import { compareConvertible, conversionRate } from '@/src/cost/convertible';
import { computeRealCost, perSquareMetre, type CostSettings } from '@/src/cost/model';
import type { OptionalField, ParsedListing, PriceInputs } from '@/src/divar/types';
import { SENTINEL_TEXT, type UpsertRow } from '@/src/shared/sheetSchema';

/** The cost columns `upsert` and `recomputeAll` write; null empties the cell. */
export interface CostFigures {
  realMonthly: number | null;
  realTotal: number | null;
  realRent: number | null;
  commission: number | null;
  depositErosion: number | null;
  realMonthlyPerM2: number | null;
  /** The cheapest Conversion range end's Real monthly cost; null without slider data. */
  cheapestEndMonthly: number | null;
}

const EMPTY_FIGURES: CostFigures = {
  realMonthly: null,
  realTotal: null,
  realRent: null,
  commission: null,
  depositErosion: null,
  realMonthlyPerM2: null,
  cheapestEndMonthly: null,
};

/**
 * Cost columns from recorded price inputs, in whole toman. A sentinel leaves them
 * empty (spec §8.2). Slice 08's `recomputeAll` reuses this with `savedState` prices.
 */
export function costFigures(price: PriceInputs, area: number | null, s: CostSettings): CostFigures {
  const { deposit, rent, lowEnd, highEnd } = price;
  if (deposit === null || rent === null || price.sentinel) return { ...EMPTY_FIGURES };
  const c = computeRealCost(s, { deposit, rent });
  const perM2 = perSquareMetre(c.realMonthly, area);
  const cheapest = lowEnd && highEnd ? compareConvertible(s, { deposit, rent }, { lowEnd, highEnd }).cheapestCost : null;
  return {
    realMonthly: Math.round(c.realMonthly),
    realTotal: Math.round(c.realCost),
    realRent: Math.round(c.realRent),
    commission: Math.round(c.commission),
    depositErosion: Math.round(c.depositErosion),
    realMonthlyPerM2: perM2 === null ? null : Math.round(perM2),
    cheapestEndMonthly: cheapest ? Math.round(cheapest.realMonthly) : null,
  };
}

function priceCell(price: PriceInputs, field: 'deposit' | 'rent'): string | number | null {
  if (price.sentinel?.field === field) return SENTINEL_TEXT[price.sentinel.kind];
  return price[field];
}

/** The number when Divar gave one, else its display text (`بدون اتاق`). */
function optional(f: OptionalField): string | number {
  return f.value ?? f.text;
}

/**
 * Every parsed key, the figures, and the Note only when given (a save leaves the
 * Note cell alone). A missing optional field is left out, so a Divar parse gap
 * never erases a recorded value (spec §8.1).
 */
export function upsertRow(token: string, l: ParsedListing, s: CostSettings, note?: string): UpsertRow {
  const { price } = l;
  const range = price.lowEnd && price.highEnd ? { low: price.lowEnd, high: price.highEnd } : null;
  const rate = range ? conversionRate(range.low, range.high) : null;
  const row: UpsertRow = {
    token,
    title: l.title,
    deposit: priceCell(price, 'deposit'),
    rent: priceCell(price, 'rent'),
    elevator: l.elevator,
    parking: l.parking,
    ...costFigures(price, l.area?.value ?? null, s),
    convertible: price.convertible,
    conversionRate: rate === null ? null : Math.round(rate * 100 * 100) / 100,
    lowEndDeposit: range?.low.deposit ?? null,
    lowEndRent: range?.low.rent ?? null,
    highEndDeposit: range?.high.deposit ?? null,
    highEndRent: range?.high.rent ?? null,
  };
  if (l.neighbourhood !== null) row.neighbourhood = l.neighbourhood;
  if (l.area) row.area = optional(l.area);
  if (l.rooms) row.rooms = optional(l.rooms);
  if (l.yearBuilt) row.yearBuilt = optional(l.yearBuilt);
  if (l.floor) row.floor = l.floor.text;
  if (note !== undefined) row.note = note;
  return row;
}

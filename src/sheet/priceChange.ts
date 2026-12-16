/**
 * Price change (spec §8.6, CONTEXT.md "Price change"): a Saved listing whose
 * current Divar price inputs differ from its baseline. Pure: the Detail block and
 * the List chip read it through `SaveControl.priceChange`.
 */
import { computeRealCost, type CostSettings, type Split } from '@/src/cost/model';
import type { PriceInputs, PriceSentinel } from '@/src/divar/types';
import { formatMillions } from '@/src/format/persian';
import { SENTINEL_TEXT } from '@/src/shared/sheetSchema';
import { baselinePrice, savedView, type Outbox } from './outbox';
import type { SavedState } from './savedState';

export interface PriceChange {
  /** The baseline: what the sheet holds, or what the renter's pending write will put there. */
  before: PriceInputs;
  /** The current Divar data. */
  after: PriceInputs;
  /** The advertised split or the sentinel differs. */
  splitChanged: boolean;
  /** Either Conversion range end differs (appearing or disappearing included). */
  rangeChanged: boolean;
}

const sameSplit = (a: Split | null, b: Split | null) =>
  a === null || b === null ? a === b : a.deposit === b.deposit && a.rent === b.rent;

const sameSentinel = (a: PriceSentinel | null, b: PriceSentinel | null) =>
  a === null || b === null ? a === b : a.field === b.field && a.kind === b.kind;

/**
 * Compare in exact toman (spec §8.6): the advertised split, both range ends, the
 * Convertible flag and the sentinel. null when nothing differs, or when either
 * side is missing.
 */
export function priceChange(current: PriceInputs | null, baseline: PriceInputs | null): PriceChange | null {
  if (!current || !baseline) return null;
  const splitChanged =
    current.deposit !== baseline.deposit || current.rent !== baseline.rent || !sameSentinel(current.sentinel, baseline.sentinel);
  const rangeChanged = !sameSplit(current.lowEnd, baseline.lowEnd) || !sameSplit(current.highEnd, baseline.highEnd);
  if (!splitChanged && !rangeChanged && current.convertible === baseline.convertible) return null;
  return { before: baseline, after: current, splitChanged, rangeChanged };
}

/**
 * A card's Price change: only for a Saved listing (never Removed, never a pending
 * unsave) with current data. The baseline is the pending outbox entry, else the
 * cached row, so the renter's own unsent save is never flagged. Callers pass null
 * for Broken, Gone, loading and failed cards.
 */
export function priceChangeFor(
  token: string,
  current: PriceInputs | null,
  state: SavedState,
  outbox: Outbox,
): PriceChange | null {
  if (!current || !savedView(token, state, outbox).saved) return null;
  return priceChange(current, baselinePrice(token, state, outbox));
}

export interface PriceChangeLine {
  label: string;
  before: string;
  after: string;
}

export interface PriceChangeView {
  /** Deposit and Monthly rent, then the range when it changed. */
  lines: PriceChangeLine[];
  /** `+۲٫۱ میلیون در ماه`; null when either side has no Real cost or the split is unchanged. */
  delta: string | null;
  /** The List chip's tooltip: `ودیعه X ← Y · اجاره A ← B …`. */
  tooltip: string;
}

function priceText(p: PriceInputs, field: 'deposit' | 'rent'): string {
  if (p.sentinel?.field === field) return SENTINEL_TEXT[p.sentinel.kind];
  const v = p[field];
  return v === null ? '—' : formatMillions(v);
}

const short = (toman: number) => formatMillions(toman).replace(/ میلیون$/, '');

function rangeText(p: PriceInputs): string {
  if (!p.lowEnd || !p.highEnd) return 'بدون بازه';
  return `${short(p.lowEnd.deposit)}/${short(p.lowEnd.rent)} تا ${short(p.highEnd.deposit)}/${short(p.highEnd.rent)}`;
}

function realMonthly(p: PriceInputs, s: CostSettings): number | null {
  if (p.deposit === null || p.rent === null || p.sentinel) return null;
  return computeRealCost(s, { deposit: p.deposit, rent: p.rent }).realMonthly;
}

/** What the Detail block and the List tooltip show (spec §8.6 "Shown"). Arrows read right to left. */
export function priceChangeView(change: PriceChange, s: CostSettings): PriceChangeView {
  const { before, after } = change;
  const lines: PriceChangeLine[] = [
    { label: 'ودیعه', before: priceText(before, 'deposit'), after: priceText(after, 'deposit') },
    { label: 'اجاره', before: priceText(before, 'rent'), after: priceText(after, 'rent') },
  ];
  if (change.rangeChanged) lines.push({ label: 'بازهٔ تبدیل', before: rangeText(before), after: rangeText(after) });

  const a = realMonthly(before, s);
  const b = realMonthly(after, s);
  let delta: string | null = null;
  if (change.splitChanged && a !== null && b !== null) {
    delta = `${b - a > 0 ? '+' : ''}${formatMillions(b - a)} در ماه`;
  }
  return {
    lines,
    delta,
    tooltip: lines.map((l) => `${l.label} ${l.before} ← ${l.after}`).join(' · '),
  };
}

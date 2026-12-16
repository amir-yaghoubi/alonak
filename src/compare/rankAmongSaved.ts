/**
 * Comparison against Saved listings (spec §8.7). Pure: no DOM, no browser APIs.
 *
 * Figures are Real monthly cost, computed locally from recorded price inputs (the
 * saved-state cache, or a pending outbox entry's inputs) at the current Cost
 * settings. Convertible Listings on both sides count at their cheapest end.
 */
import { computeRealCost, type CostSettings } from '@/src/cost/model';
import type { PriceInputs } from '@/src/divar/types';
import { formatMillions, toPersianDigits } from '@/src/format/persian';
import { savedView, type Outbox } from '@/src/sheet/outbox';
import type { SavedState } from '@/src/sheet/savedState';

/** The line is hidden below this many other priced Saved listings (a code constant, not a Cost setting). */
export const MIN_OTHER_SAVED = 3;

export interface SavedRank {
  /** 1 + the number of other Saved listings strictly cheaper. Can be M + 1 when this Listing is not saved. */
  rank: number;
  /** M: the other priced Saved listings, plus this Listing when it is saved. */
  total: number;
  /** No other Saved listing is cheaper (a tie counts as cheapest). */
  cheapest: boolean;
  /** Toman, ≥ 0: above the cheapest other, or, when cheapest, below the 2nd place. */
  gap: number;
  /** This Listing's figure is the cheapest Conversion end, not its advertised split. */
  converted: boolean;
}

/** A Listing's comparison figure: Real monthly cost at its cheapest split; null with a sentinel. */
export function comparisonFigure(price: PriceInputs, s: CostSettings): { monthly: number; converted: boolean } | null {
  const { deposit, rent, sentinel, lowEnd, highEnd } = price;
  if (sentinel || deposit === null || rent === null) return null;
  const advertised = computeRealCost(s, { deposit, rent }).realMonthly;
  if (!lowEnd || !highEnd) return { monthly: advertised, converted: false };
  const cheapestEnd = Math.min(computeRealCost(s, lowEnd).realMonthly, computeRealCost(s, highEnd).realMonthly);
  return cheapestEnd < advertised ? { monthly: cheapestEnd, converted: true } : { monthly: advertised, converted: false };
}

/**
 * Where this Listing (with its current Divar price) ranks among the Saved
 * listings, or null when the line is hidden: this Listing has a sentinel, or
 * fewer than `MIN_OTHER_SAVED` other priced Saved listings exist. The caller
 * hides it with no sheet connected and on a Broken card.
 */
export function rankAmongSaved(
  thisListing: { token: string; price: PriceInputs },
  savedState: SavedState,
  outbox: Outbox,
  s: CostSettings,
): SavedRank | null {
  const mine = comparisonFigure(thisListing.price, s);
  if (!mine) return null;

  const others: number[] = [];
  const tokens = new Set([...Object.keys(savedState.rows), ...Object.keys(outbox)]);
  tokens.delete(thisListing.token);
  for (const token of tokens) {
    if (!savedView(token, savedState, outbox).saved) continue;
    const pending = outbox[token];
    const price = pending && pending.type !== 'unsave' ? pending.inputs.price : savedState.rows[token]?.price;
    const fig = price ? comparisonFigure(price, s) : null;
    if (fig) others.push(fig.monthly);
  }
  if (others.length < MIN_OTHER_SAVED) return null;

  others.sort((a, b) => a - b);
  const cheapestOther = others[0]!;
  const cheaper = others.filter((m) => m < mine.monthly).length;
  const isSaved = savedView(thisListing.token, savedState, outbox).saved;
  const cheapest = cheaper === 0;
  return {
    rank: cheaper + 1,
    total: others.length + (isSaved ? 1 : 0),
    cheapest,
    gap: cheapest ? cheapestOther - mine.monthly : mine.monthly - cheapestOther,
    converted: mine.converted,
  };
}

/**
 * The Detail panel line (spec §8.7):
 * `رتبه N از M ذخیره‌شده · X میلیون گران‌تر از ارزان‌ترین`, or
 * `ارزان‌ترین از M ذخیره‌شده · X میلیون ارزان‌تر از دومی`, with `(با تبدیل)` appended.
 * An unsaved Listing dearer than every Saved one would rank M + 1, so it reads
 * `گران‌تر از همهٔ M ذخیره‌شده · …` instead of `رتبه M+1 از M`.
 */
export function comparisonText(r: SavedRank): string {
  const m = toPersianDigits(r.total);
  const gap = formatMillions(r.gap);
  const position = r.cheapest
    ? `ارزان‌ترین از ${m} ذخیره‌شده`
    : r.rank > r.total
      ? `گران‌تر از همهٔ ${m} ذخیره‌شده`
      : `رتبه ${toPersianDigits(r.rank)} از ${m} ذخیره‌شده`;
  const line = `${position} · ${gap} ${r.cheapest ? 'ارزان‌تر از دومی' : 'گران‌تر از ارزان‌ترین'}`;
  return r.converted ? `${line} (با تبدیل)` : line;
}

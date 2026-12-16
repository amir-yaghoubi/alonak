import { compareConvertible } from '@/src/cost/convertible';
import { computeRealCost, perSquareMetre } from '@/src/cost/model';
import type { ListingFields, ParsedListing } from '@/src/divar/types';
import { formatMillions } from '@/src/format/persian';
import type { StoredCostSettings } from '@/src/settings/storage';
import { sentinelReason } from './detailView';

/** One item of the Divar fields row. `mark` is the ✓ / ✗ of an amenity. */
export interface BandField {
  text: string;
  mark?: boolean;
}

export interface BandFigures {
  kind: 'figures';
  /** Real monthly cost: `۶۳٫۲ میلیون` */
  headline: string;
  /** `۰٫۷ میلیون`, or null when the area is missing */
  perM2: string | null;
  /** `با تبدیل: ۵۸٫۱ میلیون` when converting is meaningfully cheaper (spec §3.4), else null */
  hint: string | null;
  fields: BandField[];
}

export interface BandSentinel {
  kind: 'sentinel';
  /** e.g. `اجاره توافقی` */
  reason: string;
  fields: BandField[];
}

/** What the List page band shows for a parsed Listing (spec §5.2). No dollars, no comparison. */
export function bandFigures(listing: ParsedListing, s: StoredCostSettings): BandFigures | BandSentinel {
  const { deposit, rent, lowEnd, highEnd } = listing.price;
  const fields = divarFields(listing);
  if (deposit === null || rent === null || listing.price.sentinel) {
    return { kind: 'sentinel', reason: sentinelReason(listing.price), fields };
  }
  const c = computeRealCost(s, { deposit, rent });
  const perM2 = perSquareMetre(c.realMonthly, listing.area?.value ?? null);
  let hint: string | null = null;
  if (lowEnd && highEnd) {
    const cmp = compareConvertible(s, { deposit, rent }, { lowEnd, highEnd });
    if (cmp.cheaperWhenConverted) hint = `با تبدیل: ${formatMillions(cmp.cheapestCost.realMonthly)}`;
  }
  return {
    kind: 'figures',
    headline: formatMillions(c.realMonthly),
    perM2: perM2 === null ? null : formatMillions(perM2),
    hint,
    fields,
  };
}

/**
 * The Divar fields row, in order: area, rooms, year built, floor, elevator, parking.
 * A missing field is left out; rare shapes (`بدون اتاق`, `همکف`) keep Divar's text.
 */
export function divarFields(l: ListingFields): BandField[] {
  const f: BandField[] = [];
  if (l.area) f.push({ text: l.area.value === null ? l.area.text : `${l.area.text} م²` });
  if (l.rooms) f.push({ text: l.rooms.value === null ? l.rooms.text : `${l.rooms.text} اتاق` });
  if (l.yearBuilt) f.push({ text: `ساخت ${l.yearBuilt.text}` });
  if (l.floor) f.push({ text: `طبقه ${l.floor.text}` });
  f.push({ text: 'آسانسور', mark: l.elevator }, { text: 'پارکینگ', mark: l.parking });
  return f;
}

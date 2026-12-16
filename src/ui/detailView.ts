import { computeRealCost, perSquareMetre } from '@/src/cost/model';
import type { ParsedListing, SentinelKind } from '@/src/divar/types';
import { formatDollars, formatMillions, toPersianDigits } from '@/src/format/persian';
import { describeDollarStamp } from '@/src/settings/stamp';
import type { StoredCostSettings } from '@/src/settings/storage';

const SENTINEL_WORD: Record<SentinelKind, string> = {
  negotiable: 'توافقی',
  swap: 'معاوضه',
  unspecified: 'نامشخص',
};

export interface DetailFigures {
  kind: 'figures';
  /** `۶۳٫۲ میلیون` */
  headline: string;
  /** `۲۱۶` (whole dollars) */
  dollars: string;
  /** `۰٫۷ میلیون`, or null when the area is unknown */
  perM2: string | null;
  /** Real cost over the Lease term */
  total: string;
  /** `۱۲ ماه` */
  term: string;
  breakdown: { label: string; value: string }[];
}

export interface DetailSentinel {
  kind: 'sentinel';
  /** e.g. `اجاره توافقی` */
  reason: string;
}

export interface Assumptions {
  /** `T = ۱۲ ماه · دلار ۲۹۳ ← ۴۵۰ ← ۶۰۰ هزار` */
  text: string;
  /** `ویرایش ۳ روز پیش` */
  edited: string;
  /** The Dollar rate scenario is older than 30 days: show the stamp amber (spec §7.2). */
  stale: boolean;
}

/** What the Detail panel shows for a parsed Listing at the given Cost settings (spec §5.3). */
export function detailFigures(listing: ParsedListing, s: StoredCostSettings): DetailFigures | DetailSentinel {
  const { deposit, rent, sentinel } = listing.price;
  if (sentinel || deposit === null || rent === null) {
    const field = sentinel?.field === 'deposit' ? 'ودیعه' : 'اجاره';
    return { kind: 'sentinel', reason: sentinel ? `${field} ${SENTINEL_WORD[sentinel.kind]}` : 'قیمت نامشخص' };
  }
  const c = computeRealCost(s, { deposit, rent });
  const perM2 = perSquareMetre(c.realMonthly, listing.area?.value ?? null);
  return {
    kind: 'figures',
    headline: formatMillions(c.realMonthly),
    dollars: formatDollars(c.realMonthlyDollars),
    perM2: perM2 === null ? null : formatMillions(perM2),
    total: formatMillions(c.realCost),
    term: `${toPersianDigits(s.leaseTermMonths)} ماه`,
    breakdown: [
      { label: 'اجارهٔ واقعی', value: formatMillions(c.realRent) },
      { label: 'کمیسیون', value: formatMillions(c.commission) },
      { label: 'فرسایش ودیعه', value: formatMillions(c.depositErosion) },
    ],
  };
}

/** Keeps `T = ۱۲` in Latin order inside RTL text. */
const LTR_ISOLATE = '\u2066';
const POP_ISOLATE = '\u2069';
const thousands = (toman: number) => toPersianDigits(String(Math.round(toman / 100) / 10));

/** The assumptions footer (spec §5.3 item 8). The arrows point right-to-left for RTL reading. */
export function assumptions(s: StoredCostSettings, now: Date): Assumptions {
  const stamp = describeDollarStamp(s.dollarEditedAt, now);
  return {
    text: `${LTR_ISOLATE}T = ${toPersianDigits(s.leaseTermMonths)}${POP_ISOLATE} ماه · دلار ${thousands(s.dollarRateNow)} ← ${thousands(s.dollarRate6m)} ← ${thousands(s.dollarRate12m)} هزار`,
    edited: `ویرایش ${stamp.relative}`,
    stale: stamp.stale,
  };
}

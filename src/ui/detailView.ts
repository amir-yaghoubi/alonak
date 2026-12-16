import { compareConvertible } from '@/src/cost/convertible';
import { computeRealCost, perSquareMetre, type Split } from '@/src/cost/model';
import type { ParsedListing, PriceInputs, SentinelKind } from '@/src/divar/types';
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
  /** The Convertible section; null for non-convertible Listings and Convertible ones without a Conversion range. */
  convertible: ConvertibleTable | null;
}

export interface ConvertibleRow {
  /** `آگهی` / `کم‌ودیعه` / `پرودیعه` */
  label: string;
  /** Millions, one decimal, no unit: `۴۰۰٫۰` */
  deposit: string;
  rent: string;
  /** Real monthly cost in millions */
  monthly: string;
  /** Marked ★: the cheapest end. */
  cheapest: boolean;
}

export interface ConvertibleTable {
  /** Advertised split, low-Deposit end, high-Deposit end. */
  rows: [ConvertibleRow, ConvertibleRow, ConvertibleRow];
  /** `این مالک: ۳٫۰٪ در ماه · نقطهٔ سربه‌سر شما: ۵٫۹٪` */
  breakEven: string;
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

/** Why a Listing has no Real cost: `اجاره توافقی`, `ودیعه معاوضه`, … (spec §5.4 Price sentinel). */
export function sentinelReason(price: PriceInputs): string {
  const { sentinel } = price;
  if (!sentinel) return 'قیمت نامشخص';
  return `${sentinel.field === 'deposit' ? 'ودیعه' : 'اجاره'} ${SENTINEL_WORD[sentinel.kind]}`;
}

/** What the Detail panel shows for a parsed Listing at the given Cost settings (spec §5.3). */
export function detailFigures(listing: ParsedListing, s: StoredCostSettings): DetailFigures | DetailSentinel {
  const { deposit, rent } = listing.price;
  if (deposit === null || rent === null || listing.price.sentinel) {
    return { kind: 'sentinel', reason: sentinelReason(listing.price) };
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
    convertible:
      listing.price.lowEnd && listing.price.highEnd
        ? convertibleTable(s, { deposit, rent }, listing.price.lowEnd, listing.price.highEnd)
        : null,
  };
}

const millions = (toman: number) => formatMillions(toman).replace(/ میلیون$/, '');
const percent = (fraction: number) => `${toPersianDigits((fraction * 100).toFixed(1))}٪`;

/** The three-point table and break-even line (spec §3.4, §5.3 item 5). */
function convertibleTable(s: StoredCostSettings, advertised: Split, lowEnd: Split, highEnd: Split): ConvertibleTable | null {
  const c = compareConvertible(s, advertised, { lowEnd, highEnd });
  if (c.conversionRate === null) return null;
  const row = (label: string, split: Split, monthly: number, cheapest: boolean): ConvertibleRow => ({
    label,
    deposit: millions(split.deposit),
    rent: millions(split.rent),
    monthly: millions(monthly),
    cheapest,
  });
  return {
    rows: [
      row('آگهی', advertised, c.advertised.realMonthly, false),
      row('کم‌ودیعه', lowEnd, c.lowEnd.realMonthly, c.cheapest === 'low'),
      row('پرودیعه', highEnd, c.highEnd.realMonthly, c.cheapest === 'high'),
    ],
    breakEven: `این مالک: ${percent(c.conversionRate)} در ماه · نقطهٔ سربه‌سر شما: ${percent(c.breakEvenRate)}`,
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

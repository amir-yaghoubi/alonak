import { parsePersianNumber } from '@/src/format/persian';
import { normalizeTitle } from './normalize';
import type { Split } from '@/src/cost/model';
import type {
  Floor,
  ListingFields,
  OptionalField,
  ParsedListing,
  ParseResult,
  PriceSentinel,
  SentinelKind,
} from './types';

export { normalizeTitle };

/** Normalised Divar row titles (spec §4.3). */
const T = {
  deposit: normalizeTitle('ودیعه'),
  rent: normalizeTitle('اجارهٔ ماهانه'),
  convertibleRow: normalizeTitle('ودیعه و اجاره'),
  notConvertible: normalizeTitle('غیر قابل تبدیل'),
  convertibleFeature: normalizeTitle('ودیعه و اجارهٔ این ملک قابل تبدیل است.'),
  area: normalizeTitle('متراژ'),
  yearBuilt: normalizeTitle('ساخت'),
  rooms: normalizeTitle('اتاق'),
  floor: normalizeTitle('طبقه'),
  elevator: normalizeTitle('آسانسور'),
  parking: normalizeTitle('پارکینگ'),
  free: normalizeTitle('رایگان'),
};

const SENTINEL_TEXT: Record<string, SentinelKind> = {
  [normalizeTitle('توافقی')]: 'negotiable',
  [normalizeTitle('معاوضه')]: 'swap',
  [normalizeTitle('نامشخص')]: 'unspecified',
};

/** The same sentinels as numbers: −1 / −2 / −3. */
const SENTINEL_NUMBER: Record<number, SentinelKind> = { [-1]: 'negotiable', [-2]: 'swap', [-3]: 'unspecified' };

interface Widget {
  widget_type?: unknown;
  data?: Record<string, unknown>;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

function sectionWidgets(sections: unknown[], name: string): Widget[] | null {
  const section = sections.find((s) => isObject(s) && s.section_name === name);
  if (!isObject(section) || !Array.isArray(section.widgets)) return null;
  return section.widgets.filter(isObject) as Widget[];
}

type PriceValue = { kind: 'number'; value: number } | { kind: 'sentinel'; sentinel: SentinelKind };

/** A price cell: a toman amount, `رایگان` (= 0) or a sentinel word. null when unparseable. */
function parsePriceText(text: string): PriceValue | null {
  const t = normalizeTitle(text);
  if (t === T.free) return { kind: 'number', value: 0 };
  const sentinel = SENTINEL_TEXT[t];
  if (sentinel) return { kind: 'sentinel', sentinel };
  const n = parsePersianNumber(text);
  if (n === null) return null;
  if (n >= 0) return { kind: 'number', value: n };
  const numeric = SENTINEL_NUMBER[n];
  return numeric ? { kind: 'sentinel', sentinel: numeric } : null;
}

/** A RENT_SLIDER number: ASCII digits, proto3 omits 0. undefined = absent, null = unparseable. */
function rentSliderNumber(v: unknown): PriceValue | undefined | null {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !/^-?\d+$/.test(v)) return null;
  const n = Number(v);
  if (n >= 0) return { kind: 'number', value: n };
  const sentinel = SENTINEL_NUMBER[n];
  return sentinel ? { kind: 'sentinel', sentinel } : null;
}

/** The prices a RENT_SLIDER carries: the advertised split and the other Conversion range end. */
interface ConversionPrices {
  deposit: PriceValue;
  rent: PriceValue;
  /** The other end of the Conversion range; null when RENT_SLIDER has no usable one. */
  other: Split | null;
}

/** `RENT_SLIDER.data`: `credit`/`rent` `.value` (advertised) and `.transformed_value` (other end). */
function parseRentSlider(data: Record<string, unknown> | undefined): ConversionPrices | null {
  const credit = isObject(data?.credit) ? data.credit : {};
  const rent = isObject(data?.rent) ? data.rent : {};
  const zero: PriceValue = { kind: 'number', value: 0 };

  const dv = rentSliderNumber(credit.value);
  const rv = rentSliderNumber(rent.value);
  if (dv === null || rv === null || (dv === undefined && rv === undefined)) return null;
  const deposit = dv ?? zero;
  const rentValue = rv ?? zero;

  let other: Split | null = null;
  const dt = rentSliderNumber(credit.transformed_value);
  const rt = rentSliderNumber(rent.transformed_value);
  if (dt !== null && rt !== null && (dt !== undefined || rt !== undefined)) {
    const d = dt ?? zero;
    const r = rt ?? zero;
    if (d.kind === 'number' && r.kind === 'number') other = { deposit: d.value, rent: r.value };
  }
  if (deposit.kind !== 'number' || rentValue.kind !== 'number' || other?.deposit === deposit.value) other = null;
  return { deposit, rent: rentValue, other };
}

function optionalField(text: string | null): OptionalField | null {
  if (text === null) return null;
  return { text, value: parsePersianNumber(text) };
}

function parseFloor(text: string | null): Floor | null {
  if (text === null) return null;
  const [floorPart, ofPart] = text.split(/\s+از\s+/, 2) as [string, string | undefined];
  return {
    text,
    floor: parsePersianNumber(floorPart),
    of: ofPart === undefined ? null : parsePersianNumber(ofPart),
  };
}

/**
 * Parse a `GET /v8/posts-v2/web/<token>` body (spec §4.3). Pure.
 * Price inputs are required (Broken without them); other fields are optional.
 */
export function parseListing(json: unknown): ParseResult {
  if (!isObject(json)) return { status: 'broken', reason: 'response is not a JSON object' };
  if (!Array.isArray(json.sections)) return { status: 'broken', reason: 'no sections' };
  const category = str(json.category);
  if (category === null) return { status: 'broken', reason: 'no category' };
  if (category !== 'apartment-rent') return { status: 'not-rental', category };

  const listData = sectionWidgets(json.sections, 'LIST_DATA');
  if (!listData) return { status: 'broken', reason: 'no LIST_DATA section' };

  const rows = new Map<string, string | null>();
  const infoItems = new Map<string, string | null>();
  const features = new Map<string, boolean>();
  let convertible = false;
  let conversion: ConversionPrices | null = null;

  for (const w of listData) {
    const data = w.data ?? {};
    switch (w.widget_type) {
      case 'UNEXPANDABLE_ROW': {
        const title = str(data.title);
        if (title !== null) rows.set(normalizeTitle(title), str(data.value));
        break;
      }
      case 'GROUP_INFO_ROW':
        for (const item of Array.isArray(data.items) ? data.items : []) {
          if (isObject(item) && str(item.title) !== null) {
            infoItems.set(normalizeTitle(item.title as string), str(item.value));
          }
        }
        break;
      case 'GROUP_FEATURE_ROW':
        for (const item of Array.isArray(data.items) ? data.items : []) {
          if (isObject(item) && str(item.title) !== null) {
            features.set(normalizeTitle(item.title as string), item.available === true);
          }
        }
        break;
      case 'FEATURE_ROW':
        if (normalizeTitle(str(data.title) ?? '') === T.convertibleFeature) convertible = true;
        break;
      case 'RENT_SLIDER':
        convertible = true;
        conversion ??= parseRentSlider(w.data);
        break;
    }
  }
  if (rows.get(T.convertibleRow) === T.notConvertible) convertible = false;

  const fields: ListingFields = {
    // Tier 2: optional fields.
    area: optionalField(infoItems.get(T.area) ?? null),
    yearBuilt: optionalField(infoItems.get(T.yearBuilt) ?? null),
    rooms: optionalField(infoItems.get(T.rooms) ?? null),
    floor: parseFloor(rows.get(T.floor) ?? null),
    // Tier 3: amenities, absent = ✗.
    elevator: features.get(T.elevator) ?? false,
    parking: features.get(T.parking) ?? false,
  };

  // Tier 1: price inputs: the RENT_SLIDER (Convertible), else the price rows.
  let deposit: PriceValue;
  let rent: PriceValue;
  let range: { lowEnd: Split; highEnd: Split } | null = null;
  if (conversion) {
    ({ deposit, rent } = conversion);
    if (conversion.other && deposit.kind === 'number' && rent.kind === 'number') {
      const advertised = { deposit: deposit.value, rent: rent.value };
      range =
        conversion.other.deposit < advertised.deposit
          ? { lowEnd: conversion.other, highEnd: advertised }
          : { lowEnd: advertised, highEnd: conversion.other };
    }
  } else {
    const depositText = rows.get(T.deposit) ?? null;
    const rentText = rows.get(T.rent) ?? null;
    if (depositText === null || rentText === null) {
      return { status: 'broken', reason: 'no price rows', fields };
    }
    const d = parsePriceText(depositText);
    const r = parsePriceText(rentText);
    if (!d || !r) return { status: 'broken', reason: 'price rows did not parse', fields };
    deposit = d;
    rent = r;
  }
  let sentinel: PriceSentinel | null = null;
  if (deposit.kind === 'sentinel') sentinel = { field: 'deposit', kind: deposit.sentinel };
  else if (rent.kind === 'sentinel') sentinel = { field: 'rent', kind: rent.sentinel };

  const titleSection = sectionWidgets(json.sections, 'TITLE');
  const legend = titleSection?.find((w) => w.widget_type === 'LEGEND_TITLE_ROW');
  const webInfo = isObject(json.seo) && isObject(json.seo.web_info) ? json.seo.web_info : {};
  const title = str(legend?.data?.title) ?? str(webInfo.title) ?? '';

  const listing: ParsedListing = {
    category: 'apartment-rent',
    title,
    neighbourhood: str(webInfo.district_persian),
    ...fields,
    price: {
      deposit: deposit.kind === 'number' ? deposit.value : null,
      rent: rent.kind === 'number' ? rent.value : null,
      sentinel,
      convertible,
      lowEnd: range?.lowEnd ?? null,
      highEnd: range?.highEnd ?? null,
    },
  };
  return { status: 'listing', listing };
}

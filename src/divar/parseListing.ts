import { parsePersianNumber } from '@/src/format/persian';
import { normalizeTitle } from './normalize';
import type {
  Floor,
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
  if (n === -1) return { kind: 'sentinel', sentinel: 'negotiable' };
  if (n === -2) return { kind: 'sentinel', sentinel: 'swap' };
  if (n === -3) return { kind: 'sentinel', sentinel: 'unspecified' };
  return n >= 0 ? { kind: 'number', value: n } : null;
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
        break;
    }
  }
  if (rows.get(T.convertibleRow) === T.notConvertible) convertible = false;

  // Tier 1: price inputs (non-convertible advertised split; RENT_SLIDER is slice 02).
  const depositText = rows.get(T.deposit) ?? null;
  const rentText = rows.get(T.rent) ?? null;
  if (depositText === null || rentText === null) {
    return { status: 'broken', reason: 'no price rows' };
  }
  const deposit = parsePriceText(depositText);
  const rent = parsePriceText(rentText);
  if (!deposit || !rent) return { status: 'broken', reason: 'price rows did not parse' };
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
    // Tier 2: optional fields.
    area: optionalField(infoItems.get(T.area) ?? null),
    yearBuilt: optionalField(infoItems.get(T.yearBuilt) ?? null),
    rooms: optionalField(infoItems.get(T.rooms) ?? null),
    floor: parseFloor(rows.get(T.floor) ?? null),
    // Tier 3: amenities, absent = ✗.
    elevator: features.get(T.elevator) ?? false,
    parking: features.get(T.parking) ?? false,
    price: {
      deposit: deposit.kind === 'number' ? deposit.value : null,
      rent: rent.kind === 'number' ? rent.value : null,
      sentinel,
      convertible,
      lowEnd: null,
      highEnd: null,
    },
  };
  return { status: 'listing', listing };
}

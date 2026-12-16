/**
 * The Tracking sheet contract (spec §8.1, §8.2), shared by the extension and the
 * Apps Script build. Everything here is plain data and types: no browser APIs,
 * no Apps Script APIs, so esbuild can bundle it into Code.gs.
 *
 * Header wording may be polished, but only here: columns are addressed by header
 * name, never by position.
 */
import type { CostSettings } from '@/src/cost/model';
import type { PriceInputs, SentinelKind } from '@/src/divar/types';

/** `major.minor`. A minor difference is accepted; a major difference blocks every call. */
export const SCHEMA_VERSION = '1.0';

/** One column of the first tab: its key and its Persian header (spec §8.2, in order). */
export const SHEET_COLUMNS = [
  { key: 'token', header: 'توکن' },
  { key: 'title', header: 'آگهی' },
  { key: 'neighbourhood', header: 'محله' },
  { key: 'deposit', header: 'ودیعه' },
  { key: 'rent', header: 'اجاره' },
  { key: 'area', header: 'متراژ' },
  { key: 'rooms', header: 'اتاق' },
  { key: 'yearBuilt', header: 'سال ساخت' },
  { key: 'floor', header: 'طبقه' },
  { key: 'elevator', header: 'آسانسور' },
  { key: 'parking', header: 'پارکینگ' },
  { key: 'realMonthly', header: 'هزینه واقعی ماهانه' },
  { key: 'realTotal', header: 'هزینه واقعی کل دوره' },
  { key: 'realRent', header: 'اجاره واقعی' },
  { key: 'commission', header: 'کمیسیون' },
  { key: 'depositErosion', header: 'فرسایش ودیعه' },
  { key: 'realMonthlyPerM2', header: 'هزینه ماهانه هر متر' },
  { key: 'convertible', header: 'قابل تبدیل' },
  { key: 'conversionRate', header: 'نرخ تبدیل' },
  { key: 'lowEndDeposit', header: 'ودیعه (کم‌ودیعه)' },
  { key: 'lowEndRent', header: 'اجاره (کم‌ودیعه)' },
  { key: 'highEndDeposit', header: 'ودیعه (پرودیعه)' },
  { key: 'highEndRent', header: 'اجاره (پرودیعه)' },
  { key: 'cheapestEndMonthly', header: 'هزینه ماهانه بهترین تبدیل' },
  { key: 'note', header: 'یادداشت' },
  { key: 'savedAt', header: 'ذخیره در' },
  { key: 'updatedAt', header: 'به‌روزرسانی در' },
  { key: 'removedAt', header: 'حذف‌شده در' },
  { key: 'prevDeposit', header: 'ودیعه قبلی' },
  { key: 'prevRent', header: 'اجاره قبلی' },
  { key: 'priceChangedAt', header: 'تغییر قیمت در' },
] as const;

export type ColumnKey = (typeof SHEET_COLUMNS)[number]['key'];

export const HEADERS = Object.fromEntries(SHEET_COLUMNS.map((c) => [c.key, c.header])) as Record<
  ColumnKey,
  string
>;

/** Cell text for a price sentinel in the Deposit / rent cells (spec §8.2). */
export const SENTINEL_TEXT: Record<SentinelKind, string> = {
  negotiable: 'توافقی',
  swap: 'معاوضه',
  unspecified: 'نامشخص',
};

/** Boolean cells (elevator, parking, convertible). */
export const CHECK = '✓';
export const CROSS = '✗';

/** Hidden tab written only by the script (spec §8.1 `recomputeAll`, §8.3). */
export const META_SHEET = '_meta';

/**
 * `_meta` layout: one `key | value` pair per row, column A = key, column B = value,
 * in this order. The Summary tab reads assumptions with
 * `VLOOKUP("dollarRateNow", _meta!A:B, 2, FALSE)`. Rates are fractions.
 */
export const META_KEYS = [
  'schemaVersion',
  'leaseTermMonths',
  'dollarRateNow',
  'dollarRate6m',
  'dollarRate12m',
  'depositCommissionRate',
  'rentCommissionRate',
  'vatRate',
  'lastRecomputeAt',
] as const;

export type MetaKey = (typeof META_KEYS)[number];

/** The Cost settings `_meta` keeps a snapshot of (spec §8.1 `recomputeAll`). */
export const COST_SETTING_KEYS = [
  'leaseTermMonths',
  'dollarRateNow',
  'dollarRate6m',
  'dollarRate12m',
  'depositCommissionRate',
  'rentCommissionRate',
  'vatRate',
] as const satisfies readonly (keyof CostSettings & MetaKey)[];

/** Only the model inputs of a settings object (drops e.g. `dollarEditedAt`). */
export function metaSnapshot(s: CostSettings): CostSettings {
  const out = {} as CostSettings;
  for (const k of COST_SETTING_KEYS) out[k] = s[k];
  return out;
}

/** True when every snapshotted model input is equal. */
export function sameCostSettings(a: CostSettings, b: CostSettings): boolean {
  return COST_SETTING_KEYS.every((k) => a[k] === b[k]);
}

export interface SchemaVersion {
  major: number;
  minor: number;
}

export function parseSchemaVersion(text: unknown): SchemaVersion | null {
  if (typeof text !== 'string') return null;
  const m = /^(\d+)\.(\d+)$/.exec(text.trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]) } : null;
}

/** True when both versions parse and their majors are equal. */
export function sameMajor(a: unknown, b: unknown): boolean {
  const va = parseSchemaVersion(a);
  const vb = parseSchemaVersion(b);
  return va !== null && vb !== null && va.major === vb.major;
}

// ── Wire contract (spec §8.1) ───────────────────────────────────────────────

/** The recorded price inputs, read back from a row's cells. */
export type RecordedPrice = PriceInputs;

/** What `list`, `upsert` and `unsave` return for one row. Times are ISO strings. */
export interface RowSummary {
  token: string;
  note: string;
  updatedAt: string | null;
  removedAt: string | null;
  price: RecordedPrice;
}

export interface SheetMeta {
  costSettings: CostSettings;
  lastRecomputeAt: string | null;
}

export interface PingData {
  schemaVersion: string;
  title: string;
  /** null until the first `recomputeAll` writes `_meta`. */
  meta: SheetMeta | null;
}

export interface ListData {
  rows: RowSummary[];
}

/** Keys only the script writes; `upsert` rejects them (spec §8.2 "Written by"). */
export const SCRIPT_KEYS = [
  'savedAt',
  'updatedAt',
  'removedAt',
  'prevDeposit',
  'prevRent',
  'priceChangedAt',
] as const satisfies readonly ColumnKey[];

export type ScriptKey = (typeof SCRIPT_KEYS)[number];

/** Keys the extension may send in `upsert`'s `row`. */
export type UpsertKey = Exclude<ColumnKey, ScriptKey>;

/**
 * One cell value in an `upsert` row. Booleans become ✓/✗, `title` becomes the
 * `HYPERLINK` link cell, and `null` empties the cell. An absent key leaves its
 * cell untouched (spec §8.1).
 */
export type UpsertValue = string | number | boolean | null;

export type UpsertRow = { token: string } & Partial<Record<Exclude<UpsertKey, 'token'>, UpsertValue>>;

export interface RowData {
  row: RowSummary;
}

/**
 * The cost columns the extension sends in `recomputeAll` (spec §8.1). The
 * per-m² column is not sent: `savedState` has no area, so the script derives it
 * from the row's own area cell and `realMonthly`.
 */
export const RECOMPUTE_KEYS = [
  'realMonthly',
  'realTotal',
  'realRent',
  'commission',
  'depositErosion',
  'cheapestEndMonthly',
] as const satisfies readonly ColumnKey[];

export type RecomputeKey = (typeof RECOMPUTE_KEYS)[number];

/** Whole toman per cost column; null empties the cell (a sentinel). */
export type RecomputeFigures = Record<RecomputeKey, number | null>;

export interface RecomputeAllArgs {
  /** The Cost settings the figures were computed with; written to `_meta`. */
  costSettings: CostSettings;
  rows: { token: string; figures: RecomputeFigures }[];
}

/**
 * Action name → its args and its data. Both the script core and the sheet client
 * are typed off it.
 */
export interface SheetActions {
  ping: { args: Record<string, never>; data: PingData };
  list: { args: Record<string, never>; data: ListData };
  /** Find or append the row by token and write the present keys (spec §8.1). */
  upsert: { args: { row: UpsertRow }; data: RowData };
  /** Mark the row Removed; `row` is null when the token has no row (a no-op success). */
  unsave: { args: { token: string }; data: { row: RowSummary | null } };
  /** Rewrite the cost columns of the listed tokens (Removed rows included) and `_meta`. */
  recomputeAll: { args: RecomputeAllArgs; data: { updated: number } };
}

export type ActionName = keyof SheetActions;

export type ErrorCode = 'bad_secret' | 'bad_request' | 'schema_mismatch' | 'internal';

export interface EnvelopeError {
  code: ErrorCode;
  message: string;
  /** Set with `schema_mismatch`: the script's own schema version. */
  scriptVersion?: string;
}

export type Envelope<T = unknown> = { ok: true; data: T } | { ok: false; error: EnvelopeError };

/** The POST body, sent as JSON text with `Content-Type: text/plain`. */
export type RequestBody = {
  secret: string;
  action: string;
  schemaVersion: string;
} & Record<string, unknown>;

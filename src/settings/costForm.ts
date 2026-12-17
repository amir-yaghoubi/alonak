/**
 * Cost settings form logic (spec §3.1, §7.1, §7.2): parsing, validation,
 * reformatting and the save/reset rules. Pure: no DOM, no browser APIs.
 */
import type { CostSettings } from '@/src/cost/model';
import { formatGrouped, parsePersianNumber, toPersianDigits } from '@/src/format/persian';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from './defaults';
import type { StoredCostSettings } from './storage';

export type FieldKey = keyof CostSettings;

/** Raw text of every form field. */
export type FormTexts = Record<FieldKey, string>;

type FieldSpec =
  | { kind: 'integer'; min: number; max: number; unit: string }
  /** Entered as a percent, stored as a fraction. `decimals` caps the percent's decimal places. */
  | { kind: 'percent'; min: number; max: number; decimals?: number };

const DOLLAR: FieldSpec = { kind: 'integer', min: 10_000, max: 100_000_000, unit: 'تومان' };

/** Bounds from spec §3.1 (percent bounds are in percent). */
export const FIELD_SPECS: Record<FieldKey, FieldSpec> = {
  leaseTermMonths: { kind: 'integer', min: 1, max: 36, unit: 'ماه' },
  dollarRateNow: DOLLAR,
  dollarRate6m: DOLLAR,
  dollarRate12m: DOLLAR,
  commissionConversionRate: { kind: 'percent', min: 0, max: 10, decimals: 2 },
  commissionShare: { kind: 'percent', min: 0, max: 100, decimals: 2 },
  vatRate: { kind: 'percent', min: 0, max: 30 },
};

export const FIELD_KEYS = Object.keys(FIELD_SPECS) as FieldKey[];

export const DOLLAR_KEYS = ['dollarRateNow', 'dollarRate6m', 'dollarRate12m'] as const satisfies FieldKey[];

export type FieldResult = { ok: true; value: number } | { ok: false; error: string };

/** Drop float noise from percent ↔ fraction conversion (0.5 / 100 → 0.005, not 0.005000000000000001). */
const clean = (n: number) => Number(n.toPrecision(12));

function rangeError(spec: FieldSpec): string {
  const unit = spec.kind === 'integer' ? spec.unit : 'درصد';
  return `بین ${formatGrouped(spec.min)} و ${formatGrouped(spec.max)} ${unit}`;
}

/** Parse one field's text: Persian, Arabic-Indic or Latin digits; `,` and `٬` stripped. */
export function parseField(key: FieldKey, text: string): FieldResult {
  const spec = FIELD_SPECS[key];
  let t = text.trim();
  if (t === '') return { ok: false, error: 'این فیلد خالی است' };
  if (spec.kind === 'percent') t = t.replace(/[٪%]$/, '');
  const n = parsePersianNumber(t);
  if (n === null) return { ok: false, error: 'عدد معتبر نیست' };
  if (spec.kind === 'integer' && !Number.isInteger(n)) return { ok: false, error: 'باید عدد صحیح باشد' };
  if (n < spec.min || n > spec.max) return { ok: false, error: rangeError(spec) };
  if (spec.kind === 'integer') return { ok: true, value: n };
  if (spec.decimals !== undefined && clean(n * 10 ** spec.decimals) % 1 !== 0) {
    return { ok: false, error: 'حداکثر دو رقم اعشار' };
  }
  return { ok: true, value: clean(n / 100) };
}

/**
 * The text a field shows after blur: Persian digits, grouped; percent fields in
 * percent, rounded to their `decimals` (the default Commission share 1/3 shows as ۳۳٫۳۳).
 */
export function formatField(key: FieldKey, value: number): string {
  const spec = FIELD_SPECS[key];
  if (spec.kind === 'integer') return formatGrouped(value);
  const pct = clean(value * 100);
  return toPersianDigits(spec.decimals === undefined ? pct : clean(Number(pct.toFixed(spec.decimals))));
}

/** Two values look the same in the form: a rounded percent does not count as a change. */
function sameShown(key: FieldKey, a: number, b: number): boolean {
  return a === b || formatField(key, a) === formatField(key, b);
}

export function formTextsFrom(s: CostSettings): FormTexts {
  return Object.fromEntries(FIELD_KEYS.map((k) => [k, formatField(k, s[k])])) as FormTexts;
}

/** Live hint under the Commission conversion rate: `= ۳۰ هزار تومان اجاره به ازای هر ۱ میلیون ودیعه`. */
export function commissionConversionHint(text: string): string | null {
  const r = parseField('commissionConversionRate', text);
  if (!r.ok) return null;
  const thousands = clean(r.value * 1000);
  const [int, frac] = String(thousands).split('.') as [string, string | undefined];
  return `= ${formatGrouped(Number(int))}${frac ? `٫${toPersianDigits(frac)}` : ''} هزار تومان اجاره به ازای هر ۱ میلیون ودیعه`;
}

/** Live hint under a dollar field: `= ۲۹۳ هزار تومان`, or null while the text is not a positive number. */
export function dollarHint(text: string): string | null {
  const n = text.trim() === '' ? null : parsePersianNumber(text);
  if (n === null || n <= 0) return null;
  const thousands = clean(Math.round(n / 100) / 10);
  const [int, frac] = String(thousands).split('.') as [string, string | undefined];
  return `= ${formatGrouped(Number(int))}${frac ? `٫${toPersianDigits(frac)}` : ''} هزار تومان`;
}

export type FormValidation =
  | { ok: true; values: CostSettings; errors: Partial<Record<FieldKey, string>> }
  | { ok: false; values: null; errors: Partial<Record<FieldKey, string>> };

/** Validate every field. Any invalid field blocks save. */
export function validateForm(texts: FormTexts): FormValidation {
  const values: Partial<CostSettings> = {};
  const errors: Partial<Record<FieldKey, string>> = {};
  for (const key of FIELD_KEYS) {
    const r = parseField(key, texts[key]);
    if (r.ok) values[key] = r.value;
    else errors[key] = r.error;
  }
  return Object.keys(errors).length === 0
    ? { ok: true, values: values as CostSettings, errors }
    : { ok: false, values: null, errors };
}

/** The form differs from what is saved: a changed value or a field that does not parse. */
export function isDirty(texts: FormTexts, saved: CostSettings): boolean {
  return FIELD_KEYS.some((key) => {
    const r = parseField(key, texts[key]);
    return !r.ok || !sameShown(key, r.value, saved[key]);
  });
}

/** What to store on save. Only an r0/r6/r12 change bumps `dollarEditedAt` (spec §7.2). */
export function applySave(prev: StoredCostSettings, next: CostSettings, now: Date): StoredCostSettings {
  const kept = { ...next };
  // A field left as shown keeps its exact stored value (1/3, not 0.3333).
  for (const k of FIELD_KEYS) if (sameShown(k, prev[k], next[k])) kept[k] = prev[k];
  const dollarChanged = DOLLAR_KEYS.some((k) => prev[k] !== kept[k]);
  return { ...kept, dollarEditedAt: dollarChanged ? now.toISOString() : prev.dollarEditedAt };
}

/** Reset-to-defaults: the hardcoded defaults, stamped with the date they were set (spec §7.1). */
export function resetToDefaults(): StoredCostSettings {
  return { ...DEFAULT_COST_SETTINGS, dollarEditedAt: DEFAULTS_DATE };
}

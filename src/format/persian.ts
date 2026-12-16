/**
 * Persian number formatting and parsing (spec §4.3 "Number parsing", §5.1).
 * Pure: no DOM, no browser APIs.
 */

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/** Persian thousands separator (U+066C). */
export const THOUSANDS_SEPARATOR = '٬';
/** Persian decimal separator (U+066B). */
export const DECIMAL_SEPARATOR = '٫';
/** Real minus sign, so it is not confused with a hyphen in RTL text. */
const MINUS = '−';

/** Replace Latin digits with Persian ones and `.` with the Persian decimal separator. */
export function toPersianDigits(value: string | number): string {
  return String(value)
    .replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)]!)
    .replace(/\./g, DECIMAL_SEPARATOR);
}

function groupLatin(integerDigits: string): string {
  return integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Integer with Persian digits and `٬` grouping, e.g. 293000 → `۲۹۳٬۰۰۰`. */
export function formatGrouped(value: number): string {
  const rounded = Math.round(value);
  const sign = rounded < 0 ? MINUS : '';
  const grouped = groupLatin(String(Math.abs(rounded))).replace(/,/g, THOUSANDS_SEPARATOR);
  return sign + toPersianDigits(grouped);
}

/** Toman amount in millions with one decimal: 63_200_000 → `۶۳٫۲ میلیون`. */
export function formatMillions(toman: number): string {
  const millions = Math.abs(toman) / 1_000_000;
  const [intPart, fracPart] = millions.toFixed(1).split('.') as [string, string];
  const sign = toman < 0 && millions.toFixed(1) !== '0.0' ? MINUS : '';
  const grouped = groupLatin(intPart).replace(/,/g, THOUSANDS_SEPARATOR);
  return `${sign}${toPersianDigits(grouped)}${DECIMAL_SEPARATOR}${toPersianDigits(fracPart)} میلیون`;
}

/** Whole dollars with Persian digits: 215.7 → `۲۱۶`. */
export function formatDollars(dollars: number): string {
  return formatGrouped(dollars);
}

/** Characters stripped before parsing: separators, bidi marks, ZWNJ and whitespace. */
const STRIP = /[,٬‌‎‏؜\s]/g;

/**
 * Parse a number written with Persian, Arabic-Indic or Latin digits.
 * Strips `,`, `٬`, RLM/LRM/ALM and a trailing `تومان`. Accepts `.` or `٫` as
 * the decimal separator and a leading minus. Returns null for anything else
 * (e.g. `رایگان`, `همکف`).
 */
export function parsePersianNumber(text: string): number | null {
  let s = text.replace(/تومان/g, '');
  // Reject a stray trailing or doubled separator before stripping it.
  if (/[,٬]\s*$/.test(s.trim()) || /[,٬]{2}/.test(s)) return null;
  s = s.replace(STRIP, '');
  s = s
    .replace(/[۰-۹]/g, (d) => String(PERSIAN_DIGITS.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/^[−–]/, '-');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

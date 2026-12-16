import { describe, expect, it } from 'vitest';
import {
  formatDollars,
  formatGrouped,
  formatMillions,
  parsePersianNumber,
  toPersianDigits,
} from '@/src/format/persian';

describe('toPersianDigits', () => {
  it.each([
    ['0123456789', '۰۱۲۳۴۵۶۷۸۹'],
    ['T = 12', 'T = ۱۲'],
    ['63.2', '۶۳٫۲'],
    ['already ۱۲', 'already ۱۲'],
  ])('%s → %s', (input, expected) => {
    expect(toPersianDigits(input)).toBe(expected);
  });

  it('accepts numbers', () => {
    expect(toPersianDigits(1405)).toBe('۱۴۰۵');
  });
});

describe('formatMillions', () => {
  it.each([
    [63_200_000, '۶۳٫۲ میلیون'],
    [63_249_999, '۶۳٫۲ میلیون'],
    [63_250_000, '۶۳٫۳ میلیون'],
    [758_300_000, '۷۵۸٫۳ میلیون'],
    [0, '۰٫۰ میلیون'],
    [1_234_500_000, '۱٬۲۳۴٫۵ میلیون'],
    [-16_200_000, '−۱۶٫۲ میلیون'],
  ])('%d → %s', (input, expected) => {
    expect(formatMillions(input)).toBe(expected);
  });
});

describe('formatDollars', () => {
  it.each([
    [215.7, '۲۱۶'],
    [1234.4, '۱٬۲۳۴'],
    [0, '۰'],
  ])('%d → %s', (input, expected) => {
    expect(formatDollars(input)).toBe(expected);
  });
});

describe('formatGrouped', () => {
  it.each([
    [293000, '۲۹۳٬۰۰۰'],
    [100, '۱۰۰'],
    [100_000_000, '۱۰۰٬۰۰۰٬۰۰۰'],
  ])('%d → %s', (input, expected) => {
    expect(formatGrouped(input)).toBe(expected);
  });
});

describe('parsePersianNumber', () => {
  it.each<[string, number | null]>([
    ['‏۵۰۰,۰۰۰,۰۰۰ تومان', 500_000_000],
    ['۵۰۰٬۰۰۰٬۰۰۰', 500_000_000],
    ['٥٠٠,٠٠٠', 500_000],
    ['500,000,000', 500_000_000],
    ['  ۸۵ ', 85],
    ['1000', 1000],
    ['-1', -1],
    ['۶۱٫۵', 61.5],
    ['61.5', 61.5],
    ['۱۲ تومان', 12],
    ['‎۲۹۳٬۰۰۰‎', 293_000],
    ['رایگان', null],
    ['توافقی', null],
    ['', null],
    ['۱۲ب', null],
    ['1,2,', null],
    ['همکف', null],
  ])('%j → %j', (input, expected) => {
    expect(parsePersianNumber(input)).toBe(expected);
  });
});

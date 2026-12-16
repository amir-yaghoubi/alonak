import { describe, expect, it } from 'vitest';
import {
  applySave,
  dollarHint,
  formatField,
  formTextsFrom,
  isDirty,
  parseField,
  resetToDefaults,
  validateForm,
  type FieldKey,
} from '@/src/settings/costForm';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from '@/src/settings/defaults';
import { COST_SETTINGS_FALLBACK, type StoredCostSettings } from '@/src/settings/storage';

describe('parseField: digits and separators (spec §7.1)', () => {
  it.each<[FieldKey, string, number]>([
    ['dollarRateNow', '293000', 293_000],
    ['dollarRateNow', '۲۹۳٬۰۰۰', 293_000],
    ['dollarRateNow', '٢٩٣,٠٠٠', 293_000],
    ['dollarRateNow', ' 293,000 ', 293_000],
    ['dollarRateNow', '۲۹۳۰۰۰ تومان', 293_000],
    ['dollarRate6m', '10000', 10_000],
    ['dollarRate12m', '100,000,000', 100_000_000],
    ['leaseTermMonths', '۱۲', 12],
    ['leaseTermMonths', '1', 1],
    ['leaseTermMonths', '36', 36],
    // Percent fields are entered as percent and stored as fractions.
    ['depositCommissionRate', '0.5', 0.005],
    ['depositCommissionRate', '۰٫۵', 0.005],
    ['depositCommissionRate', '۰٫۵٪', 0.005],
    ['depositCommissionRate', '0.25%', 0.0025],
    ['depositCommissionRate', '0', 0],
    ['depositCommissionRate', '5', 0.05],
    ['rentCommissionRate', '25', 0.25],
    ['rentCommissionRate', '100', 1],
    ['rentCommissionRate', '12.5', 0.125],
    ['vatRate', '۱۰', 0.1],
    ['vatRate', '30', 0.3],
    ['vatRate', '0', 0],
  ])('%s %j → %d', (key, text, value) => {
    expect(parseField(key, text)).toEqual({ ok: true, value });
  });

  it.each<[FieldKey, string, string]>([
    ['dollarRateNow', '', 'این فیلد خالی است'],
    ['dollarRateNow', '   ', 'این فیلد خالی است'],
    ['dollarRateNow', 'abc', 'عدد معتبر نیست'],
    ['dollarRateNow', '293,', 'عدد معتبر نیست'],
    ['dollarRateNow', '9999', 'بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان'],
    ['dollarRateNow', '100000001', 'بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان'],
    ['dollarRate6m', '-293000', 'بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان'],
    ['dollarRate12m', '293000.5', 'باید عدد صحیح باشد'],
    ['leaseTermMonths', '0', 'بین ۱ و ۳۶ ماه'],
    ['leaseTermMonths', '37', 'بین ۱ و ۳۶ ماه'],
    ['leaseTermMonths', '12.5', 'باید عدد صحیح باشد'],
    ['depositCommissionRate', '5.01', 'بین ۰ و ۵ درصد'],
    ['depositCommissionRate', '-1', 'بین ۰ و ۵ درصد'],
    ['depositCommissionRate', '0.005', 'حداکثر دو رقم اعشار'],
    ['rentCommissionRate', '101', 'بین ۰ و ۱۰۰ درصد'],
    ['vatRate', '31', 'بین ۰ و ۳۰ درصد'],
    ['vatRate', '۱۰٪٪', 'عدد معتبر نیست'],
  ])('%s %j is rejected with %s', (key, text, error) => {
    expect(parseField(key, text)).toEqual({ ok: false, error });
  });
});

describe('formatField: reformat on blur', () => {
  it.each<[FieldKey, number, string]>([
    ['dollarRateNow', 293_000, '۲۹۳٬۰۰۰'],
    ['dollarRate12m', 100_000_000, '۱۰۰٬۰۰۰٬۰۰۰'],
    ['leaseTermMonths', 12, '۱۲'],
    ['depositCommissionRate', 0.005, '۰٫۵'],
    ['depositCommissionRate', 0.0025, '۰٫۲۵'],
    ['rentCommissionRate', 0.25, '۲۵'],
    ['rentCommissionRate', 0.125, '۱۲٫۵'],
    ['vatRate', 0.1, '۱۰'],
    ['vatRate', 0, '۰'],
  ])('%s %d → %s', (key, value, text) => {
    expect(formatField(key, value)).toBe(text);
  });

  it('round-trips every default', () => {
    const texts = formTextsFrom(DEFAULT_COST_SETTINGS);
    for (const [key, text] of Object.entries(texts) as [FieldKey, string][]) {
      expect(parseField(key, text)).toEqual({ ok: true, value: DEFAULT_COST_SETTINGS[key] });
    }
  });
});

describe('dollarHint', () => {
  it.each([
    ['293000', '= ۲۹۳ هزار تومان'],
    ['۲۹۳٬۰۰۰', '= ۲۹۳ هزار تومان'],
    ['1250000', '= ۱٬۲۵۰ هزار تومان'],
    ['293500', '= ۲۹۳٫۵ هزار تومان'],
    ['10000', '= ۱۰ هزار تومان'],
  ])('%j → %s', (text, hint) => {
    expect(dollarHint(text)).toBe(hint);
  });

  it.each(['', 'abc', '-5'])('%j has no hint', (text) => {
    expect(dollarHint(text)).toBeNull();
  });
});

describe('validateForm', () => {
  it('returns the Cost settings when every field is valid', () => {
    const r = validateForm(formTextsFrom(DEFAULT_COST_SETTINGS));
    expect(r).toEqual({ ok: true, values: DEFAULT_COST_SETTINGS, errors: {} });
  });

  it('any invalid field blocks save and reports per field', () => {
    const texts = { ...formTextsFrom(DEFAULT_COST_SETTINGS), leaseTermMonths: '40', vatRate: 'x' };
    const r = validateForm(texts);
    expect(r.ok).toBe(false);
    expect(r.errors).toEqual({ leaseTermMonths: 'بین ۱ و ۳۶ ماه', vatRate: 'عدد معتبر نیست' });
  });
});

describe('isDirty', () => {
  const saved = COST_SETTINGS_FALLBACK;

  it('is clean for the saved values, however they are written', () => {
    expect(isDirty(formTextsFrom(saved), saved)).toBe(false);
    expect(isDirty({ ...formTextsFrom(saved), dollarRateNow: '293000' }, saved)).toBe(false);
  });

  it('is dirty for a changed value', () => {
    expect(isDirty({ ...formTextsFrom(saved), leaseTermMonths: '24' }, saved)).toBe(true);
  });

  it('is dirty for an invalid field', () => {
    expect(isDirty({ ...formTextsFrom(saved), vatRate: '' }, saved)).toBe(true);
  });
});

describe('applySave: dollarEditedAt (spec §7.2)', () => {
  const prev: StoredCostSettings = { ...COST_SETTINGS_FALLBACK, dollarEditedAt: '2026-01-01T00:00:00.000Z' };
  const now = new Date('2026-12-20T10:00:00.000Z');

  it.each(['dollarRateNow', 'dollarRate6m', 'dollarRate12m'] as const)('a %s change bumps the stamp', (key) => {
    const next = applySave(prev, { ...DEFAULT_COST_SETTINGS, [key]: 700_000 }, now);
    expect(next.dollarEditedAt).toBe(now.toISOString());
    expect(next[key]).toBe(700_000);
  });

  it.each(['leaseTermMonths', 'depositCommissionRate', 'rentCommissionRate', 'vatRate'] as const)(
    'a %s change keeps the stamp',
    (key) => {
      const next = applySave(prev, { ...DEFAULT_COST_SETTINGS, [key]: 0 }, now);
      expect(next.dollarEditedAt).toBe(prev.dollarEditedAt);
      expect(next[key]).toBe(0);
    },
  );
});

describe('resetToDefaults', () => {
  it('restores the defaults stamped with defaultsDate', () => {
    expect(resetToDefaults()).toEqual({ ...DEFAULT_COST_SETTINGS, dollarEditedAt: DEFAULTS_DATE });
  });
});

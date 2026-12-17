import { describe, expect, it } from 'vitest';
import {
  applySave,
  commissionConversionHint,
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
    ['commissionConversionRate', '3', 0.03],
    ['commissionConversionRate', '۳', 0.03],
    ['commissionConversionRate', '۲٫۵٪', 0.025],
    ['commissionConversionRate', '0.25%', 0.0025],
    ['commissionConversionRate', '0', 0],
    ['commissionConversionRate', '10', 0.1],
    ['commissionShare', '25', 0.25],
    ['commissionShare', '100', 1],
    ['commissionShare', '33.33', 0.3333],
    ['commissionShare', '0', 0],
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
    ['commissionConversionRate', '10.01', 'بین ۰ و ۱۰ درصد'],
    ['commissionConversionRate', '-1', 'بین ۰ و ۱۰ درصد'],
    ['commissionConversionRate', '0.005', 'حداکثر دو رقم اعشار'],
    ['commissionShare', '101', 'بین ۰ و ۱۰۰ درصد'],
    ['commissionShare', '33.333', 'حداکثر دو رقم اعشار'],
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
    ['commissionConversionRate', 0.03, '۳'],
    ['commissionConversionRate', 0.0025, '۰٫۲۵'],
    ['commissionShare', 0.25, '۲۵'],
    ['commissionShare', 0.125, '۱۲٫۵'],
    ['commissionShare', 1 / 3, '۳۳٫۳۳'],
    ['vatRate', 0.1, '۱۰'],
    ['vatRate', 0, '۰'],
  ])('%s %d → %s', (key, value, text) => {
    expect(formatField(key, value)).toBe(text);
  });

  it('round-trips every default (Commission share to its two shown decimals)', () => {
    const texts = formTextsFrom(DEFAULT_COST_SETTINGS);
    for (const [key, text] of Object.entries(texts) as [FieldKey, string][]) {
      const want = key === 'commissionShare' ? 0.3333 : DEFAULT_COST_SETTINGS[key];
      expect(parseField(key, text)).toEqual({ ok: true, value: want });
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
    expect(r).toEqual({ ok: true, values: { ...DEFAULT_COST_SETTINGS, commissionShare: 0.3333 }, errors: {} });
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

  it.each(['leaseTermMonths', 'commissionConversionRate', 'commissionShare', 'vatRate'] as const)(
    'a %s change keeps the stamp',
    (key) => {
      const next = applySave(prev, { ...DEFAULT_COST_SETTINGS, [key]: 0 }, now);
      expect(next.dollarEditedAt).toBe(prev.dollarEditedAt);
      expect(next[key]).toBe(0);
    },
  );
});

describe('a rounded percent (Commission share 1/3 shown as ۳۳٫۳۳)', () => {
  const saved: StoredCostSettings = { ...COST_SETTINGS_FALLBACK };

  it('is not a change: the form is clean and save keeps the exact 1/3', () => {
    const texts = formTextsFrom(saved);
    expect(texts.commissionShare).toBe('۳۳٫۳۳');
    expect(isDirty(texts, saved)).toBe(false);
    const v = validateForm({ ...texts, leaseTermMonths: '24' });
    expect(v.ok).toBe(true);
    const next = applySave(saved, v.values!, new Date());
    expect(next.commissionShare).toBe(1 / 3);
    expect(next.leaseTermMonths).toBe(24);
  });

  it('a real edit is a change', () => {
    const texts = { ...formTextsFrom(saved), commissionShare: '25' };
    expect(isDirty(texts, saved)).toBe(true);
    expect(applySave(saved, validateForm(texts).values!, new Date()).commissionShare).toBe(0.25);
  });
});

describe('commissionConversionHint', () => {
  it('shows the rent one million of Deposit counts as', () => {
    expect(commissionConversionHint('3')).toBe('= ۳۰ هزار تومان اجاره به ازای هر ۱ میلیون ودیعه');
    expect(commissionConversionHint('۲٫۵')).toBe('= ۲۵ هزار تومان اجاره به ازای هر ۱ میلیون ودیعه');
    expect(commissionConversionHint('abc')).toBeNull();
  });
});

describe('resetToDefaults', () => {
  it('restores the defaults stamped with defaultsDate', () => {
    expect(resetToDefaults()).toEqual({ ...DEFAULT_COST_SETTINGS, dollarEditedAt: DEFAULTS_DATE });
  });
});

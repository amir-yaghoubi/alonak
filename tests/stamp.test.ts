import { describe, expect, it } from 'vitest';
import { DEFAULTS_DATE } from '@/src/settings/defaults';
import { describeDollarStamp, STALE_AFTER_DAYS } from '@/src/settings/stamp';

describe('describeDollarStamp (spec §7.2)', () => {
  const edited = '2026-12-16T00:00:00.000Z';

  it.each([
    ['2026-12-16T05:00:00Z', 'امروز', false],
    ['2026-12-17T01:00:00Z', '۱ روز پیش', false],
    ['2026-12-19T12:00:00Z', '۳ روز پیش', false],
    ['2027-01-15T00:00:00Z', '۳۰ روز پیش', false],
    ['2027-01-16T00:00:00Z', '۳۱ روز پیش', true],
    ['2027-06-16T00:00:00Z', '۱۸۲ روز پیش', true],
  ])('at %s says %s (stale: %s)', (now, relative, stale) => {
    const s = describeDollarStamp(edited, new Date(now));
    expect(s.relative).toBe(relative);
    expect(s.stale).toBe(stale);
  });

  it('gives the absolute Jalali date', () => {
    expect(describeDollarStamp(edited, new Date('2026-12-20T00:00:00Z')).jalali).toBe('۲۵ آذر ۱۴۰۵');
  });

  it('treats a future stamp (clock skew between synced browsers) as today', () => {
    expect(describeDollarStamp(edited, new Date('2026-12-10T00:00:00Z')).relative).toBe('امروز');
  });

  it('treats an unreadable stamp as stale', () => {
    const s = describeDollarStamp('garbage', new Date('2026-12-20T00:00:00Z'));
    expect(s.stale).toBe(true);
    expect(s.relative).toBe('نامعلوم');
  });

  it('the defaults date goes amber after 30 days', () => {
    const later = new Date(new Date(DEFAULTS_DATE).getTime() + (STALE_AFTER_DAYS + 1) * 86_400_000);
    expect(describeDollarStamp(DEFAULTS_DATE, later).stale).toBe(true);
  });
});

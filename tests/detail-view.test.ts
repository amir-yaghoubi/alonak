import { describe, expect, it } from 'vitest';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import { assumptions, detailFigures } from '@/src/ui/detailView';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(r.status);
  return r.listing;
};
const golden: ParsedListing = {
  ...listing('fixed-split'),
  area: { text: '۷۰', value: 70 },
  price: { deposit: 700_000_000, rent: 45_000_000, sentinel: null, convertible: false, lowEnd: null, highEnd: null },
};

describe('detailFigures', () => {
  it('formats the golden case', () => {
    expect(detailFigures(golden, COST_SETTINGS_FALLBACK)).toEqual({
      kind: 'figures',
      headline: '۶۳٫۲ میلیون',
      dollars: '۲۱۶',
      perM2: '۰٫۹ میلیون',
      total: '۷۵۸٫۳ میلیون',
      term: '۱۲ ماه',
      breakdown: [
        { label: 'اجارهٔ واقعی', value: '۳۸۴٫۰ میلیون' },
        { label: 'کمیسیون', value: '۱۶٫۲ میلیون' },
        { label: 'فرسایش ودیعه', value: '۳۵۸٫۲ میلیون' },
      ],
    });
  });

  it('hides per-m² when the area is missing', () => {
    const f = detailFigures(listing('optional-missing-edited'), COST_SETTINGS_FALLBACK);
    expect(f.kind === 'figures' && f.perM2).toBeNull();
  });

  it('recomputes for other Cost settings', () => {
    const f = detailFigures(golden, { ...COST_SETTINGS_FALLBACK, leaseTermMonths: 24 });
    expect(f.kind === 'figures' && f.term).toBe('۲۴ ماه');
    expect(f.kind === 'figures' && f.headline).not.toBe('۶۳٫۲ میلیون');
  });

  it('shows the reason for a price sentinel', () => {
    const f = detailFigures(
      { ...golden, price: { ...golden.price, rent: null, sentinel: { field: 'rent', kind: 'negotiable' } } },
      COST_SETTINGS_FALLBACK,
    );
    expect(f).toEqual({ kind: 'sentinel', reason: 'اجاره توافقی' });
  });
});

describe('assumptions', () => {
  it('summarises T and the Dollar rate scenario', () => {
    const a = assumptions(COST_SETTINGS_FALLBACK, new Date('2026-12-19T12:00:00Z'));
    expect(a.text).toBe('\u2066T = ۱۲\u2069 ماه · دلار ۲۹۳ ← ۴۵۰ ← ۶۰۰ هزار');
    expect(a.edited).toBe('ویرایش ۳ روز پیش');
  });

  it('says today for a fresh edit', () => {
    expect(assumptions(COST_SETTINGS_FALLBACK, new Date('2026-12-16T05:00:00Z')).edited).toBe('ویرایش امروز');
  });

  it('turns the stamp amber after 30 days (spec §7.2)', () => {
    expect(assumptions(COST_SETTINGS_FALLBACK, new Date('2027-01-15T00:00:00Z')).stale).toBe(false);
    const late = assumptions(COST_SETTINGS_FALLBACK, new Date('2027-01-16T00:00:00Z'));
    expect(late.stale).toBe(true);
    expect(late.edited).toBe('ویرایش ۳۱ روز پیش');
  });
});

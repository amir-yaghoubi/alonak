import { describe, expect, it } from 'vitest';
import { detectPage, samePage } from '@/src/divar/pages';

describe('detectPage (spec §4.1)', () => {
  it.each([
    ['/v/%D8%A7%D8%AC%D8%A7%D8%B1%D9%87/waicLsMj', { kind: 'detail', token: 'waicLsMj' }],
    ['/v/x/wa-_9Zz', { kind: 'detail', token: 'wa-_9Zz' }],
    ['/v/slug/waicLsMj/', { kind: 'detail', token: 'waicLsMj' }],
    ['/s/tehran/rent-apartment', { kind: 'list' }],
    ['/s/tehran/rent-apartment/saadat-abad', { kind: 'list' }],
    ['/s/karaj/rent-apartment', { kind: 'list' }],
    ['/s/tehran/buy-apartment', { kind: 'other' }],
    ['/s/tehran', { kind: 'other' }],
    ['/', { kind: 'other' }],
    ['/v/only-one-segment', { kind: 'other' }],
  ])('%s', (pathname, expected) => {
    expect(detectPage(pathname)).toEqual(expected);
  });
});

describe('samePage', () => {
  it('List pages stay mounted across filter / query changes', () => {
    expect(samePage(detectPage('/s/tehran/rent-apartment'), detectPage('/s/tehran/rent-apartment/abshar'))).toBe(true);
  });
  it('another Listing is a new Detail page', () => {
    expect(samePage(detectPage('/v/a/tok1'), detectPage('/v/a/tok1/'))).toBe(true);
    expect(samePage(detectPage('/v/a/tok1'), detectPage('/v/b/tok2'))).toBe(false);
  });
  it('kinds differ', () => {
    expect(samePage(detectPage('/v/a/tok1'), detectPage('/s/tehran/rent-apartment'))).toBe(false);
  });
});

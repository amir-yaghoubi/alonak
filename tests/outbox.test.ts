import { describe, expect, it } from 'vitest';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { baselinePrice, coalesce, savedView, type Outbox } from '@/src/sheet/outbox';
import type { SavedState } from '@/src/sheet/savedState';
import type { RowSummary } from '@/src/shared/sheetSchema';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const L = listing('fixed-split');
const AT = '2026-12-20T10:00:00.000Z';

const row = (over: Partial<RowSummary> = {}): RowSummary => ({
  token: 'AaBb12',
  note: 'old note',
  updatedAt: AT,
  removedAt: null,
  price: { deposit: 1, rent: 2, sentinel: null, convertible: false, lowEnd: null, highEnd: null },
  ...over,
});
const state = (rows: RowSummary[]): SavedState => ({
  fetchedAt: AT,
  rows: Object.fromEntries(rows.map((r) => [r.token, r])),
});

describe('coalesce (one entry per token, latest wins)', () => {
  it('turns a request into an entry', () => {
    const e = coalesce(undefined, { kind: 'save', token: 'AaBb12', listing: L }, { id: 'a', now: AT });
    expect(e).toEqual({ id: 'a', type: 'save', token: 'AaBb12', inputs: L, queuedAt: AT });
  });

  it('save then unsave leaves one unsave', () => {
    const save = coalesce(undefined, { kind: 'save', token: 'AaBb12', listing: L }, { id: 'a', now: AT });
    const e = coalesce(save, { kind: 'unsave', token: 'AaBb12' }, { id: 'b', now: AT });
    expect(e).toMatchObject({ id: 'b', type: 'unsave', inputs: null });
    expect(e.note).toBeUndefined();
  });

  it('carries an unsent Note forward through later writes until one replaces it', () => {
    const note = coalesce(undefined, { kind: 'note', token: 'AaBb12', listing: L, note: 'n1' }, { id: 'a', now: AT });
    const unsave = coalesce(note, { kind: 'unsave', token: 'AaBb12' }, { id: 'b', now: AT });
    const save = coalesce(unsave, { kind: 'save', token: 'AaBb12', listing: L }, { id: 'c', now: AT });
    expect(save).toMatchObject({ type: 'save', note: 'n1', inputs: L });
    const note2 = coalesce(save, { kind: 'note', token: 'AaBb12', listing: L, note: '' }, { id: 'd', now: AT });
    expect(note2.note).toBe('');
  });
});

describe('savedView (what a card shows)', () => {
  it('not saved without a row or entry', () => {
    expect(savedView('AaBb12', state([]), {})).toEqual({ saved: false, note: '', pending: false });
  });

  it('a cached row is saved, with its Note', () => {
    expect(savedView('AaBb12', state([row()]), {})).toEqual({ saved: true, note: 'old note', pending: false });
  });

  it('a Removed row shows as not saved and hides its Note', () => {
    expect(savedView('AaBb12', state([row({ removedAt: AT })]), {})).toEqual({
      saved: false,
      note: '',
      pending: false,
    });
  });

  it('a pending entry wins over the cache', () => {
    const outbox: Outbox = {
      AaBb12: { id: 'a', type: 'unsave', token: 'AaBb12', inputs: null, queuedAt: AT },
    };
    expect(savedView('AaBb12', state([row()]), outbox)).toEqual({ saved: false, note: '', pending: true });
    outbox.AaBb12 = { id: 'b', type: 'note', token: 'AaBb12', inputs: L, note: 'new', queuedAt: AT };
    expect(savedView('AaBb12', state([row({ removedAt: AT })]), outbox)).toEqual({
      saved: true,
      note: 'new',
      pending: true,
    });
  });

  it('a pending save without a Note restores the cached Note (re-saving a Removed listing)', () => {
    const outbox: Outbox = { AaBb12: { id: 'a', type: 'save', token: 'AaBb12', inputs: L, queuedAt: AT } };
    expect(savedView('AaBb12', state([row({ removedAt: AT })]), outbox).note).toBe('old note');
  });
});

describe('baselinePrice (for the Price change check, spec §8.6)', () => {
  it('is the pending entry’s inputs, else the cached row’s recorded price, else null', () => {
    expect(baselinePrice('AaBb12', state([]), {})).toBeNull();
    expect(baselinePrice('AaBb12', state([row()]), {})).toEqual(row().price);
    const outbox: Outbox = { AaBb12: { id: 'a', type: 'save', token: 'AaBb12', inputs: L, queuedAt: AT } };
    expect(baselinePrice('AaBb12', state([row()]), outbox)).toEqual(L.price);
  });
});

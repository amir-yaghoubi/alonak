/**
 * Price change contract (spec §8.6, §11): the real writer and sheet client into the
 * real script core. The recorded price read back from the sheet must equal the
 * parsed inputs that were saved, or every Saved listing would be flagged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { outboxItem } from '@/src/sheet/outbox';
import { priceChangeFor } from '@/src/sheet/priceChange';
import { savedStateItem } from '@/src/sheet/savedState';
import { createSheetWriter, type SheetWriter } from '@/src/sheet/writer';
import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
import { HEADERS, type ColumnKey } from '@/src/shared/sheetSchema';
import { createSheetHarness, type SheetHarness } from './support/sheetHarness';
import { loadJson } from './fixtures';

const listing = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const L = listing('fixed-split');
const T1 = new Date('2026-12-20T10:00:00.000Z');
const T2 = new Date('2026-12-21T10:00:00.000Z');

let h: SheetHarness;
let writer: SheetWriter;

function cell(token: string, key: ColumnKey) {
  const head = h.store.main[0]!;
  const r = h.store.main.find((row, i) => i > 0 && row[head.indexOf(HEADERS.token)] === token);
  return r?.[head.indexOf(HEADERS[key])];
}

async function flagFor(token: string, current: ParsedListing | null) {
  return priceChangeFor(token, current?.price ?? null, await savedStateItem.getValue(), await outboxItem.getValue());
}

/** A fresh `list` into the cache, as the 5-minute refresh does. */
async function relist() {
  await savedStateItem.setValue({ fetchedAt: null, rows: {} });
  await writer.refreshIfStale(0);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T1);
  fakeBrowser.reset();
  h = createSheetHarness({ now: () => new Date() });
  await sheetConnectionItem.setValue(h.connection);
  writer = createSheetWriter({
    client: h.client,
    connectionItem: sheetConnectionItem,
    settingsItem: costSettingsItem,
    savedStateItem,
    outboxItem,
    now: () => new Date(),
  });
});

afterEach(() => vi.useRealTimers());

describe('Price change against the sheet (spec §8.6)', () => {
  it.each([
    'fixed-split',
    'full-deposit',
    'convertible-slider',
    'convertible-slider-token-rent',
    'convertible-no-slider-edited',
    'sentinel-deposit-negotiable',
    'sentinel-rent-swap-edited',
    'sentinel-slider-unspecified-edited',
  ])('%s: the recorded price round-trips through upsert and list, so a saved Listing is not flagged', async (name) => {
    const l = listing(name);
    await writer.write({ kind: 'save', token: 'AaBb12', listing: l });
    expect(await flagFor('AaBb12', l)).toBeNull();
    await relist();
    expect((await savedStateItem.getValue()).rows.AaBb12!.price).toEqual(l.price);
    expect(await flagFor('AaBb12', l)).toBeNull();
  });

  it('flags against the cache, and a refresh clears the marker and records the history', async () => {
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    const moved: ParsedListing = { ...L, price: { ...L.price, rent: L.price.rent! + 1_000_000 } };
    await relist();
    expect(await flagFor('AaBb12', moved)).toMatchObject({ before: L.price, after: moved.price, splitChanged: true });

    vi.setSystemTime(T2);
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: moved })).toEqual({ status: 'synced' });
    expect(await flagFor('AaBb12', moved)).toBeNull();
    expect(cell('AaBb12', 'rent')).toBe(moved.price.rent);
    expect(cell('AaBb12', 'prevRent')).toBe(L.price.rent);
    expect(cell('AaBb12', 'prevDeposit')).toBe(L.price.deposit);
    expect(cell('AaBb12', 'priceChangedAt')).toEqual(T2);
  });

  it('a refresh that fails retryably is queued; the pending entry is the baseline, so it is not flagged', async () => {
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    const moved: ParsedListing = { ...L, price: { ...L.price, deposit: L.price.deposit! - 50_000_000 } };
    h.fail('network');
    expect(await writer.write({ kind: 'save', token: 'AaBb12', listing: moved })).toEqual({ status: 'queued' });
    expect(await flagFor('AaBb12', moved)).toBeNull();
    // The cached row still holds the old price; against it the old data now differs.
    expect(await flagFor('AaBb12', L)).toMatchObject({ before: moved.price });
  });

  it('a Note save at a changed price also records the history; the Note is kept', async () => {
    await writer.write({ kind: 'note', token: 'AaBb12', listing: L, note: 'نزدیک مترو' });
    const moved: ParsedListing = { ...L, price: { ...L.price, rent: L.price.rent! * 2 } };
    await writer.write({ kind: 'note', token: 'AaBb12', listing: moved, note: 'گران شد' });
    expect(cell('AaBb12', 'prevRent')).toBe(L.price.rent);
    expect(cell('AaBb12', 'note')).toBe('گران شد');
  });

  it('a Removed listing is never flagged', async () => {
    await writer.write({ kind: 'save', token: 'AaBb12', listing: L });
    await writer.write({ kind: 'unsave', token: 'AaBb12' });
    const moved: ParsedListing = { ...L, price: { ...L.price, rent: 1 } };
    expect(await flagFor('AaBb12', moved)).toBeNull();
  });
});

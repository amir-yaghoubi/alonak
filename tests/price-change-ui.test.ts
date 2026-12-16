// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import type { ParsedListing } from '@/src/divar/types';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import ListBand from '@/src/ui/ListBand.svelte';
import { loadJson } from './fixtures';
import { AT, fakeSaves, summary, watchable } from './support/saveSources';

const TOKEN = 'waicLsMj';

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

const parsed = (name: string): ParsedListing => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return r.listing;
};
const L = parsed('fixed-split');
const OLD = { ...L.price, rent: L.price.rent! - 2_000_000 };

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

function render(kind: 'band' | 'panel', result: DetailFetchResult, saves = fakeSaves()) {
  target = document.createElement('div');
  document.body.append(target);
  const common = {
    token: TOKEN,
    load: () => Promise.resolve(result),
    settings: watchable(COST_SETTINGS_FALLBACK),
    saves: saves.sources,
    onOpenSettings: vi.fn(),
  };
  app =
    kind === 'band'
      ? mount(ListBand, {
          target,
          props: { ...common, pause: watchable<number | null>(null), whenVisible: (cb: () => void) => cb() },
        })
      : mount(DetailPanel, { target, props: common });
  return saves;
}

const refreshBtn = () => target.querySelector<HTMLButtonElement>('[data-act="price-refresh"]');

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
});

describe.each(['band', 'panel'] as const)('Price change on the %s (spec §8.6)', (kind) => {
  it('flags a saved Listing whose price moved; refreshing saves it and the marker clears', async () => {
    const saves = render(kind, { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: OLD })] }));
    await settle();
    expect(refreshBtn()).not.toBeNull();
    expect(target.textContent).toContain(kind === 'band' ? 'قیمت تغییر کرده' : 'قیمت از زمان ذخیره تغییر کرده');
    refreshBtn()!.click();
    await settle();
    expect(saves.write).toHaveBeenCalledWith({ kind: 'save', token: TOKEN, listing: L });
    expect(refreshBtn()).toBeNull();
  });

  it('is not flagged when the price matches, when not saved, or when Removed', async () => {
    render(kind, { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: L.price })] }));
    await settle();
    expect(refreshBtn()).toBeNull();
    unmount(app!);
    target.remove();
    render(kind, { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: OLD, removedAt: AT })] }));
    await settle();
    expect(refreshBtn()).toBeNull();
  });

  it('never flags the renter’s own unsent save', async () => {
    const outbox = { [TOKEN]: { id: 'x', type: 'save' as const, token: TOKEN, inputs: L, queuedAt: AT } };
    render(kind, { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: OLD })], outbox }));
    await settle();
    expect(refreshBtn()).toBeNull();
  });

  it('is not flagged on a Broken or Gone card', async () => {
    render(kind, { status: 'broken', reason: 'x' } as DetailFetchResult, fakeSaves({ rows: [summary(TOKEN, { price: OLD })] }));
    await settle();
    expect(refreshBtn()).toBeNull();
  });
});

describe('Detail block contents', () => {
  it('shows old ← new and the Real monthly cost delta', async () => {
    render('panel', { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: OLD })] }));
    await settle();
    const block = target.querySelector('[data-block="price-change"]')!;
    expect(block.textContent).toContain('اجاره');
    expect(block.textContent).toContain('←');
    expect(block.textContent).toMatch(/هزینهٔ واقعی ماهانه: \+/);
  });

  it('the List chip tooltip shows old ← new', async () => {
    render('band', { status: 'ok', listing: L }, fakeSaves({ rows: [summary(TOKEN, { price: OLD })] }));
    await settle();
    expect(refreshBtn()!.title).toMatch(/^ودیعه .* ← .* · اجاره .* ← /);
  });
});

// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import type { PriceInputs } from '@/src/divar/types';
import { parseListing } from '@/src/divar/parseListing';
import type { SheetConnection } from '@/src/sheet/client';
import { COST_SETTINGS_FALLBACK, type StoredCostSettings } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import { loadJson } from './fixtures';
import { fakeSaves, summary, watchable } from './support/saveSources';

const TOKEN = 'waicLsMj';
const CONN: SheetConnection = { url: 'https://script.google.com/macros/s/x/exec', secret: 's' };

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

const fixedPrice = (rent: number): PriceInputs => ({
  deposit: 0,
  rent,
  sentinel: null,
  convertible: false,
  lowEnd: null,
  highEnd: null,
});

/** Saved listings far cheaper and far dearer than any fixture, so the rank is known. */
const POOL = [
  summary('a', { price: fixedPrice(1) }),
  summary('b', { price: fixedPrice(1_000_000_000) }),
  summary('c', { price: fixedPrice(2_000_000_000) }),
];

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

function render(
  result: DetailFetchResult,
  opts: { rows?: typeof POOL; connection?: SheetConnection | null; settings?: ReturnType<typeof watchable<StoredCostSettings>> } = {},
) {
  const saves = fakeSaves({ rows: opts.rows ?? POOL });
  const connection = watchable<SheetConnection | null>(opts.connection === undefined ? CONN : opts.connection);
  const settings = opts.settings ?? watchable(COST_SETTINGS_FALLBACK);
  target = document.createElement('div');
  document.body.append(target);
  app = mount(DetailPanel, {
    target,
    props: {
      token: TOKEN,
      load: () => Promise.resolve(result),
      settings,
      saves: { ...saves.sources, connection },
      onOpenSettings: () => {},
    },
  });
  return { saves, connection, settings };
}

const ok = (name: string): DetailFetchResult => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return { status: 'ok', listing: r.listing };
};
const line = () => target.querySelector('[data-al="compare"]')?.textContent?.trim() ?? null;

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
});

describe('Comparison line on the Detail panel (spec §8.7, §5.3 item 3)', () => {
  it('shows the rank under Real cost over T, before the breakdown', async () => {
    render(ok('fixed-split'));
    await settle();
    expect(line()).toMatch(/^رتبه ۲ از ۳ ذخیره‌شده · .+ میلیون گران‌تر از ارزان‌ترین$/);
    const el = target.querySelector('[data-al="compare"]')!;
    expect(el.previousElementSibling?.classList.contains('al-total')).toBe(true);
  });

  it('is hidden with no sheet connected, and appears on connect', async () => {
    const { connection } = render(ok('fixed-split'), { connection: null });
    await settle();
    expect(line()).toBeNull();
    connection.set(CONN);
    await settle();
    expect(line()).not.toBeNull();
  });

  it('is hidden below 3 other Saved listings and recomputes on a cache refresh', async () => {
    const { saves } = render(ok('fixed-split'), { rows: POOL.slice(0, 2) });
    await settle();
    expect(line()).toBeNull();
    saves.savedState.set({ fetchedAt: 'x', rows: Object.fromEntries(POOL.map((r) => [r.token, r])) });
    await settle();
    expect(line()).not.toBeNull();
  });

  it('is hidden for a sentinel Listing', async () => {
    render(ok('sentinel-deposit-negotiable'));
    await settle();
    expect(line()).toBeNull();
  });

  it('is hidden on a Broken card', async () => {
    render({ status: 'broken', reason: 'x' } as DetailFetchResult);
    await settle();
    expect(line()).toBeNull();
  });

  it('recomputes on a Cost settings change', async () => {
    const settings = watchable(COST_SETTINGS_FALLBACK);
    render(ok('fixed-split'), { settings });
    await settle();
    const before = line();
    settings.set({ ...COST_SETTINGS_FALLBACK, leaseTermMonths: 3 });
    await settle();
    expect(line()).not.toBe(before);
  });
});

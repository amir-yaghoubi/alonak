// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDetailPlacement,
  DETAIL_SETTLE_MS,
  FALLBACK_ATTR,
  findDetailAnchor,
  findFallbackAnchor,
  placeDetailPanel,
} from '@/src/divar/anchors';
import { syncAnchor } from '@/src/divar/anchorTracker';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import { loadHtml, loadJson } from './fixtures';
import { fakeSaves } from './support/saveSources';

const MARKER = 'جای‌گذاری جایگزین';
const PRICE_TITLES = ['ودیعه', 'اجارهٔ ماهانه', 'ودیعه و اجاره'];

function loadPage(name: string) {
  document.documentElement.innerHTML = new DOMParser()
    .parseFromString(loadHtml(name), 'text/html')
    .documentElement.innerHTML;
}
function removePriceRows() {
  for (const r of document.querySelectorAll('.kt-unexpandable-row')) {
    const t = r.querySelector('.kt-unexpandable-row__title')?.textContent?.trim() ?? '';
    if (PRICE_TITLES.includes(t)) r.remove();
  }
}
const description = () => [...document.querySelectorAll('main h2')].find((h) => h.textContent === 'توضیحات')!;
const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

const ok = (): DetailFetchResult => {
  const r = parseListing(loadJson('fixed-split'));
  if (r.status !== 'listing') throw new Error('fixture');
  return { status: 'ok', listing: r.listing };
};

/** A tracker over a plain host element: what the content script does with a shadow UI. */
function tracker(placement: ReturnType<typeof createDetailPlacement>, host: Element) {
  let mounted = false;
  const o = {
    find: placement.find,
    host: () => (mounted ? host : null),
    mount: (a: Element) => {
      placement.place(a, host);
      mounted = true;
    },
    move: placement.place,
    unmount: () => {
      host.remove();
      mounted = false;
    },
  };
  return () => syncAnchor(o);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('Detail fallback anchor (spec §4.6)', () => {
  beforeEach(() => loadPage('detail-page'));

  it('is the top of the main column, before the description', () => {
    const anchor = findFallbackAnchor(document)!;
    expect(anchor).not.toBeNull();
    expect(anchor.closest('main')).not.toBeNull();
    const host = document.createElement('alonak-detail');
    placeDetailPanel(anchor, host);
    expect(follows(host, description())).toBe(true);
  });

  it('skips our own host, so the anchor is stable once placed', () => {
    const host = document.createElement('alonak-detail');
    placeDetailPanel(findFallbackAnchor(document)!, host);
    expect(findFallbackAnchor(document)!.nextElementSibling).toBe(host);
  });
});

describe('Detail placement', () => {
  it('uses the price rows when they are there and raises nothing', () => {
    loadPage('detail-page');
    const onBroken = vi.fn();
    const p = createDetailPlacement({ root: document, onBroken, onFallbackChange: () => {} });
    p.listingLoaded(ok());
    vi.advanceTimersByTime(DETAIL_SETTLE_MS * 2);
    expect(p.find()).toBe(findDetailAnchor(document));
    expect(onBroken).not.toHaveBeenCalled();
    p.stop();
  });

  it('waits for the Listing before falling back', () => {
    loadPage('detail-page');
    removePriceRows();
    const onBroken = vi.fn();
    const p = createDetailPlacement({ root: document, onBroken, onFallbackChange: () => {} });
    expect(p.find()).toBeNull();
    vi.advanceTimersByTime(DETAIL_SETTLE_MS * 2);
    expect(p.find()).toBeNull();
    expect(onBroken).not.toHaveBeenCalled();
    p.stop();
  });

  it.each<DetailFetchResult>([
    { status: 'not-rental', category: 'apartment-sell' },
    { status: 'gone' },
    { status: 'failed', reason: 'x' },
    { status: 'broken', reason: 'no price rows' },
  ])('does not fall back for a $status result', (result) => {
    loadPage('detail-page');
    removePriceRows();
    const onBroken = vi.fn();
    const p = createDetailPlacement({ root: document, onBroken, onFallbackChange: () => {} });
    p.listingLoaded(result);
    vi.advanceTimersByTime(DETAIL_SETTLE_MS * 2);
    expect(p.find()).toBeNull();
    expect(onBroken).not.toHaveBeenCalled();
    p.stop();
  });

  it('does not fall back when the price rows render late', () => {
    loadPage('detail-page');
    const rows = document.querySelector('.post-page__section--padded')!;
    const saved = rows.innerHTML;
    removePriceRows();
    const onBroken = vi.fn();
    const p = createDetailPlacement({ root: document, onBroken, onFallbackChange: () => {} });
    p.listingLoaded(ok());
    vi.advanceTimersByTime(DETAIL_SETTLE_MS - 1);
    rows.innerHTML = saved;
    vi.advanceTimersByTime(1);
    expect(onBroken).not.toHaveBeenCalled();
    p.stop();
  });

  it('without price rows, renders the panel at the fallback with the marker and raises the state', async () => {
    loadPage('detail-page');
    removePriceRows();
    const onBroken = vi.fn();
    const fallback = writable(false);
    const host = document.createElement('alonak-detail');
    const p = createDetailPlacement({
      root: document,
      onBroken,
      onFallbackChange: (on) => fallback.set(on),
      resync: () => sync(),
    });
    const sync = tracker(p, host);
    const app = mount(DetailPanel, {
      target: host,
      props: {
        token: 'waicLsMj',
        load: async () => {
          const r = ok();
          p.listingLoaded(r);
          return r;
        },
        settings: { getValue: async () => COST_SETTINGS_FALLBACK, watch: () => () => {} },
        onOpenSettings: () => {},
        saves: fakeSaves().sources,
        fallback,
      },
    });
    sync();
    expect(host.isConnected).toBe(false);
    await vi.advanceTimersByTimeAsync(DETAIL_SETTLE_MS);
    flushSync();

    expect(host.isConnected).toBe(true);
    expect(host.closest('main')).not.toBeNull();
    expect(follows(host, description())).toBe(true);
    expect(host.hasAttribute(FALLBACK_ATTR)).toBe(true);
    expect(host.textContent).toContain(MARKER);
    expect(host.textContent).toContain('در ماه'); // the panel still shows the figures
    expect(onBroken).toHaveBeenCalledTimes(1);

    // Re-syncs keep it in place and do not raise again.
    sync();
    vi.advanceTimersByTime(DETAIL_SETTLE_MS * 2);
    expect(onBroken).toHaveBeenCalledTimes(1);
    void unmount(app);
    p.stop();
  });

  it('moves back under the price rows and drops the marker when they appear', () => {
    loadPage('detail-page');
    const section = document.querySelector('.post-page__section--padded')!;
    const saved = section.innerHTML;
    removePriceRows();
    const changes: boolean[] = [];
    const host = document.createElement('alonak-detail');
    const p = createDetailPlacement({ root: document, onBroken: () => {}, onFallbackChange: (on) => changes.push(on) });
    const sync = tracker(p, host);
    p.listingLoaded(ok());
    vi.advanceTimersByTime(DETAIL_SETTLE_MS);
    sync();
    expect(host.hasAttribute(FALLBACK_ATTR)).toBe(true);
    expect(host.previousElementSibling).toBe(findFallbackAnchor(document));

    section.innerHTML = saved;
    sync();
    expect(host.previousElementSibling).toBe(findDetailAnchor(document));
    expect(host.hasAttribute(FALLBACK_ATTR)).toBe(false);
    expect(changes).toEqual([true, false]);
    p.stop();
  });
});

describe('DetailPanel fallback marker', () => {
  it('is hidden at the normal anchor', async () => {
    const target = document.createElement('div');
    document.body.append(target);
    const app = mount(DetailPanel, {
      target,
      props: {
        token: 't',
        load: async () => ok(),
        settings: { getValue: async () => COST_SETTINGS_FALLBACK, watch: () => () => {} },
        onOpenSettings: () => {},
        saves: fakeSaves().sources,
        fallback: writable(false),
      },
    });
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(target.textContent).not.toContain(MARKER);
    void unmount(app);
  });
});

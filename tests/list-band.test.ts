// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import { formatMillions } from '@/src/format/persian';
import { COST_SETTINGS_FALLBACK, type StoredCostSettings } from '@/src/settings/storage';
import ListBand from '@/src/ui/ListBand.svelte';
import { computeRealCost } from '@/src/cost/model';
import { loadJson } from './fixtures';
import { fakeSaves } from './support/saveSources';

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

/** A storage-item stand-in with getValue / watch / set. */
function watchable<T>(initial: T) {
  let value = initial;
  const cbs = new Set<(v: T) => void>();
  return {
    getValue: async () => value,
    watch: (cb: (v: T) => void) => (cbs.add(cb), () => cbs.delete(cb)),
    set(v: T) {
      value = v;
      for (const cb of cbs) cb(v);
    },
  };
}

const ok = (name: string): DetailFetchResult => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return { status: 'ok', listing: r.listing };
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

function render(opts: {
  load: (t: string) => Promise<DetailFetchResult>;
  settings?: ReturnType<typeof watchable<StoredCostSettings>>;
  pause?: ReturnType<typeof watchable<number | null>>;
  visible?: boolean;
}) {
  target = document.createElement('div');
  document.body.append(target);
  let show: (() => void) | null = null;
  app = mount(ListBand, {
    target,
    props: {
      token: 'waicLsMj',
      load: opts.load,
      settings: opts.settings ?? watchable(COST_SETTINGS_FALLBACK),
      pause: opts.pause ?? watchable<number | null>(null),
      whenVisible: (cb: () => void) => {
        if (opts.visible === false) show = cb;
        else cb();
      },
      saves: fakeSaves().sources,
      onOpenSettings: () => {},
    },
  });
  return { show: () => show?.() };
}

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
});

describe('ListBand (spec §5.2, §5.4)', () => {
  it('fetches only once near the viewport', async () => {
    const load = vi.fn(async () => ok('fixed-split'));
    const { show } = render({ load, visible: false });
    await settle();
    expect(load).not.toHaveBeenCalled();
    expect(target.querySelector('.al-skel')).not.toBeNull();
    show();
    await settle();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shows the headline, per-m² and fields row, with Save and Note enabled', async () => {
    render({ load: async () => ok('fixed-split') });
    await settle();
    const c = computeRealCost(COST_SETTINGS_FALLBACK, { deposit: 500_000_000, rent: 20_000_000 });
    expect(target.querySelector('.al-head')!.textContent).toBe(formatMillions(c.realMonthly));
    expect(target.textContent).toContain('/ م²');
    expect(target.querySelector('.al-fields')!.textContent).toContain('۸۵ م²');
    const buttons = [...target.querySelectorAll<HTMLButtonElement>('.al-acts button')];
    expect(buttons.map((b) => b.disabled)).toEqual([false, false]);
    expect(target.textContent).not.toContain('$');
  });

  it('recomputes live when Cost settings change', async () => {
    const settings = watchable(COST_SETTINGS_FALLBACK);
    render({ load: async () => ok('fixed-split'), settings });
    await settle();
    const before = target.querySelector('.al-head')!.textContent;
    settings.set({ ...COST_SETTINGS_FALLBACK, rentCommissionRate: 1 });
    flushSync();
    expect(target.querySelector('.al-head')!.textContent).not.toBe(before);
  });

  it('Rate-limited: skeleton plus the wait message while the queue is paused', async () => {
    const pause = watchable<number | null>(null);
    render({ load: () => new Promise(() => {}), pause });
    await settle();
    expect(target.textContent).not.toContain('دیوار محدود کرده');
    pause.set(Date.now() + 30_000);
    flushSync();
    expect(target.querySelector('.al-skel')).not.toBeNull();
    expect(target.textContent).toContain('دیوار محدود کرده، کمی صبر');
    pause.set(null);
    flushSync();
    expect(target.textContent).not.toContain('دیوار محدود کرده');
  });

  it('Fetch failed offers a retry', async () => {
    const load = vi
      .fn<(t: string) => Promise<DetailFetchResult>>()
      .mockResolvedValueOnce({ status: 'failed', reason: 'HTTP 503' })
      .mockResolvedValueOnce(ok('fixed-split'));
    render({ load });
    await settle();
    expect(target.textContent).toContain('اطلاعات بارگذاری نشد');
    target.querySelector<HTMLButtonElement>('.al-link')!.click();
    await settle();
    expect(load).toHaveBeenCalledTimes(2);
    expect(target.querySelector('.al-head')).not.toBeNull();
  });

  it.each([
    [{ status: 'gone' } as const, 'آگهی دیگر در دیوار نیست'],
    [{ status: 'broken', reason: 'x' } as const, 'قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید'],
  ])('%o', async (result, text) => {
    render({ load: async () => result });
    await settle();
    expect(target.textContent).toContain(text);
  });

  it('Broken shows the fields row when the fields parsed', async () => {
    const r = parseListing(loadJson('broken-edited'));
    render({ load: async () => r as DetailFetchResult });
    await settle();
    expect(target.textContent).toContain('قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید');
    expect(target.querySelector('.al-fields')).not.toBeNull();
    expect(target.textContent).toContain('آسانسور');
  });

  it('Broken without parsed fields shows no fields row', async () => {
    render({ load: async () => ({ status: 'broken', reason: 'non-JSON response' }) });
    await settle();
    expect(target.querySelector('.al-fields')).toBeNull();
  });

  it('a price sentinel shows — and the reason, with the fields row', async () => {
    render({ load: async () => ok('sentinel-deposit-negotiable') });
    await settle();
    expect(target.textContent).toContain('—');
    expect(target.textContent).toContain('ودیعه توافقی');
    expect(target.querySelector('.al-fields')).not.toBeNull();
  });

  it('renders nothing for a non-rental Listing', async () => {
    render({ load: async () => ({ status: 'not-rental', category: 'apartment-sell' }) });
    await settle();
    expect(target.querySelector('.al-band')).toBeNull();
  });
});

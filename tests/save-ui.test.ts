// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import { parseListing } from '@/src/divar/parseListing';
import type { WriteOutcome } from '@/src/sheet/writer';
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

const ok = (name: string): DetailFetchResult => {
  const r = parseListing(loadJson(name));
  if (r.status !== 'listing') throw new Error(name);
  return { status: 'ok', listing: r.listing };
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

function render(kind: 'band' | 'panel', result: DetailFetchResult | Promise<DetailFetchResult>, saves = fakeSaves()) {
  target = document.createElement('div');
  document.body.append(target);
  const onOpenSettings = vi.fn();
  const common = {
    token: TOKEN,
    load: () => Promise.resolve(result),
    settings: watchable(COST_SETTINGS_FALLBACK),
    saves: saves.sources,
    onOpenSettings,
  };
  app =
    kind === 'band'
      ? mount(ListBand, {
          target,
          props: { ...common, pause: watchable<number | null>(null), whenVisible: (cb: () => void) => cb() },
        })
      : mount(DetailPanel, { target, props: common });
  return { saves, onOpenSettings };
}

const btn = (act: string) => target.querySelector<HTMLButtonElement>(`[data-act="${act}"]`)!;
const pressed = () => btn('save').getAttribute('aria-pressed') === 'true';

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
});

describe.each(['band', 'panel'] as const)('Save and Note on the %s (spec §8.5)', (kind) => {
  it('saves optimistically with a syncing dot, then settles on the response', async () => {
    let answer!: (o: WriteOutcome) => void;
    const { saves } = render(kind, ok('fixed-split'));
    saves.answer(new Promise<WriteOutcome>((r) => (answer = r)));
    await settle();
    expect(pressed()).toBe(false);
    btn('save').click();
    flushSync();
    expect(pressed()).toBe(true);
    expect(target.querySelector('.al-sync')).not.toBeNull();
    expect(saves.write).toHaveBeenCalledWith(expect.objectContaining({ kind: 'save', token: TOKEN }));
    answer({ status: 'synced' });
    await settle();
    expect(pressed()).toBe(true);
    expect(target.querySelector('.al-sync')).toBeNull();
  });

  it('unsaves a saved Listing', async () => {
    const { saves } = render(kind, ok('fixed-split'), fakeSaves({ rows: [summary(TOKEN)] }));
    await settle();
    expect(pressed()).toBe(true);
    btn('save').click();
    await settle();
    expect(saves.write).toHaveBeenCalledWith({ kind: 'unsave', token: TOKEN });
    expect(pressed()).toBe(false);
  });

  it('with no sheet connected: reverts and prompts to connect, linking to settings', async () => {
    const { saves, onOpenSettings } = render(kind, ok('fixed-split'));
    saves.answer({ status: 'no-sheet' });
    await settle();
    btn('save').click();
    await settle();
    expect(pressed()).toBe(false);
    expect(target.textContent).toContain('اول شیت را وصل کنید');
    target.querySelector<HTMLAnchorElement>('[role="alert"] a')!.click();
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it('a non-retryable error reverts the card and shows the error', async () => {
    const { saves } = render(kind, ok('fixed-split'));
    saves.answer({ status: 'error', error: { kind: 'bad_secret', detail: '' } });
    await settle();
    btn('save').click();
    await settle();
    expect(pressed()).toBe(false);
    expect(target.textContent).toContain('رمز شیت اشتباه است');
  });

  it('a queued write stays saved and shows در انتظار همگام‌سازی', async () => {
    const { saves } = render(kind, ok('fixed-split'));
    saves.answer({ status: 'queued' });
    await settle();
    btn('save').click();
    await settle();
    expect(pressed()).toBe(true);
    expect(target.textContent).toContain('در انتظار همگام‌سازی');
    saves.outbox.set({});
    flushSync();
    expect(target.textContent).not.toContain('در انتظار همگام‌سازی');
  });

  it('the Note editor saves the Note (and the Listing) and shows its preview', async () => {
    const { saves } = render(kind, ok('fixed-split'));
    await settle();
    btn('note').click();
    flushSync();
    const ta = target.querySelector('textarea')!;
    ta.value = '  نزدیک مترو ';
    ta.dispatchEvent(new Event('input'));
    btn('note-save').click();
    await settle();
    expect(saves.write).toHaveBeenCalledWith(expect.objectContaining({ kind: 'note', note: 'نزدیک مترو' }));
    expect(pressed()).toBe(true);
    expect(target.textContent).toContain('نزدیک مترو');
    if (kind === 'band') expect(target.querySelector('.al-note')!.textContent).toBe('✎ نزدیک مترو');
  });

  it('a Removed listing shows as not saved; re-saving restores its Note', async () => {
    render(kind, ok('fixed-split'), fakeSaves({ rows: [summary(TOKEN, { note: 'قدیمی', removedAt: AT })] }));
    await settle();
    expect(pressed()).toBe(false);
    expect(target.textContent).not.toContain('قدیمی');
    btn('save').click();
    flushSync();
    expect(target.textContent).toContain('قدیمی');
  });

  it('a price sentinel can be saved', async () => {
    render(kind, ok('sentinel-deposit-negotiable'));
    await settle();
    expect(btn('save').disabled).toBe(false);
    expect(btn('note').disabled).toBe(false);
  });

  it.each([
    [{ status: 'gone' } as const],
    [{ status: 'broken', reason: 'x' } as const],
  ])('%o: save and Note disabled, unsave allowed', async (result) => {
    render(kind, result, fakeSaves({ rows: [summary(TOKEN, { note: 'n' })] }));
    await settle();
    expect(btn('save').disabled).toBe(false);
    expect(btn('note').disabled).toBe(true);
    btn('save').click();
    await settle();
    expect(pressed()).toBe(false);
    expect(btn('save')?.disabled ?? true).toBe(true);
  });
});

describe('disabled while loading', () => {
  it('band: both buttons are disabled before the Listing arrives', async () => {
    render('band', new Promise<DetailFetchResult>(() => {}));
    await settle();
    expect(btn('save').disabled).toBe(true);
    expect(btn('note').disabled).toBe(true);
  });

  it('band: both disabled after a failed fetch', async () => {
    render('band', { status: 'failed', reason: 'x' });
    await settle();
    expect(btn('save').disabled).toBe(true);
  });
});

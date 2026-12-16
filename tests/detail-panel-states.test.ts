// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import { COST_SETTINGS_FALLBACK } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import { fakeSaves, watchable } from './support/saveSources';

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

function render(load: (t: string) => Promise<DetailFetchResult>, pause = watchable<number | null>(null)) {
  target = document.createElement('div');
  document.body.append(target);
  app = mount(DetailPanel, {
    target,
    props: {
      token: 'waicLsMj',
      load,
      settings: watchable(COST_SETTINGS_FALLBACK),
      pause,
      saves: fakeSaves().sources,
      onOpenSettings: () => {},
    },
  });
}

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
});

describe('DetailPanel states (spec §5.4)', () => {
  it('Rate-limited: skeleton plus the wait message while the queue is paused', async () => {
    const pause = watchable<number | null>(null);
    render(() => new Promise(() => {}), pause);
    await settle();
    expect(target.querySelector('.al-skel')).not.toBeNull();
    expect(target.textContent).not.toContain('دیوار محدود کرده');
    pause.set(Date.now() + 30_000);
    flushSync();
    expect(target.querySelector('.al-skel')).not.toBeNull();
    expect(target.textContent).toContain('دیوار محدود کرده، کمی صبر');
    pause.set(null);
    flushSync();
    expect(target.textContent).not.toContain('دیوار محدود کرده');
  });

  it('a pause already set when the panel opens shows at once', async () => {
    render(() => new Promise(() => {}), watchable<number | null>(Date.now() + 30_000));
    await settle();
    expect(target.textContent).toContain('دیوار محدود کرده، کمی صبر');
  });

  it('a past pause is not Rate-limited', async () => {
    render(() => new Promise(() => {}), watchable<number | null>(Date.now() - 1_000));
    await settle();
    expect(target.textContent).not.toContain('دیوار محدود کرده');
  });
});

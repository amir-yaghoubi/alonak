// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import RecomputeBanner from '@/entrypoints/options/RecomputeBanner.svelte';
import { recomputeFailureItem, type RecomputeOutcome } from '@/src/sheet/recompute';

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

async function render(retry: () => Promise<RecomputeOutcome>) {
  target = document.createElement('div');
  document.body.append(target);
  app = mount(RecomputeBanner, { target, props: { failureItem: recomputeFailureItem, retry } });
  await settle();
}

const button = () => target.querySelector('button');

describe('RecomputeBanner (spec §7.5)', () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => {
    if (app) unmount(app);
    app = null;
    target.remove();
  });

  it('is hidden without a stored failure', async () => {
    await render(async () => 'synced');
    expect(target.textContent?.trim()).toBe('');
  });

  it('shows شیت به‌روز نشد with تلاش دوباره, and hides when the flag clears', async () => {
    await recomputeFailureItem.setValue({ failedAt: '2026-12-20T10:00:00.000Z', error: 'offline' });
    const retry = vi.fn(async (): Promise<RecomputeOutcome> => {
      await recomputeFailureItem.setValue(null);
      return 'synced';
    });
    await render(retry);
    expect(target.textContent).toContain('شیت به‌روز نشد');
    expect(button()!.textContent?.trim()).toBe('تلاش دوباره');

    button()!.click();
    await settle();
    expect(retry).toHaveBeenCalledOnce();
    expect(target.textContent).not.toContain('شیت به‌روز نشد');
  });

  it('appears when a failure is stored while open, and keeps it after a failed retry', async () => {
    await render(async () => 'failed');
    await recomputeFailureItem.setValue({ failedAt: '2026-12-20T10:00:00.000Z', error: 'offline' });
    await settle();
    expect(target.textContent).toContain('شیت به‌روز نشد');
    button()!.click();
    await settle();
    expect(target.textContent).toContain('شیت به‌روز نشد');
    expect(button()!.disabled).toBe(false);
  });
});

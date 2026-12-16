// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import DivarStatusSection from '@/entrypoints/options/DivarStatusSection.svelte';
import { divarBrokenItem, divarReleaseItem, type DivarBroken } from '@/src/divar/brokenState';
import { diagnosticReport, DEFAULT_UPDATE_URL, updateUrlItem } from '@/src/divar/diagnostics';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const RAISED: DivarBroken = {
  dependency: 'detail API',
  firstSeenAt: '2026-12-18T09:00:00.000Z',
  sampleToken: 'waBROKEN',
  sample: '{"sections":[]}',
};
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;
let copy: ReturnType<typeof vi.fn<(text: string) => Promise<void>>>;

async function render() {
  target = document.createElement('div');
  document.body.append(target);
  copy = vi.fn(async () => {});
  app = mount(DivarStatusSection, {
    target,
    props: {
      brokenItem: divarBrokenItem,
      releaseItem: divarReleaseItem,
      updateUrlItem,
      extensionVersion: '0.1.0',
      copy,
      now: () => NOW,
    },
  });
  await settle();
}
const text = () => target.textContent!.replace(/\s+/g, ' ');

describe('diagnosticReport (spec §7.4)', () => {
  it('lists the dependency, versions and the sample', () => {
    const r = diagnosticReport({ broken: RAISED, extensionVersion: '0.1.0', releaseVersion: 'the-wall-v16-34-6' });
    expect(r).toContain('detail API');
    expect(r).toContain('0.1.0');
    expect(r).toContain('the-wall-v16-34-6');
    expect(r).toContain('waBROKEN');
    expect(r).toContain('2026-12-18T09:00:00.000Z');
    expect(r).toContain('{"sections":[]}');
  });
  it('says "unknown" for a missing release version and OK when not raised', () => {
    const r = diagnosticReport({ broken: null, extensionVersion: '0.1.0', releaseVersion: null });
    expect(r).toContain('unknown');
    expect(r).toContain('OK');
  });
});

describe('DivarStatusSection', () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => {
    if (app) unmount(app);
    app = null;
    target.remove();
  });

  it('shows OK when Divar looks fine', async () => {
    await render();
    expect(target.querySelector('[data-testid="divar-status"]')!.textContent).toContain('سالم');
  });

  it('shows the dependency, since when and the sample token', async () => {
    await divarBrokenItem.setValue(RAISED);
    await render();
    expect(text()).toContain('detail API');
    expect(text()).toContain('۲ روز پیش');
    expect(text()).toContain('waBROKEN');
  });

  it('follows the state live', async () => {
    await render();
    await divarBrokenItem.setValue({ ...RAISED, dependency: 'List page' });
    await settle();
    expect(text()).toContain('List page');
    await divarBrokenItem.setValue(null);
    await settle();
    expect(text()).toContain('سالم');
  });

  it('copies the diagnostic report', async () => {
    await divarBrokenItem.setValue(RAISED);
    await divarReleaseItem.setValue('the-wall-v16-34-6');
    await render();
    const btn = [...target.querySelectorAll('button')].find((b) => b.textContent?.includes('کپی گزارش'))!;
    btn.click();
    await settle();
    expect(copy).toHaveBeenCalledWith(
      diagnosticReport({ broken: RAISED, extensionVersion: '0.1.0', releaseVersion: 'the-wall-v16-34-6' }),
    );
    expect(text()).toContain('کپی شد');
  });

  it('links to updateUrl', async () => {
    await render();
    expect(target.querySelector('a')!.getAttribute('href')).toBe(DEFAULT_UPDATE_URL);
    await updateUrlItem.setValue('https://example.com/alonak');
    await settle();
    expect(target.querySelector('a')!.getAttribute('href')).toBe('https://example.com/alonak');
  });
});

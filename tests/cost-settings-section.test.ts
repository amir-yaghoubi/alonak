// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import CostSettingsSection from '@/entrypoints/options/CostSettingsSection.svelte';
import { DEFAULT_COST_SETTINGS, DEFAULTS_DATE } from '@/src/settings/defaults';
import { costSettingsItem, type StoredCostSettings } from '@/src/settings/storage';

const NOW = new Date('2026-12-20T10:00:00.000Z');
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;

async function render() {
  target = document.createElement('div');
  document.body.append(target);
  app = mount(CostSettingsSection, { target, props: { item: costSettingsItem, now: () => NOW } });
  await settle();
}

const input = (key: string) => target.querySelector<HTMLInputElement>(`input[name="${key}"]`)!;
const button = (text: string) =>
  [...target.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
function type(key: string, value: string) {
  const el = input(key);
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

describe('CostSettingsSection', () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(() => {
    if (app) unmount(app);
    app = null;
    target.remove();
  });

  it('shows the stored settings formatted', async () => {
    await render();
    expect(input('dollarRateNow').value).toBe('۲۹۳٬۰۰۰');
    expect(input('commissionConversionRate').value).toBe('۳');
    expect(input('commissionShare').value).toBe('۳۳٫۳۳');
    expect(button('ذخیره').disabled).toBe(true);
  });

  it('saves a valid edit, bumps the stamp for a dollar change, and watchers see it', async () => {
    await render();
    const seen: StoredCostSettings[] = [];
    const unwatch = costSettingsItem.watch((v) => seen.push(v));

    type('dollarRateNow', '310000');
    expect(target.textContent).toContain('= ۳۱۰ هزار تومان');
    expect(target.textContent).toContain('تغییرات ذخیره نشده');
    button('ذخیره').click();
    await settle();

    expect(await costSettingsItem.getValue()).toEqual({
      ...DEFAULT_COST_SETTINGS,
      dollarRateNow: 310_000,
      dollarEditedAt: NOW.toISOString(),
    });
    expect(seen.at(-1)?.dollarRateNow).toBe(310_000);
    expect(input('dollarRateNow').value).toBe('۳۱۰٬۰۰۰');
    expect(button('ذخیره').disabled).toBe(true);
    unwatch();
  });

  it('an invalid field shows inline and blocks save', async () => {
    await render();
    type('leaseTermMonths', '40');
    expect(target.textContent).toContain('بین ۱ و ۳۶ ماه');
    expect(button('ذخیره').disabled).toBe(true);
    target.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
    expect(await fakeBrowser.storage.sync.get('costSettings')).toEqual({});
  });

  it('reformats to Persian digits on blur', async () => {
    await render();
    type('dollarRate6m', '٤٦٠,000');
    input('dollarRate6m').dispatchEvent(new Event('blur'));
    flushSync();
    expect(input('dollarRate6m').value).toBe('۴۶۰٬۰۰۰');
  });

  it('discard restores the saved values', async () => {
    await render();
    type('vatRate', '20');
    button('لغو تغییرات').click();
    flushSync();
    expect(input('vatRate').value).toBe('۱۰');
    expect(button('ذخیره').disabled).toBe(true);
  });

  it('reset asks first, then restores the defaults with the defaults date', async () => {
    await costSettingsItem.setValue({
      ...DEFAULT_COST_SETTINGS,
      leaseTermMonths: 24,
      dollarRateNow: 400_000,
      dollarEditedAt: NOW.toISOString(),
    });
    await render();
    expect(input('leaseTermMonths').value).toBe('۲۴');

    button('بازگشت به پیش‌فرض').click();
    flushSync();
    expect(await costSettingsItem.getValue()).toMatchObject({ leaseTermMonths: 24 });
    button('بله، برگردان').click();
    await settle();

    expect(await costSettingsItem.getValue()).toEqual({ ...DEFAULT_COST_SETTINGS, dollarEditedAt: DEFAULTS_DATE });
    expect(input('leaseTermMonths').value).toBe('۱۲');
  });

  it('shows the stamp amber once it is older than 30 days', async () => {
    await costSettingsItem.setValue({ ...DEFAULT_COST_SETTINGS, dollarEditedAt: '2026-11-01T00:00:00.000Z' });
    await render();
    const stamp = target.querySelector('[data-testid="dollar-stamp"]')!;
    expect(stamp.classList.contains('stale')).toBe(true);
    expect(stamp.textContent).toContain('۴۹ روز پیش');
    expect(stamp.textContent).toContain('۱۰ آبان ۱۴۰۵');
  });

  it('picks up a change made elsewhere when the form is clean', async () => {
    await render();
    await costSettingsItem.setValue({ ...(await costSettingsItem.getValue()), leaseTermMonths: 18 });
    await settle();
    expect(input('leaseTermMonths').value).toBe('۱۸');
  });
});

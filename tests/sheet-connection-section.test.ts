// @vitest-environment happy-dom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import SheetConnectionSection from '@/entrypoints/options/SheetConnectionSection.svelte';
import { checkStoredConnection, connectSheet, type ConnectDeps } from '@/src/sheet/connection';
import type { SheetConnection } from '@/src/sheet/client';
import { savedStateItem } from '@/src/sheet/savedState';
import { sheetConnectionItem } from '@/src/settings/storage';
import { HEADERS } from '@/src/shared/sheetSchema';
import { createSheetHarness, EXEC_URL, type SheetHarness } from './support/sheetHarness';

const settle = async () => {
  for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0));
  flushSync();
};

let app: ReturnType<typeof mount> | null = null;
let target: HTMLElement;
let h: SheetHarness;

/** Mount with the real connect flow wired straight to the harness (no messaging). */
async function render() {
  const deps: ConnectDeps = { client: h.client, connectionItem: sheetConnectionItem, savedStateItem, now: () => new Date() };
  target = document.createElement('div');
  document.body.append(target);
  app = mount(SheetConnectionSection, {
    target,
    props: {
      connectionItem: sheetConnectionItem,
      connect: (c: SheetConnection) => connectSheet(c, deps),
      check: () => checkStoredConnection(deps),
    },
  });
  await settle();
}

const input = (name: string) => target.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
const button = (text: string) => [...target.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;
const status = () => target.querySelector('[data-testid="sheet-status"]')!.textContent!.replace(/\s+/g, ' ').trim();
function type(name: string, value: string) {
  input(name).value = value;
  input(name).dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}
async function submit() {
  target.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  await settle();
}

describe('SheetConnectionSection', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    h = createSheetHarness({ title: 'خانه‌یابی', main: [[HEADERS.token], ['tok1']] });
  });
  afterEach(() => {
    if (app) unmount(app);
    app = null;
    target.remove();
  });

  it('shows not configured with nothing stored, and blocks the test until the fields are valid', async () => {
    await render();
    expect(status()).toContain('شیتی وصل نیست');
    expect(button('تست اتصال').disabled).toBe(true);

    type('url', 'https://docs.google.com/spreadsheets/d/x/edit');
    type('secret', 's');
    input('url').dispatchEvent(new Event('blur'));
    flushSync();
    expect(target.textContent).toContain('script.google.com/macros/s/…/exec');
    expect(button('تست اتصال').disabled).toBe(true);
  });

  it('connects, stores, reports the rows read, and shows connected with title and version', async () => {
    await render();
    type('url', EXEC_URL);
    type('secret', h.connection.secret);
    await submit();
    expect(status()).toContain('وصل است به «خانه‌یابی» (نسخهٔ شیت ۱٫۰)');
    expect(status()).toContain('۱ ردیف');
    expect(await sheetConnectionItem.getValue()).toEqual(h.connection);
    expect(Object.keys((await savedStateItem.getValue()).rows)).toEqual(['tok1']);
  });

  it('a wrong secret shows "wrong secret" and stores nothing', async () => {
    await render();
    type('url', EXEC_URL);
    type('secret', 'nope');
    await submit();
    expect(status()).toBe('رمز شیت اشتباه است.');
    expect(await sheetConnectionItem.getValue()).toBeNull();
  });

  it('a Google login HTML response shows misconfigured', async () => {
    await render();
    type('url', EXEC_URL);
    type('secret', h.connection.secret);
    h.fail('login-html');
    await submit();
    expect(status()).toContain('استقرار اسکریپت شیت درست تنظیم نشده');
  });

  it('a schema major mismatch links to the new script', async () => {
    h.env.schemaVersion = '2.0';
    await render();
    type('url', EXEC_URL);
    type('secret', h.connection.secret);
    await submit();
    expect(status()).toContain('(۲٫۰)');
    expect(target.querySelector('[data-testid="sheet-status"] a')?.textContent).toBe('دریافت اسکریپت تازه');
  });

  it('unreachable on a network failure', async () => {
    await render();
    type('url', EXEC_URL);
    type('secret', h.connection.secret);
    h.fail('network');
    await submit();
    expect(status()).toContain('به اسکریپت شیت نرسیدیم');
  });

  it('on open, fills the stored connection and pings it', async () => {
    await sheetConnectionItem.setValue(h.connection);
    await render();
    expect(input('url').value).toBe(EXEC_URL);
    expect(input('secret').type).toBe('password');
    expect(status()).toContain('وصل است به «خانه‌یابی»');
    button('نمایش').click();
    flushSync();
    expect(input('secret').type).toBe('text');
  });
});

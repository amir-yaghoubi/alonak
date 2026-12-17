import { runInNewContext } from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Cell } from '@/apps-script/core';
import { buildScript, GLOBALS } from '@/scripts/build-script';
import { HEADERS, SCHEMA_VERSION } from '@/src/shared/sheetSchema';

/** Fake Apps Script services over in-memory tabs: enough to run Code.gs end to end. */
function fakeGas(init: { tabs: Record<string, Cell[][]>; props?: Record<string, string>; alerts?: unknown[] }) {
  const tabs = init.tabs;
  const hidden = new Set<string>();
  const props = { ...init.props };
  const alerts: { title: string; prompt: string }[] = [];
  const menus: { caption: string; items: [string, string][] }[] = [];
  let lockHeld = 0;
  const answers = [...(init.alerts ?? [])];

  const range = (name: string, row: number, col: number, rows: number, cols: number) => ({
    getValues: () => tabs[name]!.slice(row - 1, row - 1 + rows).map((r) => r.slice(col - 1, col - 1 + cols)),
    setValues(values: Cell[][]) {
      const t = tabs[name]!;
      values.forEach((vals, i) => {
        while (t.length < row + i) t.push([]);
        const r = t[row - 1 + i]!;
        while (r.length < col - 1) r.push('');
        vals.forEach((v, j) => (r[col - 1 + j] = v));
      });
      return this;
    },
  });
  const sheet = (name: string) => ({
    getName: () => name,
    getDataRange: () => {
      const t = tabs[name]!;
      const width = Math.max(1, ...t.map((r) => r.length));
      return { getValues: () => (t.length ? t.map((r) => [...r, ...Array(width - r.length).fill('')]) : [['']]) };
    },
    getRange: (row: number, col: number, rows: number, cols: number) => range(name, row, col, rows, cols),
    clearContents() {
      tabs[name] = [];
      return this;
    },
    hideSheet() {
      hidden.add(name);
      return this;
    },
  });
  const spreadsheet = {
    getId: () => 'SHEET-ID',
    getName: () => 'پیگیری خانه',
    getSheets: () => Object.keys(tabs).map(sheet),
    getSheetByName: (n: string) => (n in tabs ? sheet(n) : null),
    insertSheet(n: string) {
      tabs[n] = [];
      return sheet(n);
    },
  };
  const ui = {
    ButtonSet: { OK: 'OK', YES_NO: 'YES_NO' },
    Button: { YES: 'YES', NO: 'NO' },
    alert(title: string, prompt: string) {
      alerts.push({ title, prompt });
      return answers.shift() ?? 'OK';
    },
    createMenu(caption: string) {
      const menu = { caption, items: [] as [string, string][] };
      const api = {
        addItem: (c: string, fn: string) => (menu.items.push([c, fn]), api),
        addToUi: () => void menus.push(menu),
      };
      return api;
    },
  };
  let uuid = 0;
  const services = {
    SpreadsheetApp: {
      openById: (id: string) => {
        if (id !== 'SHEET-ID') throw new Error(`no sheet ${id}`);
        return spreadsheet;
      },
      getActiveSpreadsheet: () => spreadsheet,
      getUi: () => ui,
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k: string) => props[k] ?? null,
        setProperty(k: string, v: string) {
          props[k] = v;
          return this;
        },
      }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock: () => void lockHeld++,
        releaseLock: () => void lockHeld--,
      }),
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (content: string) => ({
        content,
        mime: '',
        setMimeType(m: string) {
          this.mime = m;
          return this;
        },
      }),
    },
    Utilities: { getUuid: () => `0000000${++uuid}-aaaa-4bbb-8ccc-dddddddddddd` },
  };
  return { services, tabs, hidden, props, alerts, menus, lockHeld: () => lockHeld };
}

let code: string;
beforeAll(async () => {
  code = await buildScript(new Date('2026-12-16T12:00:00.000Z'));
});

function load(g: ReturnType<typeof fakeGas>) {
  const context: Record<string, any> = { ...g.services };
  context.globalThis = context;
  runInNewContext(code, context);
  return context;
}

const post = (ctx: Record<string, any>, body: unknown) => {
  const out = ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  expect(out.mime).toBe('application/json');
  return JSON.parse(out.content);
};

describe('Code.gs build', () => {
  it('is one script with no module syntax and a header with the schema version and build date', () => {
    expect(code.startsWith(`// Alonak Tracking sheet script, schema ${SCHEMA_VERSION}, built 2026-12-16T12:00:00.000Z.`)).toBe(
      true,
    );
    expect(code).not.toMatch(/^\s*(import|export)\s/m);
    for (const name of GLOBALS) expect(code).toContain(`function ${name}() {}`);
  });

  it('exposes the globals by assignment', () => {
    const ctx = load(fakeGas({ tabs: { Sheet1: [] } }));
    for (const name of GLOBALS) expect(ctx[name].toString()).not.toBe(`function ${name}() {}`);
  });

  it('setup stores the sheet ID and a secret and shows it; ping and list then work over POST', () => {
    const g = fakeGas({ tabs: { Sheet1: [], Summary: [['x']] } });
    const ctx = load(g);
    ctx.onOpen();
    expect(g.menus).toEqual([{ caption: 'آلونک', items: [['راه‌اندازی', 'alonakSetup'], ['قالب‌بندی شیت', 'alonakFormat']] }]);

    ctx.alonakSetup();
    const secret = g.props.ALONAK_SECRET!;
    expect(secret).toMatch(/^[0-9a-f]{64}$/);
    expect(g.props.ALONAK_SHEET_ID).toBe('SHEET-ID');
    expect(g.alerts.at(-1)!.prompt).toContain(secret);

    expect(post(ctx, { secret, schemaVersion: SCHEMA_VERSION, action: 'ping' })).toEqual({
      ok: true,
      data: { schemaVersion: SCHEMA_VERSION, title: 'پیگیری خانه', meta: null },
    });
    // The first tab got its headers; other tabs were left alone.
    expect(g.tabs.Sheet1![0]![0]).toBe(HEADERS.token);
    expect(g.tabs.Summary).toEqual([['x']]);
    expect(g.lockHeld()).toBe(0);

    g.tabs.Sheet1!.push(['tok1']);
    expect(post(ctx, { secret, schemaVersion: SCHEMA_VERSION, action: 'list' })).toMatchObject({
      ok: true,
      data: { rows: [{ token: 'tok1', note: '' }] },
    });
    expect(post(ctx, { secret: 'wrong', schemaVersion: SCHEMA_VERSION, action: 'list' })).toMatchObject({
      ok: false,
      error: { code: 'bad_secret' },
    });
  });

  it('recomputeAll writes the cost cells and a hidden _meta tab that ping then reads', () => {
    const g = fakeGas({ tabs: { Sheet1: [] }, props: { ALONAK_SECRET: 's', ALONAK_SHEET_ID: 'SHEET-ID' } });
    const ctx = load(g);
    const base = { secret: 's', schemaVersion: SCHEMA_VERSION };
    post(ctx, { ...base, action: 'ping' });
    const head = g.tabs.Sheet1![0]!;
    const row: Cell[] = head.map(() => '');
    row[head.indexOf(HEADERS.token)] = 'tok1';
    row[head.indexOf(HEADERS.area)] = 50;
    g.tabs.Sheet1!.push(row);
    const costSettings = {
      leaseTermMonths: 12,
      dollarRateNow: 1,
      dollarRate6m: 2,
      dollarRate12m: 3,
      depositCommissionRate: 0.005,
      rentCommissionRate: 0.25,
      vatRate: 0.1,
    };
    const figures = {
      realMonthly: 1000,
      realTotal: 12000,
      realRent: 900,
      commission: 50,
      depositErosion: 40,
      cheapestEndMonthly: null,
    };
    expect(post(ctx, { ...base, action: 'recomputeAll', costSettings, rows: [{ token: 'tok1', figures }] })).toEqual({
      ok: true,
      data: { updated: 1 },
    });
    expect(g.tabs.Sheet1![1]![head.indexOf(HEADERS.realMonthly)]).toBe(1000);
    expect(g.tabs.Sheet1![1]![head.indexOf(HEADERS.realMonthlyPerM2)]).toBe(20);
    expect(g.hidden.has('_meta')).toBe(true);
    expect(post(ctx, { ...base, action: 'ping' })).toMatchObject({ ok: true, data: { meta: { costSettings } } });
    expect(g.lockHeld()).toBe(0);
  });

  it('re-running setup keeps the secret unless asked for a new one', () => {
    const g = fakeGas({ tabs: { Sheet1: [] }, props: { ALONAK_SECRET: 'old' }, alerts: ['NO', 'OK', 'YES', 'OK'] });
    const ctx = load(g);
    ctx.alonakSetup();
    expect(g.props.ALONAK_SECRET).toBe('old');
    ctx.alonakSetup();
    expect(g.props.ALONAK_SECRET).not.toBe('old');
  });

  it('answers bad_secret before setup, and a JSON health check on GET', () => {
    const ctx = load(fakeGas({ tabs: { Sheet1: [] } }));
    expect(post(ctx, { secret: 'x', schemaVersion: SCHEMA_VERSION, action: 'ping' })).toMatchObject({
      ok: false,
      error: { code: 'bad_secret' },
    });
    expect(JSON.parse(ctx.doGet().content)).toEqual({ ok: true, data: { app: 'alonak', schemaVersion: SCHEMA_VERSION } });
  });
});

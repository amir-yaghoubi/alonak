import { describe, expect, it } from 'vitest';
import type { Cell } from '@/apps-script/core';
import {
  columnLetter,
  formatWorkbook,
  MAIN_TAB,
  planColumns,
  SUMMARY_TAB,
  summaryFormulas,
} from '@/apps-script/sheetFormat';
import { HEADERS, META_SHEET, SHEET_COLUMNS } from '@/src/shared/sheetSchema';

describe('column plan', () => {
  it('turns column numbers into letters', () => {
    expect([1, 26, 27, 52, 53, 702, 703].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AZ', 'BA', 'ZZ', 'AAA']);
  });

  it('gives an empty header row the schema order', () => {
    const plan = planColumns([]);
    expect(plan.headers).toEqual(SHEET_COLUMNS.map((c) => c.header));
    expect(plan.byKey.token.letter).toBe('A');
    expect(plan.byKey.realMonthly.group).toBe('cost');
  });

  it('keeps existing columns where they are and appends the missing ones', () => {
    const plan = planColumns([HEADERS.title, 'my own column', HEADERS.token, '', '']);
    expect(plan.headers.slice(0, 3)).toEqual([HEADERS.title, 'my own column', HEADERS.token]);
    expect(plan.headers).toHaveLength(SHEET_COLUMNS.length + 1);
    expect(plan.byKey.title.letter).toBe('A');
    expect(plan.byKey.token.letter).toBe('C');
    expect(plan.columns[1]).toMatchObject({ key: null, group: 'other' });
  });
});

describe('summary formulas', () => {
  const plan = planColumns([]);
  const f = summaryFormulas(MAIN_TAB, plan);
  const L = (k: keyof typeof HEADERS) => plan.byKey[k].letter;

  it('leave Removed rows out and point at the right columns', () => {
    const removed = `'${MAIN_TAB}'!${L('removedAt')}2:${L('removedAt')}`;
    const monthly = `'${MAIN_TAB}'!${L('realMonthly')}2:${L('realMonthly')}`;
    expect(f.activeCount).toBe(`=COUNTIFS('${MAIN_TAB}'!A2:A,"<>",${removed},"")`);
    for (const formula of [f.cheapest, f.average, f.dearest, f.top10, f.byNeighbourhood, f.cheapestTitle]) {
      expect(formula).toContain(removed);
      expect(formula).toContain(monthly);
    }
  });

  it('quote a tab name with an apostrophe', () => {
    expect(summaryFormulas("Amir's", plan).activeCount).toContain(`'Amir''s'!A2:A`);
  });

  it('read assumptions from _meta', () => {
    expect(f.meta('dollarRateNow')).toBe(`=IFERROR(VLOOKUP("dollarRateNow",'_meta'!A:B,2,FALSE),"—")`);
  });
});

/** A recording stand-in for SpreadsheetApp: every call is logged and chains. */
function fakeWorkbook(tabs: { name: string; headers?: Cell[]; charts?: number }[]) {
  const calls: { on: string; method: string; args: unknown[] }[] = [];
  const chain = (on: string, special: Record<string, (...args: never[]) => unknown> = {}): never =>
    new Proxy(
      {},
      {
        get: (_t, prop) => {
          if (prop === 'then') return undefined;
          const method = String(prop);
          return (...args: never[]) => {
            calls.push({ on, method, args });
            return method in special ? special[method]!(...args) : chain(on, special);
          };
        },
      },
    ) as never;

  const makeSheet = (tab: { name: string; headers?: Cell[]; charts?: number }) => {
    const state = { name: tab.name, headers: tab.headers ?? [] };
    const s: { state: typeof state; api: never } = { state, api: undefined as never };
    s.api = chain(`sheet`, {
      getName: () => state.name,
      setName: (name: string) => {
        state.name = name;
        return s.api;
      },
      getLastColumn: () => state.headers.length,
      getMaxRows: () => 1000,
      getMaxColumns: () => 26,
      getBandings: () => [],
      getCharts: () => Array.from({ length: tab.charts ?? 0 }, () => ({})),
      getFilter: () => null,
      getRange: () => chain(`range@${state.name}`, { getValues: () => [state.headers] }),
    });
    return s;
  };
  const sheets = tabs.map(makeSheet);
  const ss = chain('ss', {
    getSheets: () => sheets.map((s) => s.api),
    getSheetByName: (name: string) => sheets.find((s) => s.state.name === name)?.api ?? null,
    insertSheet: (name: string, index?: number) => {
      const s = makeSheet({ name });
      sheets.splice(index ?? sheets.length, 0, s);
      return s.api;
    },
  });
  const app = chain('app');
  const names = () => sheets.map((s) => s.state.name);
  const on = (prefix: string, method: string) => calls.filter((c) => c.on.startsWith(prefix) && c.method === method);
  return { app, ss, calls, names, on };
}

describe('formatWorkbook', () => {
  it('renames a default first tab, writes the headers, adds _meta and the Summary tab, sets every tab RTL', () => {
    const wb = fakeWorkbook([{ name: 'Sheet1' }]);
    const result = formatWorkbook(wb.app, wb.ss);

    expect(result.mainTab).toBe(MAIN_TAB);
    expect(result.addedHeaders).toEqual(SHEET_COLUMNS.map((c) => c.header));
    expect(wb.names()).toEqual([MAIN_TAB, SUMMARY_TAB, META_SHEET]);
    expect(wb.on('sheet', 'setRightToLeft')).toHaveLength(3);
    expect(wb.on('sheet', 'insertChart')).toHaveLength(3);
    expect(wb.on('sheet', 'setConditionalFormatRules')).toHaveLength(1);

    const headerWrite = wb.on(`range@${MAIN_TAB}`, 'setValues')[0]!;
    expect(headerWrite.args[0]).toEqual([SHEET_COLUMNS.map((c) => c.header)]);
    const formulas = wb.on(`range@${SUMMARY_TAB}`, 'setFormula').map((c) => c.args[0] as string);
    expect(formulas.some((x) => x.startsWith('=COUNTIFS('))).toBe(true);
    expect(formulas.every((x) => x.startsWith('='))).toBe(true);
  });

  it('runs again over an existing Summary tab: keeps the tab name, replaces its charts', () => {
    const headers = SHEET_COLUMNS.map((c) => c.header);
    const wb = fakeWorkbook([
      { name: 'پیگیری', headers },
      { name: 'Summary', charts: 3 },
      { name: META_SHEET },
    ]);
    const result = formatWorkbook(wb.app, wb.ss);

    expect(result).toEqual({ mainTab: 'پیگیری', addedHeaders: [] });
    expect(wb.names()).toEqual(['پیگیری', SUMMARY_TAB, META_SHEET]);
    expect(wb.on('sheet', 'removeChart')).toHaveLength(3);
    expect(wb.on('ss', 'insertSheet')).toHaveLength(0);
  });
});

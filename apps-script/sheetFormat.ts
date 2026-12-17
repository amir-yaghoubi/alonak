/**
 * `آلونک > قالب‌بندی شیت`: lays out the template once (or again, after the renter
 * changed things): right-to-left tabs, coloured header groups, number formats,
 * banding, conditional colours, a filter, and a `خلاصه` (Summary) tab with KPI
 * cards, tables and charts that are formulas over the main tab.
 *
 * It only runs from the menu, never on an extension call. It re-runs safely: it
 * replaces its own rules, banding, filter and charts instead of stacking them.
 *
 * The pure parts (column plan, formula text) are exported for tests; the Apps
 * Script calls go through loosely typed handles, since gas.ts only types what the
 * web app itself needs.
 */
import {
  CHECK,
  CROSS,
  type ColumnKey,
  META_KEYS,
  META_SHEET,
  type MetaKey,
  SCHEMA_VERSION,
  SHEET_COLUMNS,
} from '../src/shared/sheetSchema';
import type { Cell } from './core';

/** Name given to the first tab when it still has a default name like "Sheet1". */
export const MAIN_TAB = 'آگهی‌ها';
/** Summary tab; an existing tab called "Summary" is taken over and renamed. */
export const SUMMARY_TAB = 'خلاصه';
const SUMMARY_ALIASES = [SUMMARY_TAB, 'Summary'];
const DEFAULT_TAB_NAME = /^(Sheet|برگه|شیت)\s*\d+$/i;

const FONT = 'Vazirmatn';

type Group = 'info' | 'price' | 'cost' | 'convertible' | 'tracking' | 'other';

export const GROUP_COLOR: Record<Group, string> = {
  info: '#0f766e',
  price: '#b45309',
  cost: '#3730a3',
  convertible: '#6d28d9',
  tracking: '#334155',
  other: '#475569',
};

const GROUP_OF: Record<ColumnKey, Group> = {
  token: 'info',
  title: 'info',
  neighbourhood: 'info',
  area: 'info',
  rooms: 'info',
  yearBuilt: 'info',
  floor: 'info',
  elevator: 'info',
  parking: 'info',
  deposit: 'price',
  rent: 'price',
  prevDeposit: 'price',
  prevRent: 'price',
  priceChangedAt: 'price',
  realMonthly: 'cost',
  realTotal: 'cost',
  realRent: 'cost',
  commission: 'cost',
  depositErosion: 'cost',
  realMonthlyPerM2: 'cost',
  cheapestEndMonthly: 'cost',
  convertible: 'convertible',
  conversionRate: 'convertible',
  lowEndDeposit: 'convertible',
  lowEndRent: 'convertible',
  highEndDeposit: 'convertible',
  highEndRent: 'convertible',
  note: 'tracking',
  savedAt: 'tracking',
  updatedAt: 'tracking',
  removedAt: 'tracking',
};

/** Toman amounts shown in millions: 25000000 → "25.0 میلیون". */
export const FMT_MILLION = '#,##0.0,," میلیون"';
/** Per-m² cost shown in thousands: 310000 → "310 هزار". */
export const FMT_THOUSAND = '#,##0," هزار"';
const FMT_DATE = 'yyyy/mm/dd hh:mm';
/** Already-divided values in the Summary tables. */
const FMT_MILLION_PLAIN = '#,##0.0" میلیون"';
const FMT_THOUSAND_PLAIN = '#,##0" هزار"';

const NUMBER_FORMAT: Partial<Record<ColumnKey, string>> = {
  deposit: FMT_MILLION,
  rent: FMT_MILLION,
  prevDeposit: FMT_MILLION,
  prevRent: FMT_MILLION,
  realMonthly: FMT_MILLION,
  realTotal: FMT_MILLION,
  realRent: FMT_MILLION,
  commission: FMT_MILLION,
  depositErosion: FMT_MILLION,
  cheapestEndMonthly: FMT_MILLION,
  lowEndDeposit: FMT_MILLION,
  lowEndRent: FMT_MILLION,
  highEndDeposit: FMT_MILLION,
  highEndRent: FMT_MILLION,
  realMonthlyPerM2: FMT_THOUSAND,
  area: '0" م²"',
  rooms: '0',
  yearBuilt: '0',
  conversionRate: '0.0"٪"',
  savedAt: FMT_DATE,
  updatedAt: FMT_DATE,
  removedAt: FMT_DATE,
  priceChangedAt: FMT_DATE,
};

const WIDTH: Partial<Record<ColumnKey, number>> = {
  token: 90,
  title: 260,
  neighbourhood: 130,
  note: 280,
  rooms: 60,
  floor: 70,
  elevator: 75,
  parking: 75,
  convertible: 80,
  savedAt: 130,
  updatedAt: 130,
  removedAt: 130,
  priceChangedAt: 130,
};
const DEFAULT_WIDTH = 115;

/** Text columns keep the natural (right-to-left) alignment; the rest are centred. */
const TEXT_COLUMNS: ReadonlySet<ColumnKey> = new Set(['title', 'neighbourhood', 'note']);
const BOOL_COLUMNS: readonly ColumnKey[] = ['elevator', 'parking', 'convertible'];
const SCALE_COLUMNS: readonly ColumnKey[] = ['realMonthly', 'realMonthlyPerM2', 'cheapestEndMonthly'];

/** 1 → "A", 27 → "AA". */
export function columnLetter(col: number): string {
  let s = '';
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

export interface PlannedColumn {
  /** 1-based column number. */
  col: number;
  letter: string;
  header: string;
  key: ColumnKey | null;
  group: Group;
}

export interface ColumnPlan {
  /** The full header row to write (existing headers kept, missing ones appended). */
  headers: string[];
  columns: PlannedColumn[];
  byKey: Record<ColumnKey, PlannedColumn>;
}

/**
 * Header row after formatting: what is there stays where it is (columns are found
 * by header name), and missing schema headers go after the last used one, as
 * `SheetTable.ensureHeaders` does. An empty row gets the schema order.
 */
export function planColumns(headerRow: readonly Cell[]): ColumnPlan {
  const headers = headerRow.map((h) => (h === null || h === undefined ? '' : String(h).trim()));
  while (headers.length > 0 && headers[headers.length - 1] === '') headers.pop();
  const present = new Set(headers);
  for (const { header } of SHEET_COLUMNS) if (!present.has(header)) headers.push(header);

  const keyOf = new Map<string, ColumnKey>(SHEET_COLUMNS.map((c) => [c.header, c.key]));
  const columns = headers.map((header, i): PlannedColumn => {
    const key = keyOf.get(header) ?? null;
    return { col: i + 1, letter: columnLetter(i + 1), header, key, group: key ? GROUP_OF[key] : 'other' };
  });
  const byKey = {} as Record<ColumnKey, PlannedColumn>;
  for (const c of columns) if (c.key && !byKey[c.key]) byKey[c.key] = c;
  return { headers, columns, byKey };
}

/** `'tab'!L2:L`: a whole data column of the main tab. */
function colRef(tab: string, letter: string): string {
  return `'${tab.replace(/'/g, "''")}'!${letter}2:${letter}`;
}

export interface SummaryFormulas {
  activeCount: string;
  cheapest: string;
  average: string;
  dearest: string;
  priceChanged: string;
  cheapestTitle: string;
  top10: string;
  byNeighbourhood: string;
  scatter: string;
  meta: (key: MetaKey) => string;
}

/** Summary formulas over the main tab; Removed rows (a `removedAt` value) never count. */
export function summaryFormulas(tab: string, plan: ColumnPlan): SummaryFormulas {
  const r = (k: ColumnKey) => colRef(tab, plan.byKey[k].letter);
  const TK = r('token');
  const T = r('title');
  const N = r('neighbourhood');
  const M = r('realMonthly');
  const A = r('area');
  const PM = r('realMonthlyPerM2');
  const R = r('removedAt');
  const PC = r('priceChangedAt');
  const none = `COUNTIFS(${M},">0",${R},"")=0`;
  return {
    activeCount: `=COUNTIFS(${TK},"<>",${R},"")`,
    cheapest: `=IF(${none},"—",MINIFS(${M},${R},""))`,
    average: `=IFERROR(AVERAGEIFS(${M},${R},"",${M},">0"),"—")`,
    dearest: `=IF(${none},"—",MAXIFS(${M},${R},""))`,
    priceChanged: `=COUNTIFS(${TK},"<>",${PC},"<>",${R},"")`,
    cheapestTitle: `=IF(${none},"—",IFERROR(INDEX(FILTER(${T},${R}="",${M}=MINIFS(${M},${R},"")),1),"—"))`,
    top10:
      `=IFERROR(ARRAYFORMULA(SORTN(FILTER({${T},${N},${M}/1000000,${A},IF(ISNUMBER(${PM}),${PM}/1000,)},` +
      `${R}="",ISNUMBER(${M})),10,0,3,TRUE)),"هنوز آگهی ذخیره‌شده‌ای نیست")`,
    byNeighbourhood:
      `=IFERROR(QUERY(ARRAYFORMULA(FILTER({${N},${M}/1000000},${R}="",ISNUMBER(${M}),${N}<>"")),` +
      `"select Col1, count(Col2), avg(Col2), min(Col2) group by Col1 order by avg(Col2) ` +
      `label Col1 'محله', count(Col2) 'تعداد', avg(Col2) 'میانگین', min(Col2) 'کمترین'",0),"—")`,
    scatter: `=IFERROR(ARRAYFORMULA(FILTER({${A},${M}/1000000},${R}="",ISNUMBER(${M}),ISNUMBER(${A}))),"")`,
    meta: (key) => `=IFERROR(VLOOKUP("${key}",'${META_SHEET}'!A:B,2,FALSE),"—")`,
  };
}

const META_LABEL: Record<MetaKey, [label: string, format: string]> = {
  leaseTermMonths: ['مدت قرارداد', '0" ماه"'],
  dollarRateNow: ['دلار امروز', '#,##0" تومان"'],
  dollarRate6m: ['دلار ۶ ماه بعد', '#,##0" تومان"'],
  dollarRate12m: ['دلار ۱۲ ماه بعد', '#,##0" تومان"'],
  commissionConversionRate: ['تبدیل ودیعه به اجاره (کمیسیون)', '0.0##%'],
  commissionShare: ['سهم کمیسیون از اجارهٔ معادل', '0.0##%'],
  vatRate: ['مالیات بر ارزش افزوده', '0.0##%'],
  lastRecomputeAt: ['آخرین بازمحاسبه', FMT_DATE],
  schemaVersion: ['نسخهٔ شیت', '@'],
};

// ---------------------------------------------------------------------------
// Apps Script side

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

export interface FormatResult {
  mainTab: string;
  addedHeaders: string[];
}

/** Formats the whole workbook. `app` is `SpreadsheetApp`. */
export function formatWorkbook(app: Any, ss: Any): FormatResult {
  const sheets: Any[] = ss.getSheets();
  const main = sheets[0];
  if (DEFAULT_TAB_NAME.test(String(main.getName()))) main.setName(MAIN_TAB);
  const mainName = String(main.getName());

  const lastCol = Math.max(1, Number(main.getLastColumn()) || 0);
  const headerRow: Cell[] = main.getRange(1, 1, 1, lastCol).getValues()[0] ?? [];
  const before = new Set(headerRow.map((h) => String(h ?? '').trim()));
  const plan = planColumns(headerRow);

  ensureMeta(ss);
  formatMain(app, main, plan);
  formatSummary(app, ss, mainName, plan);
  for (const sheet of ss.getSheets() as Any[]) sheet.setRightToLeft(true);
  ss.setActiveSheet(main);

  return { mainTab: mainName, addedHeaders: plan.headers.filter((h) => !before.has(h)) };
}

function ensureMeta(ss: Any): void {
  if (ss.getSheetByName(META_SHEET)) return;
  const meta = ss.insertSheet(META_SHEET);
  meta
    .getRange(1, 1, META_KEYS.length, 2)
    .setValues(META_KEYS.map((k) => [k, k === 'schemaVersion' ? SCHEMA_VERSION : '']));
  meta.hideSheet();
}

function formatMain(app: Any, sheet: Any, plan: ColumnPlan): void {
  const n = plan.headers.length;
  const maxCols = Number(sheet.getMaxColumns());
  if (maxCols < n) sheet.insertColumnsAfter(maxCols, n - maxCols);
  const rows = Math.max(2, Number(sheet.getMaxRows()));
  const dataRows = rows - 1;

  // Header row.
  const header = sheet.getRange(1, 1, 1, n);
  header
    .setValues([plan.headers])
    .setBackgrounds([plan.columns.map((c) => GROUP_COLOR[c.group])])
    .setFontColor('#ffffff')
    .setFontWeight('bold')
    .setFontFamily(FONT)
    .setFontSize(10)
    .setHorizontalAlignment('center')
    .setVerticalAlignment('middle')
    .setWrap(true);
  sheet.setRowHeight(1, 44);
  sheet.setFrozenRows(1);
  sheet.setFrozenColumns(Math.min(2, n));

  // Body.
  const body = sheet.getRange(2, 1, dataRows, n);
  body.setFontFamily(FONT).setFontSize(10).setVerticalAlignment('middle').setFontColor('#0f172a');
  for (const c of plan.columns) {
    const range = sheet.getRange(2, c.col, dataRows, 1);
    const fmt = c.key ? NUMBER_FORMAT[c.key] : undefined;
    if (fmt) range.setNumberFormat(fmt);
    range.setHorizontalAlignment(c.key && TEXT_COLUMNS.has(c.key) ? 'right' : 'center');
    sheet.setColumnWidth(c.col, (c.key && WIDTH[c.key]) || DEFAULT_WIDTH);
  }
  const k = plan.byKey;
  sheet.getRange(2, k.token.col, dataRows, 1).setFontColor('#94a3b8').setFontSize(8);
  sheet.getRange(2, k.title.col, dataRows, 1).setFontColor('#1d4ed8').setFontWeight('bold');
  sheet.getRange(2, k.note.col, dataRows, 1).setWrap(true).setFontColor('#475569');
  sheet.getRange(2, k.realMonthly.col, dataRows, 1).setFontWeight('bold');

  // Banding (data rows only, so the coloured header stays).
  for (const b of sheet.getBandings() as Any[]) b.remove();
  body
    .applyRowBanding(app.BandingTheme.CYAN, false, false)
    .setFirstRowColor('#ffffff')
    .setSecondRowColor('#f0fdfa');

  // Conditional colours: the first matching rule wins, so Removed goes first.
  const rule = () => app.newConditionalFormatRule();
  const col = (key: ColumnKey) => sheet.getRange(2, k[key].col, dataRows, 1);
  const rules: Any[] = [
    rule()
      .whenFormulaSatisfied(`=$${k.removedAt.letter}2<>""`)
      .setBackground('#f1f5f9')
      .setFontColor('#94a3b8')
      .setStrikethrough(true)
      .setRanges([body])
      .build(),
    rule()
      .whenFormulaSatisfied(`=$${k.priceChangedAt.letter}2<>""`)
      .setBackground('#fef3c7')
      .setFontColor('#92400e')
      .setBold(true)
      .setRanges([col('deposit'), col('rent')])
      .build(),
    rule()
      .whenTextEqualTo(CHECK)
      .setBackground('#dcfce7')
      .setFontColor('#15803d')
      .setRanges(BOOL_COLUMNS.map(col))
      .build(),
    rule()
      .whenTextEqualTo(CROSS)
      .setBackground('#fee2e2')
      .setFontColor('#b91c1c')
      .setRanges(BOOL_COLUMNS.map(col))
      .build(),
    ...SCALE_COLUMNS.map((key) =>
      rule()
        .setGradientMinpoint('#bbf7d0')
        .setGradientMidpointWithValue('#fef9c3', app.InterpolationType.PERCENTILE, '50')
        .setGradientMaxpoint('#fecaca')
        .setRanges([col(key)])
        .build(),
    ),
  ];
  sheet.setConditionalFormatRules(rules);

  // A filter row (sort and filter from the header) over the whole table.
  const filter = sheet.getFilter();
  if (filter) filter.remove();
  sheet.getRange(1, 1, rows, n).createFilter();
}

/** Merges a range and writes one value or formula into its first cell. */
function merged(range: Any, content: string): Any {
  range.merge();
  const cell = range.getCell(1, 1);
  if (content.startsWith('=')) cell.setFormula(content);
  else cell.setValue(content);
  return range;
}

function findSummary(ss: Any): Any | null {
  for (const name of SUMMARY_ALIASES) {
    const s = ss.getSheetByName(name);
    if (s) return s;
  }
  return null;
}

/** Summary rows and columns (1-based), shared by the layout and the charts. */
const S = {
  tableHeaderRow: 8,
  tableFirstRow: 9,
  topCol: 1, // A..E
  neighbourhoodCol: 7, // G..J
  metaCol: 12, // L..M
  scatterCol: 15, // O..P
  chartRow: 21,
};

function formatSummary(app: Any, ss: Any, mainName: string, plan: ColumnPlan): void {
  let sheet = findSummary(ss);
  if (sheet) {
    for (const chart of sheet.getCharts() as Any[]) sheet.removeChart(chart);
    for (const b of sheet.getBandings() as Any[]) b.remove();
    sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).breakApart();
    sheet.clear();
    sheet.clearConditionalFormatRules();
    if (sheet.getName() !== SUMMARY_TAB) sheet.setName(SUMMARY_TAB);
  } else {
    sheet = ss.insertSheet(SUMMARY_TAB, 1);
  }
  const f = summaryFormulas(mainName, plan);
  const all = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  all.setFontFamily(FONT).setFontSize(10).setVerticalAlignment('middle').setFontColor('#0f172a');
  sheet.setHiddenGridlines(true);

  // Title.
  merged(sheet.getRange('A1:P1'), 'آلونک · خلاصهٔ خانه‌های ذخیره‌شده')
    .setBackground(GROUP_COLOR.info)
    .setFontColor('#ffffff')
    .setFontSize(18)
    .setFontWeight('bold')
    .setHorizontalAlignment('center');
  sheet.setRowHeight(1, 52);
  merged(sheet.getRange('A2:P2'), 'همهٔ عددها از زبانهٔ «' + mainName + '» حساب می‌شوند؛ آگهی‌های حذف‌شده در هیچ عددی نیستند.')
    .setFontColor('#64748b')
    .setFontStyle('italic')
    .setHorizontalAlignment('center');

  // KPI cards: label row 3, value row 4.
  const cards: [label: string, formula: string, format: string, color: string][] = [
    ['آگهی فعال', f.activeCount, '0', GROUP_COLOR.info],
    ['ارزان‌ترین هزینهٔ ماهانه', f.cheapest, FMT_MILLION, '#15803d'],
    ['میانگین هزینهٔ ماهانه', f.average, FMT_MILLION, GROUP_COLOR.cost],
    ['گران‌ترین هزینهٔ ماهانه', f.dearest, FMT_MILLION, '#b91c1c'],
    ['تغییر قیمت داشته', f.priceChanged, '0', GROUP_COLOR.price],
  ];
  cards.forEach(([label, formula, format, color], i) => {
    const c = 1 + i * 3; // A, D, G, J, M — each card spans 3 columns
    merged(sheet.getRange(3, c, 1, 3), label)
      .setBackground(color)
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
    merged(sheet.getRange(4, c, 1, 3), formula)
      .setNumberFormat(format)
      .setFontSize(20)
      .setFontWeight('bold')
      .setFontColor(color)
      .setBackground('#f8fafc')
      .setHorizontalAlignment('center')
      .setBorder(true, true, true, true, false, false, color, app.BorderStyle.SOLID_MEDIUM);
  });
  sheet.setRowHeight(3, 30);
  sheet.setRowHeight(4, 56);
  merged(sheet.getRange('A5:C5'), 'ارزان‌ترین آگهی:').setFontWeight('bold').setHorizontalAlignment('left');
  merged(sheet.getRange('D5:O5'), f.cheapestTitle)
    .setFontWeight('bold')
    .setFontColor('#15803d')
    .setFontSize(12);
  sheet.setRowHeight(5, 30);

  // Section titles (row 7) and table headers (row 8).
  const section = (a1: string, text: string, color: string) =>
    merged(sheet.getRange(a1), text)
      .setFontWeight('bold')
      .setFontSize(12)
      .setFontColor(color)
      .setBorder(null, null, true, null, null, null, color, app.BorderStyle.SOLID_MEDIUM);
  section('A7:E7', 'ده آگهی ارزان‌تر (هزینهٔ واقعی ماهانه)', GROUP_COLOR.cost);
  section('G7:J7', 'به تفکیک محله (میلیون تومان)', GROUP_COLOR.info);
  section('L7:M7', 'فرض‌های هزینه', GROUP_COLOR.tracking);
  section('O7:P7', 'دادهٔ نمودار متراژ', GROUP_COLOR.other);

  const headerStyle = (range: Any, color: string) =>
    range
      .setBackground(color)
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setHorizontalAlignment('center')
      .setWrap(true);
  const H = S.tableHeaderRow;
  const F = S.tableFirstRow;

  // Ten cheapest.
  headerStyle(
    sheet.getRange(H, S.topCol, 1, 5).setValues([['آگهی', 'محله', 'هزینهٔ ماهانه', 'متراژ', 'هر متر']]),
    GROUP_COLOR.cost,
  );
  sheet.getRange(F, S.topCol).setFormula(f.top10);
  sheet.getRange(F, S.topCol + 2, 10, 1).setNumberFormat(FMT_MILLION_PLAIN).setFontWeight('bold');
  sheet.getRange(F, S.topCol + 3, 10, 1).setNumberFormat('0" م²"');
  sheet.getRange(F, S.topCol + 4, 10, 1).setNumberFormat(FMT_THOUSAND_PLAIN);
  sheet.getRange(F, S.topCol + 1, 10, 4).setHorizontalAlignment('center');
  sheet
    .getRange(F, S.topCol, 10, 5)
    .applyRowBanding(app.BandingTheme.INDIGO, false, false)
    .setFirstRowColor('#ffffff')
    .setSecondRowColor('#eef2ff');

  // By neighbourhood: QUERY writes its own header row at row 8.
  sheet.getRange(H, S.neighbourhoodCol).setFormula(f.byNeighbourhood);
  headerStyle(sheet.getRange(H, S.neighbourhoodCol, 1, 4), GROUP_COLOR.info);
  sheet.getRange(F, S.neighbourhoodCol + 1, 40, 1).setNumberFormat('0').setHorizontalAlignment('center');
  sheet.getRange(F, S.neighbourhoodCol + 2, 40, 2).setNumberFormat('#,##0.0').setHorizontalAlignment('center');

  // Assumptions from `_meta`.
  const metaKeys: MetaKey[] = [...META_KEYS.filter((key) => key !== 'schemaVersion'), 'schemaVersion'];
  headerStyle(sheet.getRange(H, S.metaCol, 1, 2).setValues([['تنظیم', 'مقدار']]), GROUP_COLOR.tracking);
  metaKeys.forEach((key, i) => {
    const [label, format] = META_LABEL[key];
    sheet.getRange(F + i, S.metaCol).setValue(label).setFontWeight('bold');
    sheet.getRange(F + i, S.metaCol + 1).setFormula(f.meta(key)).setNumberFormat(format).setHorizontalAlignment('center');
  });
  sheet
    .getRange(H, S.metaCol, metaKeys.length + 1, 2)
    .setBorder(true, true, true, true, false, true, '#cbd5e1', app.BorderStyle.SOLID);

  // Scatter helper data (area, monthly cost in millions).
  headerStyle(sheet.getRange(H, S.scatterCol, 1, 2).setValues([['متراژ', 'هزینهٔ ماهانه']]), GROUP_COLOR.other);
  sheet.getRange(F, S.scatterCol).setFormula(f.scatter);
  sheet.getRange(F, S.scatterCol, 500, 2).setFontColor('#94a3b8').setNumberFormat('#,##0.0');

  // Column widths.
  const widths: [col: number, width: number][] = [
    [1, 230], [2, 120], [3, 110], [4, 80], [5, 90], [6, 24],
    [7, 130], [8, 60], [9, 90], [10, 90], [11, 24],
    [12, 150], [13, 130], [14, 24], [15, 70], [16, 90],
  ];
  for (const [c, w] of widths) sheet.setColumnWidth(c, w);
  sheet.setRowHeight(H, 36);

  // Charts.
  const top = (c: number, rows: number) => sheet.getRange(H, c, rows + 1, 1);
  const chart = (
    builder: Any,
    title: string,
    row: number,
    col: number,
    colors: string[],
    extra: Record<string, unknown> = {},
  ) => {
    for (const [k, v] of Object.entries(extra)) builder.setOption(k, v);
    return builder
      .setPosition(row, col, 0, 0)
      .setNumHeaders(1)
      .setOption('title', title)
      .setOption('titleTextStyle', { fontName: FONT, fontSize: 13, bold: true })
      .setOption('fontName', FONT)
      .setOption('legend', { position: 'none' })
      .setOption('colors', colors)
      .setOption('width', 620)
      .setOption('height', 360)
      .build();
  };
  sheet.insertChart(
    chart(
      sheet.newChart().asBarChart().addRange(top(S.topCol, 10)).addRange(top(S.topCol + 2, 10)),
      'ده آگهی ارزان‌تر: هزینهٔ واقعی ماهانه (میلیون تومان)',
      S.chartRow,
      1,
      ['#3730a3'],
    ),
  );
  sheet.insertChart(
    chart(
      sheet
        .newChart()
        .asColumnChart()
        .addRange(top(S.neighbourhoodCol, 40))
        .addRange(top(S.neighbourhoodCol + 2, 40)),
      'میانگین هزینهٔ ماهانه در هر محله (میلیون تومان)',
      S.chartRow,
      7,
      ['#0f766e'],
    ),
  );
  sheet.insertChart(
    chart(
      sheet.newChart().asScatterChart().addRange(sheet.getRange(H, S.scatterCol, 501, 2)),
      'متراژ و هزینهٔ ماهانه (میلیون تومان)',
      S.chartRow + 19,
      1,
      ['#b45309'],
      { hAxis: { title: 'متراژ (متر مربع)' }, vAxis: { title: 'هزینهٔ ماهانه (میلیون)' }, pointSize: 7 },
    ),
  );
}

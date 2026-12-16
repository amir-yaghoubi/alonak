/**
 * Apps Script core (spec §8.1, §8.2, §11). Pure: it works on a 2-D array of cell
 * values plus a header map, and reaches the spreadsheet only through `SheetStore`.
 * `adapter.ts` implements the store with SpreadsheetApp; `memoryStore.ts` with an
 * in-memory array for tests and the contract harness.
 *
 * Adding an action: add its types to `SheetActions` in
 * `src/shared/sheetSchema.ts`, then a handler to `ACTIONS` below. Handlers mutate
 * the `SheetTable` (only the cells they `set` are written back) and may call
 * `ctx.store.writeMeta`. Every action already runs under the script lock.
 */
import {
  CHECK,
  COST_SETTING_KEYS,
  CROSS,
  HEADERS,
  META_KEYS,
  RECOMPUTE_KEYS,
  SCHEMA_VERSION,
  SENTINEL_TEXT,
  SCRIPT_KEYS,
  SHEET_COLUMNS,
  parseSchemaVersion,
  sameMajor,
  type ActionName,
  type ColumnKey,
  type Envelope,
  type EnvelopeError,
  type ErrorCode,
  type RecordedPrice,
  type RowSummary,
  type SheetActions,
  type SheetMeta,
  type UpsertKey,
} from '../src/shared/sheetSchema';
import { perSquareMetre, type CostSettings } from '../src/cost/model';
import type { PriceSentinel, SentinelKind } from '../src/divar/types';

/** A cell value as `Range.getValues()` returns it ('' for empty). */
export type Cell = string | number | boolean | Date;

/** A run of contiguous cells in one row to write back; 0-based indexes. */
export interface CellRun {
  row: number;
  col: number;
  values: Cell[];
}

/** The spreadsheet as the core sees it. Row 0 of the main tab is the header row. */
export interface SheetStore {
  title(): string;
  /** The first tab's data range (at least `[['']]`). */
  readMain(): Cell[][];
  writeMain(runs: CellRun[]): void;
  /** The `_meta` tab's values, or null when there is no `_meta` tab. */
  readMeta(): Cell[][] | null;
  /** Replace `_meta`'s contents, creating the (hidden) tab when missing. */
  writeMeta(values: Cell[][]): void;
  withLock<T>(fn: () => T): T;
}

export interface CoreEnv {
  store: SheetStore;
  /** The secret in script properties; null before `راه‌اندازی` ran. */
  secret: string | null;
  now(): Date;
  /** The script's schema version; tests override it. */
  schemaVersion?: string;
}

export interface ActionContext {
  table: SheetTable;
  store: SheetStore;
  now: Date;
  schemaVersion: string;
}

/** Throw from a handler to answer `{ok:false, error:{code:'bad_request'}}`. */
export class BadRequest extends Error {}

// ── Table ───────────────────────────────────────────────────────────────────

/** The first tab: cells, a header-name → column map, and the set of edited cells. */
export class SheetTable {
  private readonly cols = new Map<string, number>();
  private readonly dirty = new Map<number, Set<number>>();

  private constructor(private readonly cells: Cell[][]) {
    if (cells.length === 0) cells.push(['']);
    cells[0]!.forEach((h, c) => {
      const name = String(h).trim();
      if (name && !this.cols.has(name)) this.cols.set(name, c);
    });
  }

  /** Wrap a `getValues()` array. The array is copied, never mutated. */
  static from(values: Cell[][]): SheetTable {
    return new SheetTable(values.map((r) => [...r]));
  }

  /** Column index of a key, by its header name; null when the header is missing. */
  col(key: ColumnKey): number | null {
    return this.cols.get(HEADERS[key]) ?? null;
  }

  /** Number of rows, header row included. */
  get rowCount(): number {
    return this.cells.length;
  }

  /**
   * Add the header of every missing key after the last used column (spec §8.1
   * "Headers"). Unknown columns are never touched. Returns the keys created.
   */
  ensureHeaders(): ColumnKey[] {
    const missing = SHEET_COLUMNS.filter((c) => this.col(c.key) === null);
    if (missing.length === 0) return [];
    let next = 0;
    for (const row of this.cells) {
      for (let c = row.length - 1; c >= next; c--) {
        if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
          next = c + 1;
          break;
        }
      }
    }
    for (const { key, header } of missing) {
      this.setCell(0, next, header);
      this.cols.set(header, next++);
    }
    return missing.map((c) => c.key);
  }

  /** Row index (≥ 1) holding this Listing token, or null. */
  rowOf(token: string): number | null {
    const c = this.col('token');
    if (c === null) return null;
    for (let r = 1; r < this.cells.length; r++) {
      if (String(this.cells[r]![c] ?? '').trim() === token) return r;
    }
    return null;
  }

  /** Data row indexes that carry a token, top to bottom. */
  tokenRows(): number[] {
    const c = this.col('token');
    if (c === null) return [];
    const out: number[] = [];
    for (let r = 1; r < this.cells.length; r++) {
      if (String(this.cells[r]![c] ?? '').trim() !== '') out.push(r);
    }
    return out;
  }

  /** A key's cell; '' when its column or the cell is missing. */
  get(row: number, key: ColumnKey): Cell {
    const c = this.col(key);
    return c === null ? '' : (this.cells[row]?.[c] ?? '');
  }

  /** Write a key's cell; the header must exist (`ensureHeaders` runs first). */
  set(row: number, key: ColumnKey, value: Cell): void {
    const c = this.col(key);
    if (c === null) throw new Error(`missing header for ${key}`);
    this.setCell(row, c, value);
  }

  /** A new empty row below the last one; returns its index. */
  appendRow(): number {
    this.cells.push([]);
    return this.cells.length - 1;
  }

  /** The edited cells as contiguous runs per row, top to bottom, left to right. */
  edits(): CellRun[] {
    const runs: CellRun[] = [];
    for (const row of [...this.dirty.keys()].sort((a, b) => a - b)) {
      const cols = [...this.dirty.get(row)!].sort((a, b) => a - b);
      let run: CellRun | null = null;
      for (const c of cols) {
        const v = this.cells[row]![c]!;
        if (run && c === run.col + run.values.length) run.values.push(v);
        else runs.push((run = { row, col: c, values: [v] }));
      }
    }
    return runs;
  }

  private setCell(row: number, col: number, value: Cell): void {
    while (this.cells.length <= row) this.cells.push([]);
    const r = this.cells[row]!;
    while (r.length < col) r.push('');
    r[col] = value;
    let set = this.dirty.get(row);
    if (!set) this.dirty.set(row, (set = new Set()));
    set.add(col);
  }
}

// ── Cell decoding ───────────────────────────────────────────────────────────

const SENTINEL_BY_TEXT = new Map<string, SentinelKind>(
  (Object.entries(SENTINEL_TEXT) as [SentinelKind, string][]).map(([kind, text]) => [text, kind]),
);

function isEmpty(v: Cell | null | undefined): boolean {
  return v === '' || v === null || v === undefined;
}

/** A number from a number cell or plain numeric text; null otherwise. */
export function cellNumber(v: Cell | null | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^\s*-?\d+(\.\d+)?\s*$/.test(v)) return Number(v);
  return null;
}

/** ISO time from a Date cell or text; null when empty. */
export function cellTime(v: Cell | null | undefined): string | null {
  if (isEmpty(v)) return null;
  if (v instanceof Date) return v.toISOString();
  return String(v);
}

function cellText(v: Cell | null | undefined): string {
  if (isEmpty(v)) return '';
  // `asText` guards formula-like text with an apostrophe; Sheets hides it on read,
  // the in-memory store does not.
  return String(v).replace(/^'(?==)/, '');
}

/** Text that Sheets would parse as a formula is stored with a leading apostrophe. */
function asText(v: string): string {
  return v.startsWith('=') ? `'${v}` : v;
}

function cellBool(v: Cell): boolean {
  return v === true || String(v).trim() === CHECK;
}

function sentinelIn(v: Cell, field: PriceSentinel['field']): PriceSentinel | null {
  const kind = typeof v === 'string' ? SENTINEL_BY_TEXT.get(v.trim()) : undefined;
  return kind ? { field, kind } : null;
}

function rangeEnd(table: SheetTable, row: number, d: ColumnKey, r: ColumnKey) {
  const deposit = cellNumber(table.get(row, d));
  const rent = cellNumber(table.get(row, r));
  return deposit !== null && rent !== null ? { deposit, rent } : null;
}

/** The recorded price inputs, read back from a row's cells (spec §8.1 `price`). */
export function readPrice(table: SheetTable, row: number): RecordedPrice {
  const depositCell = table.get(row, 'deposit');
  const rentCell = table.get(row, 'rent');
  return {
    deposit: cellNumber(depositCell),
    rent: cellNumber(rentCell),
    sentinel: sentinelIn(depositCell, 'deposit') ?? sentinelIn(rentCell, 'rent'),
    convertible: cellBool(table.get(row, 'convertible')),
    lowEnd: rangeEnd(table, row, 'lowEndDeposit', 'lowEndRent'),
    highEnd: rangeEnd(table, row, 'highEndDeposit', 'highEndRent'),
  };
}

/** What `list`, `upsert` and `unsave` return for a row. */
export function rowSummary(table: SheetTable, row: number): RowSummary {
  return {
    token: String(table.get(row, 'token')).trim(),
    note: cellText(table.get(row, 'note')),
    updatedAt: cellTime(table.get(row, 'updatedAt')),
    removedAt: cellTime(table.get(row, 'removedAt')),
    price: readPrice(table, row),
  };
}


/** The `_meta` snapshot (layout: `META_KEYS`), or null when absent or incomplete. */
export function readMeta(values: Cell[][] | null): SheetMeta | null {
  if (!values) return null;
  const byKey = new Map<string, Cell>();
  for (const [k, v] of values) if (k !== undefined) byKey.set(String(k).trim(), v ?? '');
  const costSettings = {} as CostSettings;
  for (const k of COST_SETTING_KEYS) {
    const n = cellNumber(byKey.get(k));
    if (n === null) return null;
    costSettings[k] = n;
  }
  return { costSettings, lastRecomputeAt: cellTime(byKey.get('lastRecomputeAt')) };
}

/** `_meta` rows in `META_KEYS` order, for `recomputeAll` (slice 08). */
export function metaRows(costSettings: CostSettings, schemaVersion: string, lastRecomputeAt: string): Cell[][] {
  return META_KEYS.map((k) => {
    if (k === 'schemaVersion') return [k, schemaVersion];
    if (k === 'lastRecomputeAt') return [k, lastRecomputeAt];
    return [k, costSettings[k]];
  });
}

// ── Writes ──────────────────────────────────────────────────────────────────

/** A Divar token: letters, digits, `_` and `-` (it also lands inside the link formula). */
const TOKEN = /^[A-Za-z0-9_-]{1,64}$/;

const UPSERT_KEYS = new Set<string>(
  SHEET_COLUMNS.map((c) => c.key).filter((k) => (SCRIPT_KEYS as readonly string[]).indexOf(k) < 0),
);

function tokenArg(v: unknown): string {
  if (typeof v !== 'string' || !TOKEN.test(v)) throw new BadRequest('token must be a Divar token');
  return v;
}

/** The cell for one `upsert` value (spec §8.2): ✓/✗, the link cell, '' for null. */
function upsertCell(key: UpsertKey, value: unknown, token: string): Cell {
  if (value === null) return '';
  if (typeof value === 'boolean') return value ? CHECK : CROSS;
  if (typeof value === 'number') {
    if (!isFinite(value)) throw new BadRequest(`${key} is not a finite number`);
    return value;
  }
  if (typeof value !== 'string') throw new BadRequest(`${key} must be text, a number, a boolean or null`);
  if (key === 'title') {
    return `=HYPERLINK("https://divar.ir/v/${token}", "${value.replace(/"/g, '""')}")`;
  }
  return asText(value);
}

/**
 * `upsert` (spec §8.1): find the row by token or append one; write only the keys
 * present in `row` (an absent key keeps its cell); set `updatedAt`, `savedAt` on
 * first insert, and clear `removedAt`. Price history: see `shiftPriceHistory`.
 */
function upsert(args: Record<string, unknown>, ctx: ActionContext): { row: RowSummary } {
  const row = args.row;
  if (typeof row !== 'object' || row === null || Array.isArray(row)) throw new BadRequest('row must be an object');
  const values = row as Record<string, unknown>;
  const token = tokenArg(values.token);
  const cells: [UpsertKey, Cell][] = [];
  for (const key of Object.keys(values)) {
    if (key === 'token') continue;
    if (!UPSERT_KEYS.has(key)) throw new BadRequest(`row key not writable: ${key}`);
    cells.push([key as UpsertKey, upsertCell(key as UpsertKey, values[key], token)]);
  }

  const { table, now } = ctx;
  let r = table.rowOf(token);
  if (r === null) {
    r = table.appendRow();
    table.set(r, 'token', token);
  }
  const before = splitCells(table, r);
  for (const [key, value] of cells) table.set(r, key, value);
  shiftPriceHistory(table, r, before, now);
  if (isEmpty(table.get(r, 'savedAt'))) table.set(r, 'savedAt', now);
  table.set(r, 'updatedAt', now);
  if (!isEmpty(table.get(r, 'removedAt'))) table.set(r, 'removedAt', '');
  return { row: rowSummary(table, r) };
}

/** A row's advertised split as stored: the Deposit and rent cells (numbers or sentinel text). */
function splitCells(table: SheetTable, row: number): [Cell, Cell] {
  return [table.get(row, 'deposit'), table.get(row, 'rent')];
}

/** One price cell for comparison: the number when it reads as one, else its trimmed text. */
function priceKey(v: Cell): string {
  const n = cellNumber(v);
  return n !== null ? `n:${n}` : `t:${cellText(v).trim()}`;
}

/**
 * Price history (spec §8.1, §8.6): when an upsert changes the advertised split or
 * the sentinel, copy the old Deposit and rent into `ودیعه قبلی` / `اجاره قبلی` and
 * stamp `تغییر قیمت در`. One level only; range ends are not tracked. A row with no
 * recorded split yet (a first insert) has no history to keep.
 */
function shiftPriceHistory(table: SheetTable, row: number, before: [Cell, Cell], now: Date): void {
  if (isEmpty(before[0]) && isEmpty(before[1])) return;
  const after = splitCells(table, row);
  if (priceKey(before[0]) === priceKey(after[0]) && priceKey(before[1]) === priceKey(after[1])) return;
  table.set(row, 'prevDeposit', before[0]);
  table.set(row, 'prevRent', before[1]);
  table.set(row, 'priceChangedAt', now);
}

/** `unsave` (spec §8.1): set `removedAt`; keep the row. No row = a no-op success. */
function unsave(args: Record<string, unknown>, ctx: ActionContext): { row: RowSummary | null } {
  const token = tokenArg(args.token);
  const r = ctx.table.rowOf(token);
  if (r === null) return { row: null };
  ctx.table.set(r, 'removedAt', ctx.now);
  return { row: rowSummary(ctx.table, r) };
}

/** Cost settings from `recomputeAll`'s args: the `_meta` keys only, each a finite number. */
function costSettingsArg(v: unknown): CostSettings {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new BadRequest('costSettings must be an object');
  const out = {} as CostSettings;
  for (const k of COST_SETTING_KEYS) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n !== 'number' || !isFinite(n)) throw new BadRequest(`costSettings.${k} must be a finite number`);
    out[k] = n;
  }
  return out;
}

const RECOMPUTE_KEY_SET = new Set<string>(RECOMPUTE_KEYS);

/**
 * `recomputeAll` (spec §8.1): write the cost columns of each listed token,
 * Removed rows included, then `_meta`. Tokens with no row are skipped. Every
 * argument is checked before anything is written.
 */
function recomputeAll(args: Record<string, unknown>, ctx: ActionContext): { updated: number } {
  const costSettings = costSettingsArg(args.costSettings);
  if (!Array.isArray(args.rows)) throw new BadRequest('rows must be an array');
  const rows = args.rows.map((item: unknown) => {
    if (typeof item !== 'object' || item === null) throw new BadRequest('each row must be an object');
    const { token, figures } = item as Record<string, unknown>;
    if (typeof figures !== 'object' || figures === null || Array.isArray(figures)) {
      throw new BadRequest('figures must be an object');
    }
    const cells: [ColumnKey, Cell][] = [];
    for (const key of Object.keys(figures)) {
      if (!RECOMPUTE_KEY_SET.has(key)) throw new BadRequest(`figure key not writable: ${key}`);
      const value = (figures as Record<string, unknown>)[key];
      if (value !== null && (typeof value !== 'number' || !isFinite(value))) {
        throw new BadRequest(`${key} must be a finite number or null`);
      }
      cells.push([key as ColumnKey, value === null ? '' : value]);
    }
    return { token: tokenArg(token), cells };
  });

  const { table } = ctx;
  const rowByToken = new Map<string, number>();
  for (const r of table.tokenRows()) {
    const t = String(table.get(r, 'token')).trim();
    if (!rowByToken.has(t)) rowByToken.set(t, r);
  }
  let updated = 0;
  for (const { token, cells } of rows) {
    const r = rowByToken.get(token);
    if (r === undefined) continue;
    for (const [key, value] of cells) table.set(r, key, value);
    // `savedState` has no area: per-m² comes from the row's own area cell.
    const monthly = cellNumber(table.get(r, 'realMonthly'));
    const perM2 = monthly === null ? null : perSquareMetre(monthly, cellNumber(table.get(r, 'area')));
    table.set(r, 'realMonthlyPerM2', perM2 === null ? '' : Math.round(perM2));
    updated++;
  }
  ctx.store.writeMeta(metaRows(costSettings, ctx.schemaVersion, ctx.now.toISOString()));
  return { updated };
}

// ── Actions ─────────────────────────────────────────────────────────────────

type Handlers = {
  [A in ActionName]: (args: Record<string, unknown>, ctx: ActionContext) => SheetActions[A]['data'];
};

export const ACTIONS: Handlers = {
  ping: (_args, ctx) => ({
    schemaVersion: ctx.schemaVersion,
    title: ctx.store.title(),
    meta: readMeta(ctx.store.readMeta()),
  }),
  list: (_args, ctx) => ({ rows: ctx.table.tokenRows().map((r) => rowSummary(ctx.table, r)) }),
  upsert,
  unsave,
  recomputeAll,
};

function fail(code: ErrorCode, message: string, extra: Partial<EnvelopeError> = {}): Envelope<never> {
  return { ok: false, error: { code, message, ...extra } };
}

/**
 * One web-app call: the POST body text in, the envelope out (spec §8.1).
 * Checks run in order: JSON shape, secret, schema major, action.
 */
export function handleRequest(body: string, env: CoreEnv): Envelope {
  const version = env.schemaVersion ?? SCHEMA_VERSION;
  let req: unknown;
  try {
    req = JSON.parse(body);
  } catch {
    return fail('bad_request', 'body is not JSON');
  }
  if (typeof req !== 'object' || req === null || Array.isArray(req)) return fail('bad_request', 'body is not an object');
  const { secret, action, schemaVersion, ...args } = req as Record<string, unknown>;

  if (!env.secret) return fail('bad_secret', 'no secret is set up: run آلونک > راه‌اندازی in the sheet');
  if (typeof secret !== 'string' || !safeEqual(secret, env.secret)) return fail('bad_secret', 'wrong secret');

  if (!parseSchemaVersion(schemaVersion)) return fail('bad_request', 'missing or malformed schemaVersion');
  if (!sameMajor(schemaVersion, version)) {
    return fail('schema_mismatch', `script schema ${version}, extension schema ${String(schemaVersion)}`, {
      scriptVersion: version,
    });
  }

  if (typeof action !== 'string' || !Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
    return fail('bad_request', `unknown action: ${String(action)}`);
  }
  const handler = ACTIONS[action as ActionName];

  try {
    const data = env.store.withLock(() => {
      const table = SheetTable.from(env.store.readMain());
      table.ensureHeaders();
      const out = handler(args, { table, store: env.store, now: env.now(), schemaVersion: version });
      const runs = table.edits();
      if (runs.length > 0) env.store.writeMain(runs);
      return out;
    });
    return { ok: true, data };
  } catch (err) {
    if (err instanceof BadRequest) return fail('bad_request', err.message);
    return fail('internal', String(err));
  }
}

/** Compare without stopping at the first differing character. */
function safeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

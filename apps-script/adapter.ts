/**
 * Apps Script adapter (spec §8.1, §8.3): the `SheetStore` over SpreadsheetApp,
 * script properties, the script lock and the JSON text output. Thin on purpose:
 * all behaviour lives in `core.ts`.
 */
import { META_SHEET, SCHEMA_VERSION, type Envelope } from '../src/shared/sheetSchema';
import type { Cell, CellRun, CoreEnv, SheetStore } from './core';
import { gas, type GasSheet, type GasSpreadsheet } from './gas';

/** Script property names. */
export const PROP_SHEET_ID = 'ALONAK_SHEET_ID';
export const PROP_SECRET = 'ALONAK_SECRET';

const LOCK_WAIT_MS = 20_000;

/** The store over the sheet `openById(sheetId)`; the spreadsheet opens on first use. */
export function createSpreadsheetStore(sheetId: string | null): SheetStore {
  let ss: GasSpreadsheet | null = null;
  const book = (): GasSpreadsheet => {
    if (!sheetId) throw new Error('no sheet ID is set up: run آلونک > راه‌اندازی in the sheet');
    return (ss ??= gas().SpreadsheetApp.openById(sheetId));
  };
  const main = (): GasSheet => {
    const first = book().getSheets()[0];
    if (!first) throw new Error('the spreadsheet has no tabs');
    return first;
  };
  return {
    title: () => book().getName(),
    readMain: () => main().getDataRange().getValues(),
    writeMain(runs: CellRun[]) {
      const sheet = main();
      for (const { row, col, values } of runs) sheet.getRange(row + 1, col + 1, 1, values.length).setValues([values]);
    },
    readMeta() {
      const meta = book().getSheetByName(META_SHEET);
      return meta ? meta.getDataRange().getValues() : null;
    },
    writeMeta(values: Cell[][]) {
      let meta = book().getSheetByName(META_SHEET);
      if (!meta) {
        meta = book().insertSheet(META_SHEET);
        meta.hideSheet();
      }
      meta.clearContents();
      const width = Math.max(1, ...values.map((r) => r.length));
      const rect = values.map((r) => [...r, ...Array<Cell>(width - r.length).fill('')]);
      if (rect.length > 0) meta.getRange(1, 1, rect.length, width).setValues(rect);
    },
    withLock<T>(fn: () => T): T {
      const lock = gas().LockService.getScriptLock();
      lock.waitLock(LOCK_WAIT_MS);
      try {
        return fn();
      } finally {
        lock.releaseLock();
      }
    },
  };
}

/** The core's environment, from script properties. */
export function coreEnv(): CoreEnv {
  const props = gas().PropertiesService.getScriptProperties();
  return {
    store: createSpreadsheetStore(props.getProperty(PROP_SHEET_ID)),
    secret: props.getProperty(PROP_SECRET),
    now: () => new Date(),
    schemaVersion: SCHEMA_VERSION,
  };
}

/** An envelope as JSON text output. Apps Script cannot set the HTTP status. */
export function jsonOutput(envelope: Envelope) {
  const { ContentService } = gas();
  return ContentService.createTextOutput(JSON.stringify(envelope)).setMimeType(ContentService.MimeType.JSON);
}

/** A fresh random secret: two v4 UUIDs without dashes (64 hex chars). */
export function newSecret(): string {
  const { Utilities } = gas();
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

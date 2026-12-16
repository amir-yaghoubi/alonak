/**
 * The few Apps Script services the adapter uses, typed by hand (no
 * @types/google-apps-script, which would put its globals into the extension too).
 * Type-only: nothing here is emitted.
 */
import type { Cell } from './core';

export interface GasRange {
  getValues(): Cell[][];
  setValues(values: Cell[][]): GasRange;
}

export interface GasSheet {
  getName(): string;
  getDataRange(): GasRange;
  getRange(row: number, column: number, numRows: number, numColumns: number): GasRange;
  clearContents(): GasSheet;
  hideSheet(): GasSheet;
}

export interface GasSpreadsheet {
  getId(): string;
  getName(): string;
  getSheets(): GasSheet[];
  getSheetByName(name: string): GasSheet | null;
  insertSheet(name: string): GasSheet;
}

export interface GasUi {
  createMenu(caption: string): GasMenu;
  alert(title: string, prompt: string, buttons: unknown): unknown;
  ButtonSet: { OK: unknown; YES_NO: unknown };
  Button: { YES: unknown; NO: unknown };
}

export interface GasMenu {
  addItem(caption: string, functionName: string): GasMenu;
  addToUi(): void;
}

export interface GasSpreadsheetApp {
  openById(id: string): GasSpreadsheet;
  getActiveSpreadsheet(): GasSpreadsheet;
  getUi(): GasUi;
}

export interface GasProperties {
  getProperty(key: string): string | null;
  setProperty(key: string, value: string): GasProperties;
}

export interface GasLock {
  waitLock(timeoutInMillis: number): void;
  releaseLock(): void;
}

export interface GasTextOutput {
  setMimeType(mimeType: unknown): GasTextOutput;
}

export interface GasServices {
  SpreadsheetApp: GasSpreadsheetApp;
  PropertiesService: { getScriptProperties(): GasProperties };
  LockService: { getScriptLock(): GasLock };
  ContentService: { createTextOutput(content: string): GasTextOutput; MimeType: { JSON: unknown } };
  Utilities: { getUuid(): string };
}

/** Apps Script's global services, read off the global object at call time. */
export function gas(): GasServices {
  return globalThis as unknown as GasServices;
}

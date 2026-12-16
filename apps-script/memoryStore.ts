/**
 * In-memory `SheetStore` for the script-core tests and the extension ↔ script
 * contract harness. Never bundled into Code.gs (entry.ts does not import it).
 */
import type { Cell, CellRun, SheetStore } from './core';

export interface MemoryStore extends SheetStore {
  /** The first tab; row 0 = headers. Mutated by `writeMain`. */
  main: Cell[][];
  /** The `_meta` tab, or null when it does not exist. */
  meta: Cell[][] | null;
  sheetTitle: string;
  /** How many times `withLock` ran. */
  lockCount: number;
  /** How many `writeMain` calls wrote at least one run. */
  writes: number;
}

export function createMemoryStore(init: { main?: Cell[][]; meta?: Cell[][] | null; title?: string } = {}): MemoryStore {
  const store: MemoryStore = {
    main: init.main ?? [['']],
    meta: init.meta ?? null,
    sheetTitle: init.title ?? 'Tracking sheet',
    lockCount: 0,
    writes: 0,
    title: () => store.sheetTitle,
    readMain: () => store.main.map((r) => [...r]),
    writeMain(runs: CellRun[]) {
      if (runs.length > 0) store.writes++;
      for (const { row, col, values } of runs) {
        while (store.main.length <= row) store.main.push([]);
        const r = store.main[row]!;
        while (r.length < col) r.push('');
        values.forEach((v, i) => (r[col + i] = v));
      }
      // Keep the array rectangular, as getValues() would.
      const width = Math.max(...store.main.map((r) => r.length));
      for (const r of store.main) while (r.length < width) r.push('');
    },
    readMeta: () => store.meta?.map((r) => [...r]) ?? null,
    writeMeta(values: Cell[][]) {
      store.meta = values.map((r) => [...r]);
    },
    withLock<T>(fn: () => T): T {
      store.lockCount++;
      return fn();
    },
  };
  return store;
}

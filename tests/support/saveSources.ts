/**
 * Fake `SaveSources` for card tests: in-memory saved state and outbox you can set,
 * and a `write` you resolve by hand (`next`) or let answer `synced` by default,
 * applying the write to the saved state the way the service worker does.
 */
import { vi } from 'vitest';
import type { Outbox, WriteRequest } from '@/src/sheet/outbox';
import { EMPTY_SAVED_STATE, type SavedState } from '@/src/sheet/savedState';
import type { WriteOutcome } from '@/src/sheet/writer';
import type { RowSummary } from '@/src/shared/sheetSchema';
import type { SaveSources } from '@/src/ui/saveControl.svelte';

export function watchable<T>(initial: T) {
  let value = initial;
  const cbs = new Set<(v: T) => void>();
  return {
    getValue: async () => value,
    watch: (cb: (v: T) => void) => (cbs.add(cb), () => void cbs.delete(cb)),
    get value() {
      return value;
    },
    set(v: T) {
      value = v;
      for (const cb of cbs) cb(v);
    },
  };
}

export const AT = '2026-12-20T10:00:00.000Z';

export function summary(token: string, over: Partial<RowSummary> = {}): RowSummary {
  return {
    token,
    note: '',
    updatedAt: AT,
    removedAt: null,
    price: { deposit: 1, rent: 2, sentinel: null, convertible: false, lowEnd: null, highEnd: null },
    ...over,
  };
}

export function fakeSaves(init: { rows?: RowSummary[]; outbox?: Outbox } = {}) {
  const savedState = watchable<SavedState>({
    ...EMPTY_SAVED_STATE,
    rows: Object.fromEntries((init.rows ?? []).map((r) => [r.token, r])),
  });
  const outbox = watchable<Outbox>(init.outbox ?? {});
  /** Answers for the next writes, in order; empty = `synced`. */
  const answers: (WriteOutcome | Promise<WriteOutcome>)[] = [];

  const apply = (req: WriteRequest) => {
    const rows = { ...savedState.value.rows };
    const prev = rows[req.token];
    if (req.kind === 'unsave') {
      if (prev) rows[req.token] = { ...prev, removedAt: AT };
    } else {
      rows[req.token] = summary(req.token, {
        note: req.kind === 'note' ? req.note : (prev?.note ?? ''),
        price: req.listing.price,
      });
    }
    savedState.set({ ...savedState.value, rows });
  };

  const write = vi.fn(async (req: WriteRequest): Promise<WriteOutcome> => {
    const out = await (answers.shift() ?? { status: 'synced' as const });
    if (out.status === 'synced') apply(req);
    if (out.status === 'queued') {
      outbox.set({
        ...outbox.value,
        [req.token]: {
          id: 'x',
          type: req.kind,
          token: req.token,
          inputs: req.kind === 'unsave' ? null : req.listing,
          ...(req.kind === 'note' ? { note: req.note } : {}),
          queuedAt: AT,
        },
      });
    }
    return out;
  });

  const sources: SaveSources = { savedState, outbox, write };
  return {
    sources,
    savedState,
    outbox,
    write,
    /** Queue the answer for the next write. */
    answer: (out: WriteOutcome | Promise<WriteOutcome>) => void answers.push(out),
  };
}

/**
 * The Save and Note state shared by the List band and the Detail panel (spec §5.2
 * item 3, §5.3 item 7, §5.4, §8.5). It reads the saved-state cache and the outbox,
 * shows writes optimistically with a syncing dot, and reverts on a non-retryable
 * error or with no sheet connected.
 */
import type { ParsedListing, PriceInputs } from '@/src/divar/types';
import type { SheetConnection, SheetError } from '@/src/sheet/client';
import { savedView, type Outbox, type WriteRequest } from '@/src/sheet/outbox';
import { priceChangeFor, type PriceChange } from '@/src/sheet/priceChange';
import { EMPTY_SAVED_STATE, type SavedState } from '@/src/sheet/savedState';
import type { WriteOutcome } from '@/src/sheet/writer';

export interface Watchable<T> {
  getValue(): Promise<T>;
  watch(cb: (value: T) => void): () => void;
}

/** Where a card's Save and Note come from: the two storage items and the write message. */
export interface SaveSources {
  savedState: Watchable<SavedState>;
  outbox: Watchable<Outbox>;
  write(req: WriteRequest): Promise<WriteOutcome>;
  /**
   * The `sheetConnection` item: the comparison line (spec §8.7) is hidden while it
   * is null. Absent = treated as not connected.
   */
  connection?: Watchable<SheetConnection | null>;
}

/**
 * What the card's data allows (spec §5.4): `off` while loading or after a failed
 * fetch; `unsave-only` for Gone and Broken; `full` for a parsed Listing (a price
 * sentinel included).
 */
export type SaveMode = 'off' | 'unsave-only' | 'full';

export type SaveMessage = { kind: 'no-sheet' } | { kind: 'error'; text: string };

/** The inline error for a write the sheet refused (spec §8.5 "Non-retryable"). */
export function writeErrorText(error: SheetError): string {
  switch (error.kind) {
    case 'bad_secret':
      return 'ذخیره نشد: رمز شیت اشتباه است.';
    case 'schema_mismatch':
      return 'ذخیره نشد: نسخهٔ اسکریپت شیت با افزونه نمی‌خواند.';
    case 'misconfigured':
      return 'ذخیره نشد: استقرار اسکریپت شیت درست تنظیم نشده.';
    case 'bad_request':
      return 'ذخیره نشد: شیت درخواست را نپذیرفت.';
    case 'retryable':
      return 'ذخیره نشد. دوباره تلاش کنید.';
  }
}

export class SaveControl {
  readonly token: string;
  private readonly sources: SaveSources;
  #state = $state<SavedState>(EMPTY_SAVED_STATE);
  #outbox = $state<Outbox>({});
  /** A write in flight: what the card shows until the worker answers. */
  #optimistic = $state<{ saved: boolean; note: string } | null>(null);
  message = $state<SaveMessage | null>(null);
  editing = $state(false);
  draft = $state('');

  readonly view = $derived.by(() => {
    const base = savedView(this.token, this.#state, this.#outbox);
    const o = this.#optimistic;
    return o ? { saved: o.saved, note: o.note, pending: base.pending, syncing: true } : { ...base, syncing: false };
  });

  constructor(token: string, sources: SaveSources) {
    this.token = token;
    this.sources = sources;
  }

  /** Load and watch both storage items (spec §5.5); returns the stop function. */
  start(): () => void {
    void this.reload();
    const a = this.sources.savedState.watch((v) => (this.#state = v ?? EMPTY_SAVED_STATE));
    const b = this.sources.outbox.watch((v) => (this.#outbox = v ?? {}));
    return () => {
      a();
      b();
    };
  }

  private async reload() {
    const [state, outbox] = await Promise.all([this.sources.savedState.getValue(), this.sources.outbox.getValue()]);
    this.#state = state ?? EMPTY_SAVED_STATE;
    this.#outbox = outbox ?? {};
  }

  /** The bookmark is clickable: unsave is allowed in `unsave-only`; save needs `full`. */
  canToggle(mode: SaveMode): boolean {
    if (this.#optimistic) return false;
    return mode === 'full' || (mode === 'unsave-only' && this.view.saved);
  }

  canNote(mode: SaveMode): boolean {
    return mode === 'full' && !this.#optimistic;
  }

  /** The bookmark: save, or unsave a saved Listing. */
  toggle(listing: ParsedListing | null) {
    if (this.view.saved) {
      void this.run({ kind: 'unsave', token: this.token }, { saved: false, note: '' });
    } else if (listing) {
      // Re-saving a Removed listing restores its Note (spec §8.5).
      const note = this.#state.rows[this.token]?.note ?? '';
      void this.run({ kind: 'save', token: this.token, listing }, { saved: true, note });
    }
  }

  /**
   * The Price change for the card's current price inputs (spec §8.6); null while a
   * write is in flight, and for a card without current data (pass null for Gone,
   * Broken, loading and failed cards).
   */
  priceChange(current: PriceInputs | null): PriceChange | null {
    if (this.#optimistic) return null;
    return priceChangeFor(this.token, current, this.#state, this.#outbox);
  }

  /** `به‌روزرسانی در شیت` / the List chip: an ordinary save at the current data (spec §8.6). */
  refresh(listing: ParsedListing | null) {
    if (!listing || this.#optimistic) return;
    void this.run({ kind: 'save', token: this.token, listing }, { saved: true, note: this.view.note });
  }

  openEditor() {
    this.message = null;
    this.draft = this.view.note;
    this.editing = true;
  }

  closeEditor() {
    this.editing = false;
  }

  /** The editor's Save: writes the Note and saves the Listing (spec §8.5). */
  saveNote(listing: ParsedListing | null) {
    if (!listing) return;
    const note = this.draft.trim();
    this.editing = false;
    void this.run({ kind: 'note', token: this.token, listing, note }, { saved: true, note });
  }

  private async run(req: WriteRequest, optimistic: { saved: boolean; note: string }) {
    this.message = null;
    this.#optimistic = optimistic;
    const out = await this.sources.write(req);
    // The worker updated savedState / outbox before answering; read them so the
    // card never flickers back while the storage events are still on their way.
    await this.reload();
    this.#optimistic = null;
    if (out.status === 'no-sheet') this.message = { kind: 'no-sheet' };
    else if (out.status === 'error') this.message = { kind: 'error', text: writeErrorText(out.error) };
  }
}

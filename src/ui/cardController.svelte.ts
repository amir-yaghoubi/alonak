/**
 * The state both Info cards share (spec §5.4, §5.5): the Listing fetch and its
 * retry, live Cost settings, the fetch queue's 429 pause, the Save and Note
 * control, the Save mode and the Price change. The List band and the Detail panel
 * differ only in layout and in when they fetch.
 */
import type { DetailFetchResult } from '@/src/divar/fetchQueue';
import type { ParsedListing } from '@/src/divar/types';
import type { PriceChange } from '@/src/sheet/priceChange';
import type { StoredCostSettings } from '@/src/settings/storage';
import type { Watchable } from '@/src/shared/storageItem';
import { SaveControl, type SaveMode, type SaveSources } from './saveControl.svelte';

export interface CardSources {
  token: string;
  /** Fetch the Listing through the service worker. */
  load: (token: string) => Promise<DetailFetchResult>;
  /** The `costSettings` storage item (or a fake). */
  settings: Watchable<StoredCostSettings>;
  /** The queue's 429 pause (`fetchPauseItem`): epoch ms it resumes at, or null. */
  pause: Watchable<number | null>;
  /** Saved state, outbox and the write message (spec §8.5). */
  saves: SaveSources;
  /** Opens the settings page (the `اول شیت را وصل کنید`, error and footer links). */
  onOpenSettings: () => void;
  now?: () => number;
}

export class CardController {
  readonly token: string;
  readonly save: SaveControl;

  result = $state<DetailFetchResult | 'loading'>('loading');
  cost = $state<StoredCostSettings | null>(null);
  pausedUntil = $state<number | null>(null);

  /** Loading: no answer yet, or a Listing waiting for the Cost settings. */
  readonly loading = $derived(this.result === 'loading' || (this.result.status === 'ok' && !this.cost));
  /** Rate-limited (spec §5.4): still loading while the fetch queue is paused by a 429. */
  readonly rateLimited: boolean;
  readonly listing = $derived<ParsedListing | null>(
    this.result !== 'loading' && this.result.status === 'ok' ? this.result.listing : null,
  );
  /** Spec §5.4: disabled while loading or failed; Gone and Broken allow only unsave. */
  readonly mode = $derived<SaveMode>(
    this.listing && this.cost
      ? 'full'
      : this.result !== 'loading' && (this.result.status === 'gone' || this.result.status === 'broken')
        ? 'unsave-only'
        : 'off',
  );
  /** Spec §8.6: only for a parsed Listing; never for Gone, Broken or a card without data. */
  readonly changed: PriceChange | null;

  constructor(private readonly sources: CardSources) {
    this.token = sources.token;
    this.save = new SaveControl(sources.token, sources.saves);
    const now = sources.now ?? Date.now;
    this.rateLimited = $derived(this.loading && this.pausedUntil !== null && this.pausedUntil > now());
    this.changed = $derived(this.listing && this.cost ? this.save.priceChange(this.listing.price) : null);
  }

  /** Fetch (or refetch, for `تلاش دوباره`) the Listing. */
  fetchNow = async () => {
    this.result = 'loading';
    this.result = await this.sources.load(this.token);
  };

  /**
   * Load and watch the Cost settings, the pause and the saves (spec §5.5), and
   * fetch once `whenReady` calls back (at once by default). Returns the stop function.
   */
  start(whenReady: (fetch: () => void) => void = (fetch) => fetch()): () => void {
    const { settings, pause } = this.sources;
    whenReady(() => void this.fetchNow());
    void settings.getValue().then((v) => (this.cost ??= v));
    void pause.getValue().then((v) => (this.pausedUntil = v));
    const stops = [
      // Live refresh: recompute in place when Cost settings change.
      settings.watch((v) => (this.cost = v)),
      pause.watch((v) => (this.pausedUntil = v)),
      this.save.start(),
    ];
    return () => stops.forEach((stop) => stop());
  }

  /** A link's click handler that opens the settings page instead of navigating. */
  openSettings = (e: MouseEvent) => {
    e.preventDefault();
    this.sources.onOpenSettings();
  };
}

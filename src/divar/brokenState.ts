import { storage } from 'wxt/utils/storage';
import type { DetailFetchResult } from './fetchQueue';

/** Which Divar dependency looks changed (spec §4.5). */
export type DivarDependency = 'detail API' | 'List page' | 'Detail page';

/** `divarBroken` in storage.local (spec §4.5, §6); null while Divar looks fine. */
export interface DivarBroken {
  dependency: DivarDependency;
  /** ISO time the state was raised. */
  firstSeenAt: string;
  sampleToken: string | null;
  /** A trimmed response body (detail API) for the diagnostic report. */
  sample: string | null;
}

export const divarBrokenItem = storage.defineItem<DivarBroken | null>('local:divarBroken', { fallback: null });

/** Divar's `RELEASE_VERSION` from the last page the content script saw (§7.4 diagnostic report). */
export const divarReleaseItem = storage.defineItem<string | null>('local:divarRelease', { fallback: null });

export const BROKEN_TOKENS_TO_RAISE = 3;
export const BROKEN_WINDOW_MS = 10 * 60_000;
export const OTHER_4XX_TO_RAISE = 3;
export const CLEAN_PARSES_TO_CLEAR = 5;
export const SAMPLE_MAX_CHARS = 4_000;

export interface BrokenStore {
  getValue(): Promise<DivarBroken | null>;
  setValue(value: DivarBroken | null): Promise<void>;
}

export interface BrokenState {
  /** Feed one detail result fetched from Divar (not a cache hit), with its raw body when there is one. */
  recordDetail(token: string, result: DetailFetchResult, sample?: string): Promise<void>;
  /** Raise directly, e.g. from a DOM anchor trigger in a content script. */
  raise(dependency: DivarDependency, evidence?: { sampleToken?: string | null; sample?: string | null }): Promise<void>;
}

/**
 * The broken-state counters (spec §4.5), kept in the service worker's memory:
 * - 3 distinct Broken tokens within a sliding 10 minutes raise "detail API";
 * - 3 other-4xx responses (counted since the last clean parse) raise "detail API";
 * - once raised, the next 5 clean parses clear it. New Broken evidence restarts that count.
 * Writes are serialised so concurrent results cannot interleave.
 */
export function createBrokenState(o: { store: BrokenStore; now?: () => number }): BrokenState {
  const now = o.now ?? Date.now;
  /** token → when it last parsed Broken. */
  const brokenTokens = new Map<string, number>();
  let other4xx = 0;
  let clean = 0;
  let chain: Promise<void> = Promise.resolve();
  const serial = (fn: () => Promise<void>) => (chain = chain.then(fn, fn));

  async function raiseNow(dependency: DivarDependency, sampleToken: string | null, sample: string | null) {
    clean = 0;
    if (await o.store.getValue()) return; // keep the first dependency and time
    await o.store.setValue({
      dependency,
      firstSeenAt: new Date(now()).toISOString(),
      sampleToken,
      sample: sample === null ? null : trimSample(sample),
    });
  }

  return {
    recordDetail(token, result, sample) {
      return serial(async () => {
        if (result.status === 'ok') {
          other4xx = 0;
          if (!(await o.store.getValue())) return;
          if (++clean >= CLEAN_PARSES_TO_CLEAR) {
            clean = 0;
            await o.store.setValue(null);
          }
          return;
        }
        if (result.status !== 'broken') return; // gone, failed, not-rental: no signal either way
        clean = 0;
        if (result.httpStatus !== undefined) {
          if (++other4xx >= OTHER_4XX_TO_RAISE) await raiseNow('detail API', token, sample ?? null);
          return;
        }
        const t = now();
        for (const [k, at] of brokenTokens) if (t - at > BROKEN_WINDOW_MS) brokenTokens.delete(k);
        brokenTokens.set(token, t);
        if (brokenTokens.size >= BROKEN_TOKENS_TO_RAISE) await raiseNow('detail API', token, sample ?? null);
      });
    },
    raise(dependency, evidence = {}) {
      return serial(() => raiseNow(dependency, evidence.sampleToken ?? null, evidence.sample ?? null));
    },
  };
}

/** Iranian mobile / landline numbers in Latin or Persian digits (as in fixtures-capture). */
const PHONE = /(?:\+98|۰|0)[\s-]?[9۹][0-9۰-۹\s-]{8,12}[0-9۰-۹]|(?:0|۰)[1-8۱-۸][0-9۰-۹]{1,2}[\s-]?[0-9۰-۹]{7,8}/g;

/** A response body cut down for storage and the diagnostic report: phone numbers redacted, length capped. */
export function trimSample(body: string): string {
  const redacted = body.replace(PHONE, '[redacted]');
  return redacted.length > SAMPLE_MAX_CHARS ? `${redacted.slice(0, SAMPLE_MAX_CHARS)}…` : redacted;
}

/**
 * Divar's `RELEASE_VERSION`, read from the inline `window.env = {…}` script. A
 * content script cannot see the page's `window`, but it can read script text.
 */
export function readReleaseVersion(scriptTexts: Iterable<string>): string | null {
  for (const text of scriptTexts) {
    if (!text.includes('RELEASE_VERSION')) continue;
    const m = /"RELEASE_VERSION"\s*:\s*"([^"]+)"/.exec(text);
    if (m) return m[1]!;
  }
  return null;
}

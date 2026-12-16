/**
 * The outbox's timer and badge signal (spec §8.5, §9): while the outbox is not
 * empty a `chrome.alarms` alarm fires every 5 minutes and drains it, and the
 * "outbox non-empty" input of the orange badge is on.
 */
import type { Outbox } from './outbox';

export const OUTBOX_ALARM = 'alonak-outbox-retry';
export const OUTBOX_RETRY_MINUTES = 5;

/** The subset of `browser.alarms` this needs (a fake in tests). */
export interface AlarmsApi {
  get(name: string): Promise<{ name: string } | undefined | null>;
  create(name: string, info: { periodInMinutes: number; delayInMinutes?: number }): unknown;
  clear(name: string): Promise<boolean>;
  onAlarm: { addListener(cb: (alarm: { name: string }) => void): void };
}

export interface OutboxRetryDeps {
  outboxItem: { getValue(): Promise<Outbox>; watch(cb: (value: Outbox) => void): () => void };
  alarms: AlarmsApi;
  drain(): Promise<void>;
  /** The badge's "outbox non-empty" input (spec §9 orange). */
  setOutboxPending(pending: boolean): void;
}

export function outboxPending(outbox: Outbox | null | undefined): boolean {
  return !!outbox && Object.keys(outbox).length > 0;
}

/**
 * Keep the alarm and the badge input in step with the outbox. Call once, at the
 * top level of the service worker (the `onAlarm` listener must be registered on
 * every start). Returns a stop function.
 */
export function watchOutboxRetry(deps: OutboxRetryDeps): () => void {
  deps.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === OUTBOX_ALARM) void deps.drain();
  });

  let last: boolean | null = null;
  const sync = async (outbox: Outbox) => {
    const pending = outboxPending(outbox);
    if (pending === last) return;
    last = pending;
    deps.setOutboxPending(pending);
    if (!pending) {
      await deps.alarms.clear(OUTBOX_ALARM);
      return;
    }
    // Re-creating an alarm restarts its period, so leave a running one alone.
    if (!(await deps.alarms.get(OUTBOX_ALARM))) {
      deps.alarms.create(OUTBOX_ALARM, { periodInMinutes: OUTBOX_RETRY_MINUTES, delayInMinutes: OUTBOX_RETRY_MINUTES });
    }
  };

  void deps.outboxItem.getValue().then(sync);
  return deps.outboxItem.watch((v) => void sync(v));
}

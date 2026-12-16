/**
 * The toolbar badge's orange state (spec §9): lit while the outbox is non-empty
 * (slice 07) or `recomputeFailure` is set (slice 08). Red `!` (Divar broken state,
 * slice 05) wins over orange.
 *
 * MERGE NOTE: slice 05 adds the badge module that computes red > orange > none.
 * This file only feeds its orange inputs; when 05 lands, route `setOrangeInput`
 * into that module and drop `paint` below.
 */

export type OrangeInput = 'outbox' | 'recomputeFailure';

export const ORANGE = '#f59e0b';

/** The subset of `browser.action` the badge uses (a fake in tests). */
export interface BadgeApi {
  setBadgeText(details: { text: string }): Promise<void> | void;
  setBadgeBackgroundColor(details: { color: string }): Promise<void> | void;
}

export function createOrangeBadge(action: BadgeApi) {
  const inputs = new Set<OrangeInput>();
  const paint = () => {
    const lit = inputs.size > 0;
    void action.setBadgeBackgroundColor({ color: ORANGE });
    void action.setBadgeText({ text: lit ? '•' : '' });
  };
  return {
    /** Turn one orange input on or off. */
    setOrangeInput(input: OrangeInput, on: boolean) {
      const had = inputs.has(input);
      if (on === had) return;
      if (on) inputs.add(input);
      else inputs.delete(input);
      paint();
    },
    get lit() {
      return inputs.size > 0;
    },
  };
}

/**
 * The toolbar badge (spec §9): red `!` while the Divar broken state is raised,
 * else orange while any orange input is on, else none.
 * Orange inputs: `outbox` (a sheet write is pending, spec §8.5) and
 * `recomputeFailure` (`recomputeAll` failed, spec §7.5). Each feature feeds its
 * own input; the badge ORs the orange inputs and red always wins.
 */
export interface BadgeInputs {
  /** `divarBroken` is set (spec §4.5). */
  divarBroken: boolean;
  /** Any orange input is on. */
  orange: boolean;
}

export type OrangeInput = 'outbox' | 'recomputeFailure';

export interface Badge {
  text: string;
  color: string;
}

export const BADGE_RED: Badge = { text: '!', color: '#d93025' };
export const BADGE_ORANGE: Badge = { text: '•', color: '#f29900' };

export function badgeFor(i: BadgeInputs): Badge | null {
  if (i.divarBroken) return BADGE_RED;
  if (i.orange) return BADGE_ORANGE;
  return null;
}

/** The part of `browser.action` the badge uses (a fake in tests). */
export interface BadgeAction {
  setBadgeText(details: { text: string }): Promise<void> | void;
  setBadgeBackgroundColor(details: { color: string }): Promise<void> | void;
}

export interface ToolbarBadge {
  /** Raise or clear the red input. */
  setDivarBroken(on: boolean): Promise<void>;
  /** Turn one orange input on or off. */
  setOrangeInput(input: OrangeInput, on: boolean): Promise<void>;
  /** True while any orange input is on (whether or not red hides it). */
  readonly orange: boolean;
}

export function createBadge(action: BadgeAction): ToolbarBadge {
  let divarBroken = false;
  const orange = new Set<OrangeInput>();
  const paint = async () => {
    const badge = badgeFor({ divarBroken, orange: orange.size > 0 });
    if (badge) await action.setBadgeBackgroundColor({ color: badge.color });
    await action.setBadgeText({ text: badge?.text ?? '' });
  };
  return {
    async setDivarBroken(on) {
      divarBroken = on;
      await paint();
    },
    async setOrangeInput(input, on) {
      if (on === orange.has(input)) return;
      if (on) orange.add(input);
      else orange.delete(input);
      await paint();
    },
    get orange() {
      return orange.size > 0;
    },
  };
}

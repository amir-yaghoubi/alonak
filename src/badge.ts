/**
 * The toolbar badge (spec §9): red `!` while the Divar broken state is raised,
 * else orange while a sheet write is pending or `recomputeAll` failed, else none.
 * Each feature feeds its own input through `createBadge().set`.
 */
export interface BadgeInputs {
  /** `divarBroken` is set (spec §4.5). */
  divarBroken: boolean;
  /** Outbox non-empty or `recomputeFailure` set (spec §7.5, §8.3). */
  orange: boolean;
}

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

/** The part of `browser.action` the badge uses. */
export interface BadgeAction {
  setBadgeText(details: { text: string }): Promise<void>;
  setBadgeBackgroundColor(details: { color: string }): Promise<void>;
}

export function createBadge(action: BadgeAction): { set(inputs: Partial<BadgeInputs>): Promise<void> } {
  const inputs: BadgeInputs = { divarBroken: false, orange: false };
  return {
    async set(changes) {
      Object.assign(inputs, changes);
      const badge = badgeFor(inputs);
      if (badge) await action.setBadgeBackgroundColor({ color: badge.color });
      await action.setBadgeText({ text: badge?.text ?? '' });
    },
  };
}

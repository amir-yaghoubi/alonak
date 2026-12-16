import { describe, expect, it, vi } from 'vitest';
import { badgeFor, BADGE_ORANGE, BADGE_RED, createBadge } from '@/src/badge';

describe('toolbar badge (spec §9)', () => {
  it.each([
    [{ divarBroken: true, orange: true }, BADGE_RED],
    [{ divarBroken: true, orange: false }, BADGE_RED],
    [{ divarBroken: false, orange: true }, BADGE_ORANGE],
    [{ divarBroken: false, orange: false }, null],
  ])('%o → %o', (inputs, badge) => expect(badgeFor(inputs)).toEqual(badge));

  it('red is "!"', () => expect(BADGE_RED.text).toBe('!'));

  it('merges partial inputs and applies text and colour', async () => {
    const action = { setBadgeText: vi.fn(async () => {}), setBadgeBackgroundColor: vi.fn(async () => {}) };
    const badge = createBadge(action);
    await badge.set({ orange: true });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });
    expect(action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: BADGE_ORANGE.color });
    await badge.set({ divarBroken: true });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '!' });
    await badge.set({ divarBroken: false, orange: false });
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });
});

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

  const fakeAction = () => ({ setBadgeText: vi.fn(async () => {}), setBadgeBackgroundColor: vi.fn(async () => {}) });

  it('applies text and colour as inputs change', async () => {
    const action = fakeAction();
    const badge = createBadge(action);
    await badge.setOrangeInput('outbox', true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });
    expect(action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: BADGE_ORANGE.color });
    await badge.setDivarBroken(true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '!' });
    await badge.setDivarBroken(false);
    await badge.setOrangeInput('outbox', false);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });

  it('red wins over orange inputs, and orange returns when red clears', async () => {
    const action = fakeAction();
    const badge = createBadge(action);
    await badge.setDivarBroken(true);
    await badge.setOrangeInput('outbox', true);
    await badge.setOrangeInput('recomputeFailure', true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_RED.text });
    expect(action.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: BADGE_RED.color });
    expect(badge.orange).toBe(true);
    await badge.setDivarBroken(false);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });
  });

  it('orange is the OR of its inputs', async () => {
    const action = fakeAction();
    const badge = createBadge(action);
    await badge.setOrangeInput('outbox', true);
    await badge.setOrangeInput('recomputeFailure', true);
    await badge.setOrangeInput('outbox', false);
    expect(badge.orange).toBe(true);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: BADGE_ORANGE.text });
    await badge.setOrangeInput('recomputeFailure', false);
    expect(badge.orange).toBe(false);
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ text: '' });
  });
});

import { storage } from 'wxt/utils/storage';

/**
 * When the detail queue resumes after a 429, as epoch ms; null while it runs.
 * Written by the service worker, watched by every card in every tab so loading
 * cards can say `دیوار محدود کرده، کمی صبر` (spec §4.4, §5.4 Rate-limited).
 */
export const fetchPauseItem = storage.defineItem<number | null>('local:fetchPausedUntil', { fallback: null });

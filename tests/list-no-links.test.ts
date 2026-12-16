// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIST_SETTLE_MS, watchForNoListings } from '@/src/divar/listCards';
import { loadHtml } from './fixtures';

function loadListPage() {
  document.documentElement.innerHTML = new DOMParser()
    .parseFromString(loadHtml('list-page'), 'text/html')
    .documentElement.innerHTML;
}
const dropLinks = () => document.querySelectorAll('a[href^="/v/"]').forEach((a) => a.removeAttribute('href'));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('List page "no Listing links" trigger (spec §4.5)', () => {
  it('raises when no /v/ links show 10 s after the page settles', () => {
    loadListPage();
    dropLinks();
    const onBroken = vi.fn();
    watchForNoListings(document, onBroken);
    vi.advanceTimersByTime(LIST_SETTLE_MS - 1);
    expect(onBroken).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onBroken).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LIST_SETTLE_MS * 3);
    expect(onBroken).toHaveBeenCalledTimes(1);
  });

  it('stays quiet on the saved List page', () => {
    loadListPage();
    const onBroken = vi.fn();
    watchForNoListings(document, onBroken);
    vi.advanceTimersByTime(LIST_SETTLE_MS * 2);
    expect(onBroken).not.toHaveBeenCalled();
  });

  it('stays quiet when the links render late', () => {
    loadListPage();
    const html = document.body.innerHTML;
    dropLinks();
    const onBroken = vi.fn();
    watchForNoListings(document, onBroken);
    vi.advanceTimersByTime(LIST_SETTLE_MS / 2);
    document.body.innerHTML = html;
    vi.advanceTimersByTime(LIST_SETTLE_MS);
    expect(onBroken).not.toHaveBeenCalled();
  });

  it('can be stopped (navigated away)', () => {
    document.body.innerHTML = '<main></main>';
    const onBroken = vi.fn();
    const stop = watchForNoListings(document, onBroken);
    stop();
    vi.advanceTimersByTime(LIST_SETTLE_MS * 2);
    expect(onBroken).not.toHaveBeenCalled();
  });

  it('waits for the document to finish loading before counting', () => {
    document.body.innerHTML = '<main></main>';
    const state = vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
    const onBroken = vi.fn();
    watchForNoListings(document, onBroken);
    vi.advanceTimersByTime(LIST_SETTLE_MS * 2);
    expect(onBroken).not.toHaveBeenCalled();
    state.mockReturnValue('complete');
    window.dispatchEvent(new Event('load'));
    vi.advanceTimersByTime(LIST_SETTLE_MS);
    expect(onBroken).toHaveBeenCalledTimes(1);
  });
});

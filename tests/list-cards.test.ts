// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createBandTracker,
  discoverListings,
  findCard,
  matchCardSurface,
  scrollParent,
  tokenFromHref,
  type BandHandle,
} from '@/src/divar/listCards';
import { loadHtml } from './fixtures';

const FIXTURE_TOKENS = ['waLIOWhb', 'waZsBXTB', 'waiwLzxK', 'waTY9wir', 'wai0bY_B', 'wadcVgmz', 'waVMDUrx'];

function loadListPage() {
  document.documentElement.innerHTML = new DOMParser()
    .parseFromString(loadHtml('list-page'), 'text/html')
    .documentElement.innerHTML;
}

describe('tokenFromHref', () => {
  it.each([
    ['/v/%D9%88%D8%A7%D8%AD%D8%AF/waLIOWhb', 'waLIOWhb'],
    ['/v/slug/wai0bY_B/', 'wai0bY_B'],
    ['/v/slug/waZsBXTB?tracker_session_id=x', 'waZsBXTB'],
    ['https://divar.ir/v/slug/waZsBXTB#top', 'waZsBXTB'],
  ])('%s → %s', (href, token) => expect(tokenFromHref(href)).toBe(token));

  it('rejects non-listing links', () => {
    expect(tokenFromHref('/s/tehran/rent-apartment')).toBeNull();
    expect(tokenFromHref('/v/')).toBeNull();
  });
});

describe('discovery on the saved List page (spec §4.6)', () => {
  beforeEach(loadListPage);

  it('finds every Listing with its card article', () => {
    const found = discoverListings(document);
    expect([...found.keys()]).toEqual(FIXTURE_TOKENS);
    for (const card of found.values()) {
      expect(card.tagName).toBe('ARTICLE');
      expect(card.classList.contains('kt-post-card')).toBe(true);
    }
  });

  it('walks up to the card from the link', () => {
    const link = document.querySelector('a[href^="/v/"]')!;
    expect(findCard(link)).toBe(link.closest('article'));
  });
});

describe('walk-up without Divar class hints', () => {
  it('stops below the first ancestor holding another Listing', () => {
    document.body.innerHTML = `
      <section id="list">
        <div class="row-x1"><div class="c-y2" id="one"><div><a href="/v/s/aaa">A</a></div><p>text</p></div></div>
        <div class="row-x1"><div class="c-y2" id="two"><a href="/v/s/bbb">B</a></div></div>
      </section>`;
    expect(findCard(document.querySelector('a[href$="aaa"]')!)?.parentElement?.id).toBe('list');
    expect(findCard(document.querySelector('a[href$="bbb"]')!)?.className).toBe('row-x1');
  });

  it('keeps one card per Listing when it has two links', () => {
    document.body.innerHTML = `
      <ul><li id="c"><a href="/v/s/aaa">img</a><a href="/v/s/aaa">title</a></li><li><a href="/v/s/bbb">B</a></li></ul>`;
    const found = discoverListings(document);
    expect([...found.keys()]).toEqual(['aaa', 'bbb']);
    expect(found.get('aaa')!.id).toBe('c');
  });

  it('skips a link whose parent already holds another Listing', () => {
    document.body.innerHTML = `<p><a href="/v/s/aaa">A</a><a href="/v/s/bbb">B</a></p>`;
    expect(discoverListings(document).size).toBe(0);
  });

  it('never treats the link itself as the card', () => {
    document.body.innerHTML = `<div><a href="/v/s/aaa"><span>A</span></a></div><div><a href="/v/s/bbb">B</a></div>`;
    expect(findCard(document.querySelector('a')!)?.tagName).toBe('DIV');
  });
});

describe('band tracker: one band per token', () => {
  function setup() {
    const mounted: string[] = [];
    const destroyed: string[] = [];
    const mount = vi.fn((token: string): BandHandle => {
      mounted.push(token);
      const host = document.createElement('div');
      host.dataset.band = token;
      return { host, destroy: () => (destroyed.push(token), host.remove()) };
    });
    return { tracker: createBandTracker({ mount }), mounted, destroyed, mount };
  }
  const bandsIn = (card: Element) => [...card.querySelectorAll('[data-band]')].map((b) => (b as HTMLElement).dataset.band);

  beforeEach(loadListPage);

  it('puts a band at the end of every card and is idempotent', () => {
    const { tracker, mounted } = setup();
    tracker.sync(document);
    tracker.sync(document);
    expect(mounted).toEqual(FIXTURE_TOKENS);
    for (const [token, card] of discoverListings(document)) {
      expect(bandsIn(card)).toEqual([token]);
      expect(card.lastElementChild).toBe(card.querySelector('[data-band]'));
    }
  });

  it('a recycled card (new href) drops the old band and gets a new one', () => {
    const { tracker, mounted, destroyed } = setup();
    tracker.sync(document);
    const card = document.querySelector('article')!;
    card.querySelector('a')!.setAttribute('href', '/v/slug/NEWTOKEN');
    tracker.sync(document);
    expect(destroyed).toEqual(['waLIOWhb']);
    expect(mounted.at(-1)).toBe('NEWTOKEN');
    expect(bandsIn(card)).toEqual(['NEWTOKEN']);
  });

  it('moves the band (no remount) when the token moves to a fresh card', () => {
    const { tracker, mount } = setup();
    tracker.sync(document);
    const old = document.querySelector('article')!;
    const band = old.querySelector('[data-band]')!;
    const fresh = old.cloneNode(true) as Element;
    fresh.querySelector('[data-band]')!.remove();
    old.replaceWith(fresh);
    tracker.sync(document);
    expect(mount).toHaveBeenCalledTimes(FIXTURE_TOKENS.length);
    expect(fresh.lastElementChild).toBe(band);
  });

  it('re-attaches a band Divar removed from its card', () => {
    const { tracker, mount } = setup();
    tracker.sync(document);
    const card = document.querySelector('article')!;
    const band = card.querySelector('[data-band]')!;
    band.remove();
    tracker.sync(document);
    expect(mount).toHaveBeenCalledTimes(FIXTURE_TOKENS.length);
    expect(card.lastElementChild).toBe(band);
  });

  it('never shows two bands for one token, even in two cards', () => {
    const { tracker } = setup();
    const card = document.querySelector('article')!;
    card.parentElement!.append(card.cloneNode(true));
    tracker.sync(document);
    expect(document.querySelectorAll('[data-band="waLIOWhb"]')).toHaveLength(1);
  });

  it('destroys bands whose card left the DOM (virtualized scroll)', () => {
    const { tracker, destroyed } = setup();
    tracker.sync(document);
    document.querySelector('article')!.closest('[data-index]')!.remove();
    tracker.sync(document);
    expect(destroyed).toEqual(['waLIOWhb']);
  });

  it('destroyAll removes every band', () => {
    const { tracker, destroyed } = setup();
    tracker.sync(document);
    tracker.destroyAll();
    expect(destroyed).toHaveLength(FIXTURE_TOKENS.length);
    expect(document.querySelectorAll('[data-band]')).toHaveLength(0);
  });
});

describe('scrollParent', () => {
  it('finds the scrolling column, or null for the viewport', () => {
    document.body.innerHTML = `<div id="col" style="overflow-y:auto"><div><article id="c"></article></div></div><p id="p"></p>`;
    expect(scrollParent(document.getElementById('c')!)?.id).toBe('col');
    expect(scrollParent(document.getElementById('p')!)).toBeNull();
  });
});

describe('matchCardSurface: the band joins a see-through card (Divar map slider)', () => {
  function slide(linkStyle: string, slideStyle = '') {
    document.body.innerHTML = `
      <div class="keen-slider__slide" style="${slideStyle}">
        <a href="/v/slug/wah03wp8" style="${linkStyle}">card</a>
      </div>`;
    const card = findCard(document.querySelector('a')!)!;
    const host = document.createElement('div');
    card.append(host);
    matchCardSurface(card, host);
    return host;
  }

  it('takes the link surface when the card element is transparent', () => {
    const host = slide('display:block;background-color:rgb(24, 24, 27);padding:16px;border-radius:8px');
    expect(host.style.getPropertyValue('--al-band-bg')).toBe('rgb(24, 24, 27)');
    expect(host.style.getPropertyValue('--al-band-radius')).toBe('8px');
    expect(host.style.getPropertyValue('--al-band-gap')).toBe('-8px');
    expect(host.style.getPropertyValue('--al-band-pad')).toBe('16px');
  });

  it('leaves the band transparent on a card that paints its own background', () => {
    const host = slide('background-color:rgb(24, 24, 27)', 'background-color:rgb(255, 255, 255)');
    expect(host.style.getPropertyValue('--al-band-bg')).toBe('');
  });

  it('leaves the band alone when nothing under the card paints', () => {
    const host = slide('padding:16px');
    expect(host.style.getPropertyValue('--al-band-bg')).toBe('');
  });
});

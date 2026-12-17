/**
 * List page discovery (spec §4.6): Listings are found by their `/v/` links, the
 * token is the link's last path segment, and the band goes inside the nearest
 * card-like ancestor. `article` / `kt-post-card` are only preferred hints.
 */
const LISTING_LINK = 'a[href^="/v/"], a[href^="https://divar.ir/v/"]';
const CARD_HINT = 'article, .kt-post-card';

/** The Listing token of a `/v/<slug>/<token>` link, or null. */
export function tokenFromHref(href: string | null): string | null {
  if (!href) return null;
  const path = href.replace(/^https:\/\/divar\.ir/, '').split(/[?#]/)[0]!;
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'v' || parts.length < 3) return null;
  try {
    return decodeURIComponent(parts.at(-1)!);
  } catch {
    return null;
  }
}

/** True when every Listing link inside `el` points at `token`. */
function holdsOnly(el: Element, token: string): boolean {
  for (const a of el.querySelectorAll(LISTING_LINK)) {
    if (tokenFromHref(a.getAttribute('href')) !== token) return false;
  }
  return true;
}

/**
 * The card-like ancestor of a Listing link: the hinted `article` / `.kt-post-card`
 * when it holds only this Listing, else the highest ancestor that holds no other
 * Listing. Never the link itself (a band inside it would navigate on click).
 */
export function findCard(link: Element): Element | null {
  const token = tokenFromHref(link.getAttribute('href'));
  if (!token) return null;
  const hinted = link.closest(CARD_HINT);
  if (hinted && holdsOnly(hinted, token)) return hinted;

  let card = link.parentElement;
  if (!card || !holdsOnly(card, token)) return null;
  const doc = link.ownerDocument;
  for (let up = card.parentElement; up && up !== doc.body && up !== doc.documentElement; up = up.parentElement) {
    if (!holdsOnly(up, token)) break;
    card = up;
  }
  return card;
}

/** Token → card for every Listing on the page, in document order; the first card wins per token. */
export function discoverListings(root: ParentNode): Map<string, Element> {
  const found = new Map<string, Element>();
  for (const link of root.querySelectorAll(LISTING_LINK)) {
    const token = tokenFromHref(link.getAttribute('href'));
    if (!token || found.has(token)) continue;
    const card = findCard(link);
    if (card) found.set(token, card);
  }
  return found;
}

/** True when a computed colour paints something (not `transparent`, alpha above 0). */
function paints(color: string): boolean {
  if (!color || color === 'transparent') return false;
  const m = /rgba?\(([^)]*)\)/.exec(color);
  if (!m) return true;
  const parts = m[1]!.split(/[\s,/]+/).filter(Boolean);
  return parts.length < 4 || parseFloat(parts[3]!) > 0;
}

/** The custom properties `matchCardSurface` sets on a band host; the band's CSS reads them. */
const SURFACE_PROPS = ['--al-band-bg', '--al-band-radius', '--al-band-gap', '--al-band-pad'] as const;

/**
 * Make the band look like part of its card when the card element itself is see-through.
 * On Divar's map the card we find is a transparent slider slide, and the visible card
 * surface is the Listing link inside it: the band then sits below that surface, on the
 * map. In that case the band takes the surface's background, bottom radius and side
 * padding, and tucks up into its bottom padding so the two read as one card. Divar's
 * own elements are never changed. Call again after the card or the theme changes.
 */
export function matchCardSurface(card: Element, host: HTMLElement): void {
  for (const prop of SURFACE_PROPS) host.style.removeProperty(prop);
  const view = card.ownerDocument.defaultView;
  if (!view || paints(view.getComputedStyle(card).backgroundColor)) return;
  const surface = [...card.children].find(
    (c) => c !== host && (c.matches(LISTING_LINK) || c.querySelector(LISTING_LINK)),
  );
  if (!surface) return;
  const style = view.getComputedStyle(surface);
  if (!paints(style.backgroundColor)) return;
  const radius = style.borderBottomLeftRadius || '0px';
  const overlap = Math.min(parseFloat(radius) || 0, parseFloat(style.paddingBottom) || 0);
  host.style.setProperty('--al-band-bg', style.backgroundColor);
  host.style.setProperty('--al-band-radius', radius);
  host.style.setProperty('--al-band-gap', `${-overlap}px`);
  host.style.setProperty('--al-band-pad', style.paddingLeft || '12px');
}

/** A mounted band: its host element (placed by the tracker) and how to tear it down. */
export interface BandHandle {
  host: Element;
  destroy(): void;
}

export interface BandTrackerOptions {
  /** Create the band for a token. The tracker inserts `host` into the card. */
  mount: (token: string, card: Element) => BandHandle;
  /**
   * Insert the host into its card; defaults to the card's end, below Divar's content,
   * matched to the card's surface (`matchCardSurface`).
   */
  place?: (card: Element, host: Element) => void;
}

export interface BandTracker {
  /** Bring bands in line with the cards now in `root`. Idempotent. */
  sync(root: ParentNode): void;
  destroyAll(): void;
}

/**
 * Keeps exactly one band per token, inside the card that currently shows it.
 * Divar's virtualized list recycles cards: a card whose link changed loses its
 * old band, a token that moved to a fresh card takes its band along (no remount),
 * and a band Divar removed is re-attached.
 */
export function createBandTracker(o: BandTrackerOptions): BandTracker {
  const place =
    o.place ??
    ((card: Element, host: Element) => {
      card.append(host);
      if (host instanceof HTMLElement) matchCardSurface(card, host);
    });
  const bands = new Map<string, BandHandle>();
  return {
    sync(root) {
      const cards = discoverListings(root);
      for (const [token, band] of bands) {
        const card = cards.get(token);
        if (!card) {
          band.destroy();
          bands.delete(token);
        } else if (band.host.parentElement !== card) {
          place(card, band.host);
        }
      }
      for (const [token, card] of cards) {
        if (bands.has(token)) continue;
        const band = o.mount(token, card);
        bands.set(token, band);
        place(card, band.host);
      }
    },
    destroyAll() {
      for (const band of bands.values()) band.destroy();
      bands.clear();
    },
  };
}

/** Run `tracker.sync` now and on every DOM change under `root`, batched per frame. */
export function trackBands(root: Element, tracker: BandTracker): () => void {
  let scheduled = false;
  const run = () => {
    scheduled = false;
    tracker.sync(root);
  };
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  run();
  return () => {
    observer.disconnect();
    tracker.destroyAll();
  };
}

/**
 * The nearest ancestor that scrolls vertically, or null for the viewport. Divar's
 * List page scrolls an inner column, which clips cards below it, so an
 * IntersectionObserver's "one screen" margin must be set on that column.
 */
export function scrollParent(el: Element): Element | null {
  for (let up = el.parentElement; up && up !== el.ownerDocument.body; up = up.parentElement) {
    if (/(auto|scroll|overlay)/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/** How long after a List page settles it may still show no Listing links (spec §4.5). */
export const LIST_SETTLE_MS = 10_000;

/**
 * The "List page" broken-state trigger (spec §4.5): `onBroken` once if the page
 * shows no Listing links `LIST_SETTLE_MS` after it settles (the document has
 * loaded; for SPA navigation it already has). Returns a stop function.
 */
export function watchForNoListings(doc: Document, onBroken: () => void, settleMs = LIST_SETTLE_MS): () => void {
  const win = doc.defaultView;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const start = () => {
    timer = setTimeout(() => {
      timer = null;
      if (!doc.querySelector(LISTING_LINK)) onBroken();
    }, settleMs);
  };
  if (doc.readyState === 'complete' || !win) start();
  else win.addEventListener('load', start, { once: true });
  return () => {
    win?.removeEventListener('load', start);
    if (timer) clearTimeout(timer);
  };
}

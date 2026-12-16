import type { DetailFetchResult } from './fetchQueue';
import { normalizeTitle } from './normalize';

/**
 * Divar's price rows on a Detail page: Deposit, Monthly rent and the
 * "ودیعه و اجاره" convertibility row that closes the price group.
 * Convertible Listings have none of these; their prices sit in the RENT_SLIDER block.
 */
const PRICE_ROW_TITLES = new Set(['ودیعه', 'اجارهٔ ماهانه', 'ودیعه و اجاره'].map(normalizeTitle));

/**
 * The RENT_SLIDER block: the `kt-range-slider`'s `.convert-slider` wrapper, or its
 * parent when that (unprefixed) class is gone.
 */
function rentSliderBlock(root: ParentNode): Element | null {
  const slider = root.querySelector('.kt-range-slider');
  if (!slider) return null;
  return slider.closest('.convert-slider') ?? slider.parentElement;
}

/**
 * The element the Detail panel goes directly after: the last price row or the
 * RENT_SLIDER block, whichever comes later (spec §4.6). Uses `kt-*` classes and
 * row titles; null when absent.
 */
export function findDetailAnchor(root: ParentNode): Element | null {
  let last: Element | null = null;
  for (const row of root.querySelectorAll('.kt-unexpandable-row')) {
    const title = row.querySelector('.kt-unexpandable-row__title')?.textContent ?? '';
    if (PRICE_ROW_TITLES.has(normalizeTitle(title))) last = row;
  }
  const slider = rentSliderBlock(root);
  if (slider && (!last || last.compareDocumentPosition(slider) & Node.DOCUMENT_POSITION_FOLLOWING)) return slider;
  return last;
}

/** Insert the panel's host element directly under the anchor row. */
export function placeDetailPanel(anchor: Element, host: Element): void {
  anchor.after(host);
}

/** Our own UI hosts (`alonak-detail`, …), never an anchor. */
const isOurs = (el: Element) => el.tagName.toLowerCase().startsWith('alonak-');

/** The element before `el` that is not one of our hosts. */
function previousNotOurs(el: Element): Element | null {
  let prev = el.previousElementSibling;
  while (prev && isOurs(prev)) prev = prev.previousElementSibling;
  return prev;
}

/**
 * The coarser Detail anchor (spec §4.6): the top of the main column, before the
 * description. The panel goes after the element that precedes the description's
 * section; without a description, after the page title. Null when neither is found.
 */
export function findFallbackAnchor(root: ParentNode): Element | null {
  const main = root.querySelector('main') ?? root;
  const desc = main.querySelector('.kt-description-row');
  if (desc) {
    for (let block: Element | null = desc; block && block !== main; block = block.parentElement) {
      const prev = previousNotOurs(block);
      if (prev) return prev;
    }
  }
  return main.querySelector('.kt-page-title');
}

/** How long after the Listing loads the price rows may still render before the fallback is used. */
export const DETAIL_SETTLE_MS = 5_000;

/** Set on the panel's host while it sits at the fallback anchor. */
export const FALLBACK_ATTR = 'data-alonak-fallback';

export interface DetailPlacementOptions {
  root: ParentNode;
  /** Called once when the fallback is first used: raise the broken state ("Detail page"). */
  onBroken: () => void;
  /** The panel moved to (true) or away from (false) the fallback anchor: show or hide the marker. */
  onFallbackChange: (fallback: boolean) => void;
  /** Re-run anchor tracking, e.g. once the fallback becomes allowed. */
  resync?: () => void;
  settleMs?: number;
}

export interface DetailPlacement {
  /** The anchor to place after: the price rows, else (once allowed) the fallback. */
  find(): Element | null;
  /** Put the host after the anchor and mark whether that is the fallback. */
  place(anchor: Element, host: Element): void;
  /** Report what the panel loaded; a rental Listing arms the fallback check. */
  listingLoaded(result: DetailFetchResult): void;
  stop(): void;
}

/**
 * Where the Detail panel goes (spec §4.5, §4.6). The price rows are preferred.
 * When a rental Listing loaded and the rows are still missing `settleMs` later,
 * the panel uses the fallback anchor with its marker, and the broken state is
 * raised once. Non-rental, gone and failed Listings have no price rows to find.
 */
export function createDetailPlacement(o: DetailPlacementOptions): DetailPlacement {
  const settleMs = o.settleMs ?? DETAIL_SETTLE_MS;
  let allowed = false;
  let reported = false;
  let marked = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  return {
    find: () => findDetailAnchor(o.root) ?? (allowed ? findFallbackAnchor(o.root) : null),
    place(anchor, host) {
      placeDetailPanel(anchor, host);
      const fallback = anchor !== findDetailAnchor(o.root);
      host.toggleAttribute(FALLBACK_ATTR, fallback);
      if (fallback !== marked) {
        marked = fallback;
        o.onFallbackChange(fallback);
      }
    },
    listingLoaded(result) {
      if (result.status !== 'ok' || timer || allowed) return;
      timer = setTimeout(() => {
        timer = null;
        if (findDetailAnchor(o.root)) return;
        allowed = true;
        if (!reported) {
          reported = true;
          o.onBroken();
        }
        o.resync?.();
      }, settleMs);
    },
    stop() {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

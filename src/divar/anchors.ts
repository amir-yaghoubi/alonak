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

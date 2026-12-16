import { normalizeTitle } from './normalize';

/**
 * Divar's price rows on a Detail page: Deposit, Monthly rent and the
 * "ودیعه و اجاره" convertibility row that closes the price group.
 * (The RENT_SLIDER block of Convertible Listings is added in slice 02.)
 */
const PRICE_ROW_TITLES = new Set(['ودیعه', 'اجارهٔ ماهانه', 'ودیعه و اجاره'].map(normalizeTitle));

/**
 * The element the Detail panel goes directly after: the last price row
 * (spec §4.6). Uses only stable `kt-*` classes and row titles; null when absent.
 */
export function findDetailAnchor(root: ParentNode): Element | null {
  let last: Element | null = null;
  for (const row of root.querySelectorAll('.kt-unexpandable-row')) {
    const title = row.querySelector('.kt-unexpandable-row__title')?.textContent ?? '';
    if (PRICE_ROW_TITLES.has(normalizeTitle(title))) last = row;
  }
  return last;
}

/** Insert the panel's host element directly under the anchor row. */
export function placeDetailPanel(anchor: Element, host: Element): void {
  anchor.after(host);
}

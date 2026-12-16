/**
 * Normalise a Divar display title before matching (spec §4.3):
 * strip ZWNJ and bidi marks, unify ه/هٔ/ۀ, ی/ي and ک/ك, collapse whitespace.
 */
export function normalizeTitle(text: string): string {
  return text
    .replace(/[‌‎‏؜]/g, '')
    .replace(/ٔ/g, '') // hamza above: هٔ → ه
    .replace(/ۀ/g, 'ه') // ۀ → ه
    .replace(/ي/g, 'ی') // ي → ی
    .replace(/ك/g, 'ک') // ك → ک
    .replace(/\s+/g, ' ')
    .trim();
}

/** Font family used by every Info card. */
export const CARD_FONT_FAMILY = 'Alonak Vazirmatn';
const FONT_PATH = '/fonts/Vazirmatn-Variable.woff2';

let loading: Promise<void> | null = null;

/**
 * Register Vazirmatn with the page's FontFaceSet so shadow-root cards can use it.
 * Loaded from bytes rather than a URL, because Divar's CSP `font-src` does not
 * list the extension origin.
 */
export function ensureCardFont(): Promise<void> {
  loading ??= (async () => {
    try {
      const url = browser.runtime.getURL(FONT_PATH as '/fonts/Vazirmatn-Variable.woff2');
      const bytes = await (await fetch(url)).arrayBuffer();
      const face = new FontFace(CARD_FONT_FAMILY, bytes, { weight: '100 900', display: 'swap' });
      await face.load();
      document.fonts.add(face);
    } catch (err) {
      console.warn('[alonak] font not loaded; falling back to system fonts', err);
    }
  })();
  return loading;
}

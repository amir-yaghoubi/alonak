/**
 * Mirror Divar's theme (`<html data-theme="light|dark">`) onto a card's shadow
 * host, so the card CSS can switch with `:host([data-theme='dark'])`.
 * `onChange` runs after each later theme switch. Returns a function that stops
 * following theme changes.
 */
export function followDivarTheme(host: HTMLElement, onChange?: () => void): () => void {
  const html = document.documentElement;
  const apply = () => host.setAttribute('data-theme', html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
  apply();
  const observer = new MutationObserver(() => {
    apply();
    onChange?.();
  });
  observer.observe(html, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

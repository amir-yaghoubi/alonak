/**
 * Keeps one UI host directly after an anchor that Divar's SPA may render late,
 * re-render or remove (spec §4.6). WXT's `autoMount` cannot be used: it refuses
 * an anchor function that returns an Element, and our anchor is found by row text.
 */
export interface AnchorTrackerOptions {
  /** Find the anchor element, or null. */
  find: () => Element | null;
  /** The host element currently in the page, or null when not mounted. */
  host: () => Element | null;
  /** Mount the UI after `anchor` (first appearance). */
  mount: (anchor: Element) => void;
  /** Move the already-mounted host after a new anchor element, keeping UI state. */
  move: (anchor: Element, host: Element) => void;
  /** Remove the UI (anchor gone). */
  unmount: () => void;
}

export function syncAnchor(o: AnchorTrackerOptions): void {
  const anchor = o.find();
  const host = o.host();
  if (!anchor) {
    if (host) o.unmount();
    return;
  }
  if (!host) o.mount(anchor);
  else if (anchor.nextElementSibling !== host) o.move(anchor, host);
}

/** Run `syncAnchor` now and on every DOM change under `root` (batched per frame). */
export function trackAnchor(root: Node, o: AnchorTrackerOptions): () => void {
  let scheduled = false;
  const run = () => {
    scheduled = false;
    syncAnchor(o);
  };
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(run);
  });
  observer.observe(root, { childList: true, subtree: true });
  run();
  return () => observer.disconnect();
}

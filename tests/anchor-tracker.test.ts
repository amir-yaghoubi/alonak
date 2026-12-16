// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { syncAnchor } from '@/src/divar/anchorTracker';

function setup() {
  document.body.innerHTML = '<div id="list"><p id="a">anchor</p><p id="b">next</p></div>';
  let host: Element | null = null;
  const o = {
    find: () => document.getElementById('a'),
    host: () => (host?.isConnected ? host : null),
    mount: vi.fn((anchor: Element) => {
      host = document.createElement('alonak-detail');
      anchor.after(host);
    }),
    move: vi.fn((anchor: Element, h: Element) => anchor.after(h)),
    unmount: vi.fn(() => {
      host?.remove();
      host = null;
    }),
  };
  return { o, getHost: () => host };
}

describe('syncAnchor', () => {
  it('mounts once after the anchor and is idempotent', () => {
    const { o, getHost } = setup();
    syncAnchor(o);
    syncAnchor(o);
    expect(o.mount).toHaveBeenCalledTimes(1);
    expect(document.getElementById('a')!.nextElementSibling).toBe(getHost());
  });

  it('moves the host when Divar re-renders the anchor', () => {
    const { o, getHost } = setup();
    syncAnchor(o);
    const host = getHost()!;
    const fresh = document.createElement('p');
    fresh.id = 'a';
    document.getElementById('a')!.remove();
    document.getElementById('list')!.append(fresh);
    syncAnchor(o);
    expect(o.move).toHaveBeenCalledTimes(1);
    expect(fresh.nextElementSibling).toBe(host);
  });

  it('unmounts when the anchor disappears', () => {
    const { o } = setup();
    syncAnchor(o);
    document.getElementById('a')!.remove();
    syncAnchor(o);
    expect(o.unmount).toHaveBeenCalledTimes(1);
  });
});

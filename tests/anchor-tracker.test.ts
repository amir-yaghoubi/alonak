// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { shadowUiAnchor, syncAnchor } from '@/src/divar/anchorTracker';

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

describe('shadowUiAnchor (WXT UI kept after a moving anchor)', () => {
  /** Mimics WXT's createShadowRootUi: `mount()` runs onMount again without removing the old app. */
  function fakeUi() {
    const shadowHost = document.createElement('alonak-detail');
    const ui = {
      shadowHost,
      apps: 0,
      // WXT places the host through the `anchor` / `append` options, then runs onMount.
      mount: vi.fn(() => {
        document.getElementById('a')!.after(shadowHost);
        ui.apps++;
      }),
      remove: vi.fn(() => {
        ui.apps = 0;
        shadowHost.remove();
      }),
    };
    return ui;
  }

  it('re-attaches a host Divar detached instead of mounting a second panel', () => {
    document.body.innerHTML = '<div id="list"><p id="a">anchor</p></div>';
    const ui = fakeUi();
    const o = shadowUiAnchor(ui, () => document.getElementById('a'), (anchor, host) => anchor.after(host));
    syncAnchor(o);
    expect(ui.shadowHost.isConnected).toBe(true);
    // Divar re-renders the price group: anchor and our host are dropped, a new anchor appears.
    document.getElementById('list')!.innerHTML = '<p id="a">anchor</p>';
    expect(ui.shadowHost.isConnected).toBe(false);
    syncAnchor(o);
    expect(ui.mount).toHaveBeenCalledTimes(1);
    expect(ui.apps).toBe(1);
    expect(document.getElementById('a')!.nextElementSibling).toBe(ui.shadowHost);
  });

  it('unmounts when the anchor is gone and mounts again when it returns', () => {
    document.body.innerHTML = '<div id="list"><p id="a">anchor</p></div>';
    const ui = fakeUi();
    const o = shadowUiAnchor(ui, () => document.getElementById('a'), (anchor, host) => anchor.after(host));
    syncAnchor(o);
    document.getElementById('list')!.innerHTML = '';
    syncAnchor(o);
    expect(ui.remove).toHaveBeenCalledTimes(1);
    document.getElementById('list')!.innerHTML = '<p id="a">anchor</p>';
    syncAnchor(o);
    expect(ui.mount).toHaveBeenCalledTimes(2);
    expect(ui.apps).toBe(1);
  });
});

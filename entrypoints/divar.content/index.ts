import '@/src/ui/theme.css';
import { mount, unmount } from 'svelte';
import { writable } from 'svelte/store';
import { createDetailPlacement } from '@/src/divar/anchors';
import { shadowUiAnchor, syncAnchor, trackAnchor } from '@/src/divar/anchorTracker';
import { readReleaseVersion, type DivarDependency } from '@/src/divar/brokenState';
import { fetchPauseItem } from '@/src/divar/fetchPause';
import { createBandTracker, matchCardSurface, scrollParent, trackBands, watchForNoListings, type BandHandle } from '@/src/divar/listCards';
import { detectPage, samePage, type PageKind } from '@/src/divar/pages';
import { fetchFailed, sendMessage, writeFailed } from '@/src/messages';
import { outboxItem } from '@/src/sheet/outbox';
import { savedStateItem } from '@/src/sheet/savedState';
import type { SaveSources } from '@/src/ui/saveControl.svelte';
import { costSettingsItem, sheetConnectionItem } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import ListBand from '@/src/ui/ListBand.svelte';
import { ensureCardFont } from '@/src/ui/font';
import { followDivarTheme } from '@/src/ui/theme';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

export default defineContentScript({
  matches: ['https://divar.ir/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    void ensureCardFont();
    // For the diagnostic report (spec §7.4): the page's `window.env.RELEASE_VERSION`.
    const release = readReleaseVersion([...document.scripts].map((s) => s.textContent ?? ''));
    if (release) void sendMessage({ type: 'reportDivarRelease', release }).catch(() => undefined);
    let stop: (() => void) | null = null;
    let current: PageKind | null = null;
    let generation = 0;

    // Page kind is re-detected on every SPA navigation (spec §4.1).
    const route = async (pathname: string) => {
      const page = detectPage(pathname);
      if (current && samePage(current, page)) return; // e.g. only the query changed
      // Cards render from the saved-state cache at once; the worker refreshes it
      // in the background when it is older than 5 minutes (spec §8.5).
      if (page.kind !== 'other') void sendMessage({ type: 'refreshSavedState' }).catch(() => undefined);
      current = page;
      const mine = ++generation;
      stop?.();
      stop = null;
      let cleanup: () => void;
      if (page.kind === 'detail') cleanup = await mountDetailPanel(ctx, page.token);
      else if (page.kind === 'list') cleanup = mountListBands(ctx);
      else return;
      if (mine === generation) stop = cleanup;
      else cleanup();
    };

    // Once the extension reloads or updates, this script is orphaned: `browser.runtime`
    // is gone and every storage call throws. Tear the UI down so nothing touches it.
    ctx.onInvalidated(() => {
      generation++;
      try {
        stop?.();
      } catch {
        // Unwatching storage can itself throw in an orphaned context.
      }
      stop = null;
    });
    // `ctx.isValid` is what notices the orphaning; this no-op poll checks it each second.
    ctx.setInterval(() => {}, 1000);

    // WXT fires this from the Navigation API's `navigate` event, before `location`
    // changes: route on the event's URL, never on `location`.
    ctx.addEventListener(window, 'wxt:locationchange', (e) => void route(e.newUrl.pathname));
    await route(location.pathname);
  },
});

/** A DOM anchor trigger fired: the service worker raises the broken state (spec §4.5). */
function reportBroken(dependency: DivarDependency, token?: string): void {
  void sendMessage({ type: 'reportDivarBroken', dependency, token }).catch(() => {});
}

/** Save and Note for every card (spec §8.5): the worker does the sheet calls. */
const SAVES: SaveSources = {
  savedState: savedStateItem,
  outbox: outboxItem,
  write: (request) => sendMessage({ type: 'sheetWrite', request }).catch(writeFailed),
  connection: sheetConnectionItem,
};

const onOpenSettings = () => void sendMessage({ type: 'openCostSettings' }).catch(() => undefined);

/**
 * Mount the Detail panel under Divar's price rows, following re-renders. If a
 * rental Listing's price rows never show, the panel goes to the fallback anchor
 * with its marker and the "Detail page" broken state is raised (spec §4.6).
 */
async function mountDetailPanel(ctx: ContentScriptContext, token: string): Promise<() => void> {
  const fallback = writable(false);
  let resync = () => {};
  const placement = createDetailPlacement({
    root: document,
    onBroken: () => reportBroken('Detail page', token),
    onFallbackChange: (on) => fallback.set(on),
    resync: () => resync(),
  });
  const ui = await createShadowRootUi(ctx, {
    name: 'alonak-detail',
    position: 'inline',
    anchor: () => placement.find(),
    append: (anchor, host) => placement.place(anchor, host),
    onMount: (container) =>
      mount(DetailPanel, {
        target: container,
        props: {
          token,
          load: (t: string) =>
            sendMessage({ type: 'fetchListing', token: t })
              .catch(fetchFailed)
              .then((r) => (placement.listingLoaded(r), r)),
          settings: costSettingsItem,
          pause: fetchPauseItem,
          onOpenSettings,
          fallback,
          saves: SAVES,
        },
      }),
    onRemove: (app) => {
      if (app) void unmount(app);
    },
  });

  const stopTheme = followDivarTheme(ui.shadowHost);
  const tracking = shadowUiAnchor(ui, placement.find, placement.place);
  resync = () => syncAnchor(tracking);
  const stopTracking = trackAnchor(document.body, tracking);

  return () => {
    placement.stop();
    stopTracking();
    stopTheme();
    ui.remove();
  };
}

/**
 * One band per Listing card on a List page (spec §4.6, §5.2). Bands fetch only
 * once they come within about one screen of the viewport (spec §4.4).
 */
function mountListBands(ctx: ContentScriptContext): () => void {
  // One IntersectionObserver per scroll root, with a margin of about one screen (spec §4.4).
  const onVisible = new Map<Element, () => void>();
  const observers = new Map<Element | null, IntersectionObserver>();
  const observerFor = (root: Element | null) => {
    let io = observers.get(root);
    if (!io) {
      io = new IntersectionObserver(
        (entries, self) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            self.unobserve(e.target);
            const cb = onVisible.get(e.target);
            onVisible.delete(e.target);
            cb?.();
          }
        },
        { root, rootMargin: '100% 0px' },
      );
      observers.set(root, io);
    }
    return io;
  };
  const watchVisible = (host: Element, cb: () => void) => {
    onVisible.set(host, cb);
    observerFor(host.isConnected ? scrollParent(host) : null).observe(host);
  };
  const unwatchVisible = (host: Element) => {
    onVisible.delete(host);
    for (const io of observers.values()) io.unobserve(host);
  };

  const mountBand = (token: string): BandHandle => {
    // A light-DOM wrapper the tracker can place synchronously; the shadow UI loads into it.
    const host = document.createElement('div');
    host.dataset.alonakBand = token;
    host.style.cssText = 'display:block;inline-size:100%;flex-basis:100%;grid-column:1/-1;';
    let destroyed = false;
    let cleanup: (() => void) | null = null;

    void createShadowRootUi(ctx, {
      name: 'alonak-band',
      position: 'inline',
      anchor: host,
      append: 'first',
      onMount: (container) =>
        mount(ListBand, {
          target: container,
          props: {
            token,
            load: (t: string) => sendMessage({ type: 'fetchListing', token: t, useCache: true }).catch(fetchFailed),
            settings: costSettingsItem,
            pause: fetchPauseItem,
            whenVisible: (cb: () => void) => watchVisible(host, cb),
            saves: SAVES,
            onOpenSettings,
          },
        }),
      onRemove: (app) => {
        if (app) void unmount(app);
      },
    }).then((ui) => {
      if (destroyed) return;
      ui.mount();
      // A theme switch recolours Divar's card: re-match the band's surface to it.
      const stopTheme = followDivarTheme(ui.shadowHost, () =>
        requestAnimationFrame(() => host.parentElement && matchCardSurface(host.parentElement, host)),
      );
      cleanup = () => {
        stopTheme();
        ui.remove();
      };
    });

    return {
      host,
      destroy() {
        destroyed = true;
        unwatchVisible(host);
        cleanup?.();
        host.remove();
      },
    };
  };

  const stopTracking = trackBands(document.body, createBandTracker({ mount: mountBand }));
  const stopNoListings = watchForNoListings(document, () => reportBroken('List page'));
  return () => {
    stopNoListings();
    stopTracking();
    for (const io of observers.values()) io.disconnect();
  };
}

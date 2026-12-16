import '@/src/ui/theme.css';
import { mount, unmount } from 'svelte';
import { findDetailAnchor, placeDetailPanel } from '@/src/divar/anchors';
import { trackAnchor } from '@/src/divar/anchorTracker';
import { detectPage } from '@/src/divar/pages';
import { fetchFailed, sendMessage } from '@/src/messages';
import { costSettingsItem } from '@/src/settings/storage';
import DetailPanel from '@/src/ui/DetailPanel.svelte';
import { ensureCardFont } from '@/src/ui/font';
import { followDivarTheme } from '@/src/ui/theme';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';

export default defineContentScript({
  matches: ['https://divar.ir/*'],
  cssInjectionMode: 'ui',

  async main(ctx) {
    void ensureCardFont();
    let stop: (() => void) | null = null;
    let generation = 0;

    // Page kind is re-detected on every SPA navigation (spec §4.1).
    const route = async () => {
      const mine = ++generation;
      stop?.();
      stop = null;
      const page = detectPage(location.pathname);
      if (page.kind !== 'detail') return; // List pages: slice 03.
      const cleanup = await mountDetailPanel(ctx, page.token);
      if (mine === generation) stop = cleanup;
      else cleanup();
    };

    ctx.addEventListener(window, 'wxt:locationchange', () => void route());
    await route();
  },
});

/** Mount the Detail panel under Divar's price rows, following re-renders. */
async function mountDetailPanel(ctx: ContentScriptContext, token: string): Promise<() => void> {
  let mounted = false;
  const ui = await createShadowRootUi(ctx, {
    name: 'alonak-detail',
    position: 'inline',
    anchor: () => findDetailAnchor(document),
    append: (anchor, host) => placeDetailPanel(anchor, host),
    onMount: (container) =>
      mount(DetailPanel, {
        target: container,
        props: {
          token,
          load: (t: string) => sendMessage({ type: 'fetchListing', token: t }).catch(fetchFailed),
          settings: costSettingsItem,
          onOpenSettings: () => void sendMessage({ type: 'openCostSettings' }),
        },
      }),
    onRemove: (app) => {
      if (app) void unmount(app);
    },
  });

  const stopTheme = followDivarTheme(ui.shadowHost);
  const stopTracking = trackAnchor(document.body, {
    find: () => findDetailAnchor(document),
    host: () => (mounted && ui.shadowHost.isConnected ? ui.shadowHost : null),
    mount: () => {
      ui.mount();
      mounted = true;
    },
    move: (anchor, host) => placeDetailPanel(anchor, host),
    unmount: () => {
      ui.remove();
      mounted = false;
    },
  });
  // The anchor fallback marker and the "Detail page" broken state come in slice 05.

  return () => {
    stopTracking();
    stopTheme();
    ui.remove();
  };
}

# Extension tooling for MV3 + Svelte with injected cards

Type: research
Status: resolved
Blocked by: —

## Question

Which build tooling best fits an MV3 Chromium extension with Svelte UI injected into a third-party SPA (Divar) plus an options page? Compare WXT, CRXJS Vite plugin, and plain Vite: Svelte 5 support, Shadow DOM content-script UI (style isolation, RTL), HMR for content scripts, `chrome.storage` helpers, maintenance status as of late 2026.

Write findings to `.scratch/alonak-v1/research/extension-tooling.md`.

## Answer

WXT 0.21.x + @wxt-dev/module-svelte (Svelte 5); Info cards via createShadowRootUi with cssInjectionMode 'ui'; wxt:locationchange + autoMount for SPA; @wxt-dev/storage for settings; Vitest plugin with fake browser. Tradeoff: no HMR for content scripts. Use dir=rtl + logical CSS, px not rem. Three styling assumptions to verify in the card prototype.

Findings: [research/extension-tooling.md](../research/extension-tooling.md)

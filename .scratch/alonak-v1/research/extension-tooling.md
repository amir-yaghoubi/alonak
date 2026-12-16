# Extension tooling: WXT vs CRXJS vs plain Vite

Resolves: `issues/03-extension-tooling.md`. Researched 2026-12-16 against GitHub repos, release pages, npm registry metadata and first-party docs sources. Context7 was unavailable (quota exceeded), so docs were read straight from the docs source files in each project's repo.

## Recommendation

**Use WXT** (`wxt` 0.21.x + `@wxt-dev/module-svelte`), with Info cards mounted through `createShadowRootUi` and `cssInjectionMode: 'ui'`.

Why:
- It is the only option with a built-in Shadow DOM content-script UI helper. The helper loads the entry's CSS into the shadow root, resets inherited styles, and hoists `@font-face` and `@property` to the document so fonts work inside the shadow root.
- It handles our two Divar-specific problems directly: `wxt:locationchange` for SPA navigation and `autoMount` for anchors that appear later.
- It comes with a typed, versioned `chrome.storage` wrapper (`@wxt-dev/storage`) and a Vitest plugin with an in-memory fake `browser`.
- It is the most active of the three: about 10.9k stars, releases every month, and commits as recent as 2026-12-15.

The main cost: **content-script UIs get no HMR in WXT.** A file change re-registers and reloads that one content script, not the whole extension. The options page (an extension page) does get Vite HMR. For a few small cards this cost is acceptable. If fast iteration on card visuals turns out to matter, build the card component as a standalone Svelte page or story and develop it there.

**CRXJS** is the runner-up. Its only clear edge is true in-place HMR in content scripts. But it has no Shadow DOM helper: a PR adding one (#1144) was closed as stale on 2026-12-15, and CSS HMR into a shadow root is an open issue (#1143). It has no storage helper. Release cadence is slower: last GitHub release June 2026, last npm release 3.0.0 on 2026-09-24. We would hand-write the shadow-root mounting, the CSS loading and the storage layer.

**Plain Vite** means writing a lot of extension plumbing by hand (manifest generation, IIFE builds for content scripts, reload on change, web-accessible resources) for no capability we need. Not recommended.

## Comparison

| Criterion | WXT | CRXJS (`@crxjs/vite-plugin`) | Plain Vite |
|---|---|---|---|
| Svelte 5 | Official `@wxt-dev/module-svelte` 2.0.5, peer `svelte >=5`, uses `@sveltejs/vite-plugin-svelte >=4` [W5][W6] | Works as a normal Vite plugin; repo has a Svelte 5 playground (`svelte ^5.28.1`, `mount()`) [C6] | Works via `@sveltejs/vite-plugin-svelte` |
| Shadow DOM UI helper | `createShadowRootUi`: CSS loaded into the shadow root, `:host{all:initial}` reset, optional `isolateEvents`, open/closed mode [W1][W2] | None. Docs say to "mount complex UI inside a Shadow DOM" yourself [C3]. Helper PR #1144 closed unmerged 2026-12-15 [C8] | None |
| Fonts in shadow root | `@font-face` / `@property` are split out and injected into the document [W3] | Manual | Manual |
| `rem` sizing | Not isolated (host `<html>` font-size leaks). Documented fix: postcss rem→px [W1][W4] | Same problem, no guidance | Same |
| SPA / dynamic anchors | `wxt:locationchange` event; `ui.autoMount()` watches the anchor appear and disappear [W1] | Manual | Manual |
| Content-script HMR | **No** for Integrated and ShadowRoot UIs; IFrame UI has HMR [W1]. Changed content scripts are re-registered and reloaded one by one [W7][W8] | **Yes**, isolated and MAIN world since 2.7.0 [C3][C2]. CSS HMR into a shadow root is unsolved (#1143) [C7]. IIFE content scripts get no HMR [C3] | No (rebuild and manual reload) |
| Extension-page HMR (options) | Yes (Vite dev server) | Yes | Possible with custom setup |
| `chrome.storage` helper | `@wxt-dev/storage` 1.4.0: `defineItem` with typed `fallback`, `version` + `migrations`, `watch`, metadata watchers [W9][W10] | None | None |
| Unit testing | `WxtVitest()` plugin: in-memory `fakeBrowser` (storage works without mocks), aliases, env globals [W11] | None for unit tests | Manual |
| E2E testing | Docs point to Playwright (load `.output/chrome-mv3`) [W12] | `vitest-environment-web-ext` (Playwright-based, maintained by the CRXJS org) [C4] | Playwright manually |
| Vite range | `^6.3.4 \|\| ^7 \|\| ^8` [W6] | Vite 3–8 [C5] | any |
| Latest release | wxt 0.21.5 (2026-10-26); storage 1.4.0 (2026-11-21) [W13] | 3.0.0 on npm 2026-09-24 (ESM-only; no GitHub release); last GitHub release 2.7.0 (2026-06-19) [C1][C2][C5] | n/a |
| Activity | ~10.9k stars, 177 open issues, commits through 2026-12-15, main author aklinker1 (~1.5k commits) [W13] | ~4.2k stars, 21 open issues, commits through 2026-12-03, two main maintainers (jacksteamdev, Toumash); a stale-bot closes PRs [C1][C8] | — |
| Stability caveat | Still pre-1.0 (v1.0 roadmap #920 open) and has breaking minors, e.g. 0.21.0 [W14] | Major 3.0.0 dropped CJS [C5] | — |

## Notes for implementation

- **Shadow root setup (WXT):** in `defineContentScript`, set `cssInjectionMode: 'ui'`, import the CSS, then call `createShadowRootUi(ctx, { name, position: 'inline', anchor, onMount: c => mount(App, { target: c }), onRemove: app => unmount(app) })` and `ui.autoMount()` [W1]. The helper is async because it fetches the entry CSS through `browser.runtime.getURL` [W2].
- **Svelte component CSS:** keep vite-plugin-svelte's default external CSS so component styles end up in the entry CSS file that WXT loads into the shadow root. Don't use injected CSS mode, which writes to `document.head`. This is inferred from how WXT loads `/content-scripts/<entry>.css` [W2]. Check it in the prototype (#07).
- **Svelte config:** the WXT module passes `configFile: false`, so `svelte.config.js` is ignored. Pass options through `svelte: { vite: {...} }` in `wxt.config.ts` [W5].
- **RTL:** none of the tools does anything RTL-specific. The CSS `all` shorthand does not reset `direction` or `unicode-bidi` [MDN-all], so WXT's `:host{all:initial}` still lets Divar's `dir="rtl"` inherit. Even so, set `dir="rtl"` explicitly on the card root and use logical properties (`margin-inline-start` and so on), so cards don't depend on the host page.
- **Persian font:** load the font through `@font-face` in the entry CSS. WXT moves `@font-face` to the document [W3]. The font file must be web-accessible: put it in `public/` and list it in `web_accessible_resources`, or rely on the host page's font if Divar already serves one (not verified).
- **`rem` leakage:** use px or the documented postcss rem→px plugin if using Tailwind or another rem-based CSS [W4].

## Sources

WXT
- [W1] `docs/guide/essentials/content-scripts.md` (UI methods table, Shadow Root, autoMount, SPAs): https://github.com/wxt-dev/wxt/blob/main/docs/guide/essentials/content-scripts.md (rendered: https://wxt.dev/guide/essentials/content-scripts)
- [W2] `createShadowRootUi` source: https://github.com/wxt-dev/wxt/blob/main/packages/wxt/src/utils/content-script-ui/shadow-root.ts
- [W3] `splitShadowRootCss` (`@font-face` and `@property` go to the document): https://github.com/wxt-dev/wxt/blob/main/packages/wxt/src/utils/split-shadow-root-css.ts
- [W4] FAQ, "My content script UI looks different on certain websites": https://github.com/wxt-dev/wxt/blob/main/docs/guide/resources/faq.md
- [W5] Svelte module source: https://github.com/wxt-dev/wxt/blob/main/packages/module-svelte/src/index.ts; frontend frameworks doc: https://wxt.dev/guide/essentials/frontend-frameworks
- [W6] package.json for `packages/module-svelte` and `packages/wxt` (peer/dep ranges, Vite range)
- [W7] FAQ line: "During development, WXT registers content scripts dynamically so they can be reloaded individually" [W4]; reload code: `packages/wxt/src/virtual/utils/reload-content-scripts.ts`
- [W8] wxt v0.21.5 release notes ("Run MV3 dev content script reloads one at a time" #2652): https://github.com/wxt-dev/wxt/releases/tag/wxt-v0.21.5
- [W9] Storage doc: https://github.com/wxt-dev/wxt/blob/main/docs/storage.md (https://wxt.dev/storage)
- [W10] `@wxt-dev/storage` v1.4.0 release (2026-11-21): https://github.com/wxt-dev/wxt/releases/tag/storage-v1.4.0
- [W11] Unit testing doc: https://wxt.dev/guide/essentials/unit-testing
- [W12] E2E testing doc: https://wxt.dev/guide/essentials/e2e-testing
- [W13] GitHub API `repos/wxt-dev/wxt` (stars, pushed_at, open issues), releases list, contributor stats, queried 2026-12-16; npm `wxt` 0.21.5
- [W14] v1.0 roadmap: https://github.com/wxt-dev/wxt/issues/920

CRXJS
- [C1] Repo + GitHub API (stars, pushed_at, open issues, commits, contributors): https://github.com/crxjs/chrome-extension-tools
- [C2] 2.7.0 release (MAIN-world content script HMR): https://github.com/crxjs/chrome-extension-tools/releases/tag/vite-plugin-v2.7.0
- [C3] Content scripts concept doc (HMR, CSS isolation, IIFE): https://github.com/crxjs/website/blob/main/content/2.concepts/4.content.md (rendered: https://crxjs.netlify.app)
- [C4] Testing docs (`vitest-environment-web-ext`): https://github.com/crxjs/website/tree/main/content/1.guide/5.test
- [C5] Vite plugin CHANGELOG (3.0.0 ESM-only, Vite 8 support): https://github.com/crxjs/chrome-extension-tools/blob/main/packages/vite-plugin/CHANGELOG.md; npm `@crxjs/vite-plugin` time metadata (3.0.0 = 2026-09-24)
- [C6] Svelte playground: https://github.com/crxjs/chrome-extension-tools/tree/main/playgrounds/svelte
- [C7] Issue #1143 "Shadow DOM: CSS HMR support for content scripts" (open, marked stale): https://github.com/crxjs/chrome-extension-tools/issues/1143
- [C8] PR #1144 "Shadow DOM isolation for content scripts" (closed unmerged 2026-12-15 after stale bot): https://github.com/crxjs/chrome-extension-tools/pull/1144

Other
- [MDN-all] CSS `all` shorthand (excludes `direction` and `unicode-bidi`): https://developer.mozilla.org/en-US/docs/Web/CSS/all
- npm registry, 2026-12-16: `svelte` 5.61.1, `@sveltejs/vite-plugin-svelte` 7.3.3, `vite` 8.4.4

## Not verified

- Whether Svelte 5's default CSS output lands in WXT's entry CSS file in every case (for example with dynamic imports). Confirm in prototype #07.
- Whether divar.ir already loads a Persian webfont the cards could reuse.
- The MDN claim about `all` was taken from the spec as known, not re-fetched in this session.

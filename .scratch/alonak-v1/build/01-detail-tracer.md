# Detail tracer: Real cost on a fixed-split Detail page

Status: resolved
Blocked by: —
Spec: §2, §3.1–3.3, §3.6, §4.1–4.4 (Detail path), §4.6 (Detail anchor), §4.7 (`fixtures:capture`), §5.1, §5.3 items 1, 2, 4 and 8, §5.4 (Loading, Fetch failed, Gone), §5.5, §6 (`costSettings` read-only with defaults), §10, §11

## What to build

This slice is the first end-to-end path, from the project scaffold to a visible Info card. It covers:

- The WXT + Svelte 5 project: pnpm, TypeScript, the manifest of §10, and Vazirmatn shipped as a web-accessible font.
- The test setup:
  - Vitest with `WxtVitest()` and `fakeBrowser`;
  - happy-dom;
  - `tests/fixtures/divar/`;
  - the pre-commit hook (typecheck + `vitest run`).
- `pnpm fixtures:capture <token>…`. Run it to record:
  - a fixed-split fixture;
  - a fixture with optional fields missing;
  - the 404 stub;
  - a trimmed saved Detail page HTML for the anchor test.

  Live Divar is reachable anonymously, so the agent runs it.
- The Persian format module:
  - digits;
  - millions with one decimal;
  - parsing Persian, Arabic-Indic and Latin digits with separators.
- The cost model at default Cost settings: rate(m), Real rent, Commission, Deposit erosion, and the outputs. TDD, with the golden case D = 700M, R = 45M giving 63.2M/month, plus the property checks that do not need a Conversion range.
- `parseListing` for non-convertible Listings:
  - title normalisation;
  - the three tiers (price inputs, optional fields, elevator/parking);
  - the shape check;
  - `رایگان` = 0.
- The service worker's detail fetch. A minimal queue (concurrency 3, de-duplicated) is enough here. No cache, because Detail pages always refetch.
- The Detail panel, mounted with `createShadowRootUi` under Divar's price rows. It shows:
  - the headline with dollar and per-m²;
  - Real cost over T;
  - the breakdown;
  - the assumptions footer (the Cost settings link can point to a placeholder options page).

  States: Loading, Fetch failed (with retry) and Gone.
- `costSettings` is a `defineItem` in `storage.sync` with the defaults and `defaultsDate`. Cards `watch` it.

## Acceptance criteria

- `pnpm dev` loads the extension. A fixed-split rental Detail page on divar.ir shows the panel with correct figures in light and dark themes. A non-rental Detail page shows nothing.
- The cost-model golden and property tests pass. So do the parse tests on the fixtures, and the happy-dom test that the Detail anchor lands under the price rows.
- A commit is refused when typecheck or a test fails.
- Changing `costSettings` in devtools storage recomputes the open panel without a reload.

## Not in this slice

- Convertible Listings and sentinels: 02.
- List pages: 03.
- The settings form: 04.
- The broken state and the anchor fallback marker: 05.
- Save and Note: 07.

## Comments

- 2026-12-16: Done on branch `impl/01-detail-tracer`.
  - Scaffold: WXT 0.21.5 + `@wxt-dev/module-svelte` 2.0.5 (Svelte 5.61), TypeScript 6.0 (svelte-check 4.8 does not support TS 7.0), Vitest 5 with `WxtVitest()` + `fakeBrowser`, happy-dom per file (`// @vitest-environment happy-dom`). `pnpm typecheck` = `wxt prepare && svelte-check --fail-on-warnings`. `simple-git-hooks` pre-commit runs typecheck + `vitest run`; checked that a failing test and a type error both refuse a commit. The hook lives in the shared `.git/hooks`, so it skips itself where `node_modules` is absent (other worktrees, `main`).
  - `pnpm fixtures:capture` was run against live Divar: `fixed-split` (waicLsMj), `fixed-split-no-amenities`, `full-deposit` (`رایگان`), `rare-shapes` (`بدون اتاق`, `همکف`), `optional-missing-edited` (no live sample had missing area/year/rooms/floor in ~100 Listings, so `--strip-optional` removes them from a real response), `gone-404`, `not-rental` (an `apartment-sell` Listing) and `detail-page.html`. Responses keep only `TITLE` + `LIST_DATA`, `seo.web_info`, `city`, `category`; no `contact`; phone patterns are redacted.
  - Pure modules (format, cost model, parseListing, page detection, Detail anchor, fetch queue, panel view model) were built test-first; 120 tests pass.
  - The panel goes directly after the last price row, which is the `ودیعه و اجاره` row when present (it closes Divar's price group), otherwise the Monthly rent row.
  - WXT's `autoMount` cannot be used: it throws when the anchor function returns an Element, and the anchor is found by row text. `src/divar/anchorTracker.ts` re-mounts/moves the host with a MutationObserver instead.
  - `:host-context()` is rejected by WXT's CSS minifier, so the content script mirrors `<html data-theme>` onto the shadow host and the CSS uses `:host([data-theme='dark'])`.
  - Divar's CSP `font-src` does not list the extension origin, so Vazirmatn is loaded as bytes into `document.fonts` (`FontFace`), not via a `@font-face` URL.
  - Svelte component CSS does land in the entry CSS WXT loads into the shadow root (spec §13 known unknown, confirmed for this entry).
  - Small extras ahead of 02, because they cost nothing: `parseListing` already maps text sentinels (`توافقی`/`معاوضه`/`نامشخص`, −1/−2/−3), and the panel shows `—` + reason for them and the Broken line for a broken response. Convertible Listings (no `ودیعه`/`اجارهٔ ماهانه` rows) currently parse as Broken; slice 02 adds `RENT_SLIDER`. 429 is reported as Fetch failed until the backoff lands.
  - The footer reads `T = ۱۲ ماه · دلار ۲۹۳ ← ۴۵۰ ← ۶۰۰ هزار` with the arrows pointing left (RTL reading order, as in the prototype) and `T = ۱۲` in an LTR isolate; the spec text writes →.
  - Verified with headless Chromium 159 loading `.output/chrome-mv3` against live divar.ir (CDP script, not committed): the panel mounts under the price rows of waicLsMj with the expected figures (36.2M/month), switches to the dark palette when `data-theme="dark"`, recomputes without reload after `costSettings` is changed in `storage.sync` (T = 24), and nothing is injected on an `apartment-sell` Detail page.
- Unverified:
  - `pnpm dev` itself (dev server + auto-reload) in a headed browser; only `pnpm build` output was loaded.
  - Divar's real dark theme as toggled by the user (only the `data-theme` attribute was flipped), and a human visual pass of both themes.
  - That Vazirmatn actually renders inside the card (`document.fonts.check` is not conclusive; screenshots look like Vazirmatn).
  - SPA navigation between Detail pages (`wxt:locationchange`) and back/forward.
  - The toolbar action opening the placeholder options page, and the footer link doing so.

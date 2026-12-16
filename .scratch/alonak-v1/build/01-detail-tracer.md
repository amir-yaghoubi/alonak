# Detail tracer: Real cost on a fixed-split Detail page

Status: ready-for-agent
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

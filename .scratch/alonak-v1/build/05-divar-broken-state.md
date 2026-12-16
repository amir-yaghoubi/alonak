# Divar broken state and drift check

Status: resolved
Blocked by: 03, 04
Spec: §4.5, §4.6 (Detail fallback marker, the List 10 s trigger), §4.7 (`check:divar`), §7.4, §9 (red badge), §6 (`divarBroken`, `updateUrl`), §11

## What to build

- The broken-state counters in the service worker, by TDD with fake timers:
  - raise on 3 distinct Broken tokens within 10 min, or on 3 other-4xx responses;
  - clear after 5 clean parses;
  - store `{dependency, firstSeenAt, sampleToken, sample}`.
- The anchor triggers:
  - a List page with no `a[href^="/v/"]` links 10 s after it settles;
  - the Detail price rows not found, in which case the panel uses the coarser fallback anchor with the `جای‌گذاری جایگزین` marker.

  Extend the happy-dom tests to cover both.
- The red `!` toolbar badge.
- The settings page `وضعیت دیوار` section:
  - the dependency, since when, and the sample token;
  - "copy diagnostic report" (dependency, extension version, Divar `RELEASE_VERSION` from the page's `window.env` passed along by the content script, trimmed sample);
  - the `updateUrl` link.
- `pnpm check:divar`: fetch 2–3 live tokens (from `postlist/w/search` or from arguments), parse them, and exit non-zero on Broken.

## Acceptance criteria

- Feeding 3 broken fixtures through the service worker in a test raises the state. 5 clean parses clear it.
- With a Detail fixture whose price rows are removed, the panel renders at the fallback with the marker, and the state is raised.
- `pnpm check:divar` passes against live Divar.

## Comments

### 2026-12-16: implemented (branch `impl/05-divar-broken-state`)

Done:
- `src/divar/brokenState.ts`: `createBrokenState({store})` with `recordDetail(token, result, sample)` and `raise(dependency, evidence)`; `divarBrokenItem` (`local:divarBroken`), `divarReleaseItem` (`local:divarRelease`), `trimSample` (phones redacted, 4000 chars), `readReleaseVersion` (regex over the inline `window.env` script; a content script cannot read the page's `window`). Counters are TDD'd with fake timers.
  - 3 distinct Broken tokens in a sliding 10 min; 3 other-4xx responses (any token) counted since the last clean parse; 5 clean (`ok`) parses clear. Gone, failed and not-rental results are neutral. New evidence while raised keeps the first dependency and time but restarts the clean count.
- `fetchQueue`: other-4xx results carry `httpStatus`; `onResult(token, result, raw)` gets the body text for the sample. The SW feeds the counters there.
- `src/badge.ts`: `badgeFor({divarBroken, orange})` red > orange > none, `createBadge(browser.action)` with `setDivarBroken(on)` and `setOrangeInput('outbox' | 'recomputeFailure', on)` (unified with 07 at merge). The SW sets `divarBroken` from a `divarBrokenItem` watch. The orange text `•` is a placeholder.
- Detail: `createDetailPlacement` in `anchors.ts`. After a rental Listing loads, if the price rows are still missing 5 s later (`DETAIL_SETTLE_MS`), the panel goes to `findFallbackAnchor` (after the element before the description's section, else after `.kt-page-title`), the host gets `data-alonak-fallback`, `DetailPanel` shows `جای‌گذاری جایگزین` (prop `fallback: Readable<boolean>`), and `reportDivarBroken {dependency:'Detail page'}` is sent once. It moves back if the rows appear.
- List: `watchForNoListings(document, cb)` in `listCards.ts` (10 s after `load`; checks for any `a[href^="/v/"]`), wired in `mountListBands`.
- Settings: `DivarStatusSection` (dependency, since when, sample token or OK; copy report; `updateUrl` link). `src/divar/diagnostics.ts`: `updateUrlItem` (`sync:updateUrl`), `diagnosticReport`.
- `pnpm check:divar [tokens…]` (`scripts/check-divar.ts`): 3 rental Listings from `postlist/w/search` (Tehran, apartment-rent) through the real detail fetcher. It exits 1 on Broken or if nothing could be checked. It passed against live Divar today.

Unverified:
- Not exercised in a real browser: badge colour, fallback marker look, clipboard copy on the options page, `RELEASE_VERSION` capture on live pages (regex checked against live HTML only).
- `DEFAULT_UPDATE_URL` (`https://github.com/alonak/alonak/releases`) is a placeholder, like `SETUP_GUIDE_URL`. There is no UI to edit `updateUrl`.
- The counters live in SW memory, so a worker restart resets them (the raised state itself is in storage). The 5 s Detail settle delay and "settles = window load" are my choices; the spec does not fix them.


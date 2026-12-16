# List page band

Status: resolved
Blocked by: 02
Spec: §4.1, §4.4 (full queue, 429 backoff, 30-min cache), §4.6 (List page), §5.2 (without save, Note and Price change), §5.4, §6 (`detailCache`), §11

## What to build

- List page detection, and re-detection on `wxt:locationchange`.
- Listing discovery by `a[href^="/v/"]`:
  - walk up to the card-like ancestor;
  - a `MutationObserver` re-injects on virtualized recycling, never twice per token;
  - an `IntersectionObserver` enqueues only cards near the viewport.
- The fetch queue completed, by TDD with fake timers:
  - one queue across tabs, concurrency 3;
  - a 429 pauses the whole queue with exponential backoff (30 s → 5 min) that honours `Retry-After`;
  - a per-token `detailCache` in `storage.local` with a 30-minute lifetime, used on List pages only;
  - broken or failed responses are never cached.
- The band:
  - the headline;
  - per-m²;
  - the convertible hint chip;
  - the Divar fields row (missing fields left out);
  - every state from §5.4, including Rate-limited `دیوار محدود کرده، کمی صبر`.
- The save and Note buttons appear only as disabled placeholders until 07.
- A trimmed saved List page HTML fixture, with happy-dom tests for discovery and walk-up.

## Acceptance criteria

- On a live `rent-apartment` List page, every visible card gets a band. Scrolling far down and back neither duplicates bands nor refetches within 30 minutes.
- Fake-timer tests cover the 429 pause, the backoff, `Retry-After`, the cache lifetime and the never-cache-failures rule.
- Changing `costSettings` updates all bands live.

## Comments

- 2026-12-16: Done on branch `impl/03-list-band`.
  - Fetch queue (`src/divar/fetchQueue.ts`), built test-first with fake timers: a 429 pauses the whole queue, re-queues the throttled token first, and resumes after `max(backoff, Retry-After)`. Backoff is 30 s, doubling to 5 min, and resets after a success. Several 429s from requests already in flight count as one step. `Retry-After` is read as seconds or as an HTTP date. A 429 never reaches a card.
  - `detailCache` (`src/divar/detailCache.ts`): `local:detailCache` maps a token to `{listing, fetchedAt}`, with a 30-minute lifetime. Writes are serialised and prune expired entries. Only `ok` results are cached; broken, failed, Gone, not-rental and 429 results never are. List pages send `fetchListing` with `useCache: true`. Detail pages always refetch, but their result also refreshes the cache.
  - Pause state for cards: `local:fetchPausedUntil` (`src/divar/fetchPause.ts`). The service worker writes it and clears it on startup. While a pause is on, it pings `runtime.getPlatformInfo` every 20 s so Chrome does not stop the worker and drop queued requests.
  - Discovery (`src/divar/listCards.ts`): `a[href^="/v/"]` links. The card is the hinted `article` / `.kt-post-card` when it holds only that Listing. Otherwise it is the highest ancestor that holds no other Listing, and never the link itself. `createBandTracker` keeps one band per token. A recycled card (new href) drops its old band and gets a new one. A token that moves to a fresh card takes its band along without a remount. A band Divar removed is re-attached, and a duplicate card for the same token gets no second band. happy-dom tests run against `tests/fixtures/divar/list-page.html`, a trimmed live List page.
  - Near-viewport fetch: one `IntersectionObserver` per scroll root, with `rootMargin: 100% 0px`. Divar scrolls an inner column (`div.content-…`, `overflow-y: auto`), which clips cards, so the root is that column (`scrollParent`), not the viewport.
  - Band: `src/ui/ListBand.svelte` plus the pure `src/ui/bandView.ts`. Line 1 has the headline, `/ م²` and the `با تبدیل: X` chip, whose rule comes from `compareConvertible`. Line 2 is the fields row (area, rooms, year built, floor, elevator ✓/✗, parking ✓/✗), with missing fields left out. The band shows every state from §5.4 except the ones that need the sheet (07/08): Loading, Rate-limited, Fetch failed with retry, Gone, Broken and Price sentinel. A non-rental Listing gets no band. Save and Note are disabled placeholders. `sentinelReason` was extracted from `detailView.ts` for reuse.
  - Detail double mount (asked for alongside 03): two causes were found and fixed.
    1. WXT's `mount()` runs `onMount` again without removing the app already in the shadow root. When Divar re-rendered the price group and detached our host, the tracker mounted a second `DetailPanel` into the same host, which gives two ★ rows. `shadowUiAnchor` now moves a detached host back instead (test in `tests/anchor-tracker.test.ts`).
    2. `wxt:locationchange` comes from the Navigation API's `navigate` event, before `location` changes. The content script routed on `location.pathname`, so it was always one page behind: no panel after clicking a card, and no bands after going back. It now routes on `e.newUrl`, and List→List (filter or query changes) keeps the bands mounted.
  - Headless check on live `divar.ir/s/tehran/rent-apartment` (Chromium, extension loaded, CDP):
    - every card got exactly one band, with no duplicate tokens and no host holding two apps;
    - after scrolling the column down 9,600 px and back, there were 23 distinct fetches and 0 refetches;
    - after a reload, the bands were served from the cache with 0 fetches;
    - a `costSettings` write changed the band headline in place;
    - three rounds of list → card click → back → forward gave exactly 1 Detail host, 1 panel and at most 1 ★ each time;
    - a real Divar 429 (after about 30 rapid fetches over several runs) showed `دیوار محدود کرده، کمی صبر` on the skeletons, and `fetchPausedUntil` was set.
  - 328 tests pass; typecheck is clean.
- Unverified:
  - The service worker keepalive during a long (up to 5 min) pause; the queue recovering on its own after a live 429, which was seen but not watched to the end.
  - The bands at Divar's mobile and narrow layouts, and in the dark theme by eye. The band host is a light-DOM `div[data-alonak-band]` at the end of the card, styled for flex and grid parents.
  - Firefox.
  - Bands that are not yet near the viewport also show the Rate-limited line while a pause is on.
  - Each band's `createShadowRootUi` registers a `ctx.onInvalidated` handler that is never released (a small leak per band mounted over a long session).

# List page band

Status: ready-for-agent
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

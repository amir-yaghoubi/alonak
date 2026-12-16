# Divar broken state and drift check

Status: ready-for-agent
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

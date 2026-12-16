# Testing strategy

Type: grilling
Status: resolved
Blocked by: 12

## Question

How is v1 tested, given it is loaded unpacked by a few people? Decide what is covered by automated tests and how: the Real cost model and Convertible comparison (pure functions), Divar extraction (recorded detail-API JSON and List/Detail page HTML fixtures, and how they are refreshed when Divar changes), the Apps Script web app (a test Tracking sheet, or the script's logic separated from `SpreadsheetApp` and tested locally), the outbox and saved-state cache, and the Persian number parsing/formatting. Also decide what stays a manual checklist before sharing a build with friends.

## Comments

- 2026-12-16: The Resilience to Divar changes ticket (12) adds testable behaviour:
  - the three-tier parse (broken vs. missing) and Persian title normalisation;
  - the Divar broken state's raise and clear thresholds;
  - 429 backoff of the fetch queue;
  - the `upsert` rule that an absent key keeps its cell;
  - the anchor fallbacks.
  Fixtures should include a deliberately broken detail response.

## Answer

Resolved 2026-12-16 by grilling.

### Layers

- Vitest only, using WXT's `WxtVitest()` plugin and its in-memory `fakeBrowser`, so `storage.local` and `storage.sync` work without mocks.
- No Playwright and no E2E tests in v1. That includes runs against saved pages and against live Divar.
- Anything Vitest cannot reach is covered by the manual release checklist (below).

### What is tested, and how

- **Real cost model and Convertible comparison**:
  - Table-driven golden cases. Their expected values come from the user's Google Sheet (`research/reference-sheet.md`), adjusted where the model deliberately differs from it.
  - Property checks:
    - Real cost is linear along the Conversion range.
    - The cheapest end is ≤ the advertised split and the other end.
    - Zero Commission rates give zero Commission.
    - A flat Dollar rate scenario gives zero Deposit erosion.
- **Divar extraction**:
  - Recorded detail-API JSON in `tests/fixtures/divar/`.
  - Fixtures are written by a manual `pnpm fixtures:capture <token>…` script, which fetches live responses, trims them and strips personal data (phone, contact).
  - Fixture set:
    - a fixed-split Listing;
    - a Convertible Listing with `RENT_SLIDER`;
    - a Convertible Listing without slider data;
    - each price sentinel;
    - a Listing with optional fields missing;
    - a deliberately broken response;
    - 404 and 429 stubs.
  - Tests cover the three-tier parse, Persian title normalisation and Persian/Arabic digit parsing.
  - When Divar changes, the sample in a friend's diagnostic report becomes a new failing fixture first, and then the parser is fixed.
- **DOM anchors**: happy-dom against trimmed saved List and Detail page HTML. Tests cover:
  - Listing discovery by `a[href^="/v/"]` and the walk up to the card;
  - the Detail price-row anchor and its coarser fallback;
  - the "no Listing links after 10 s" trigger.

  Tests check where the anchor lands, not how the card looks.
- **Apps Script**:
  - The script is split into a pure core that works on a 2-D array plus a header map, and a thin `SpreadsheetApp` / `LockService` adapter.
  - Vitest tests the core:
    - header-addressed columns, with unknown columns untouched;
    - `upsert`, where an absent key keeps its cell;
    - the unsave mark (`حذف‌شده در`);
    - the one-level price-history shift;
    - `recomputeAll`;
    - schema versioning.
  - The adapter is checked only by the manual checklist, on a test Tracking sheet.
- **Extension ↔ script contract**:
  - In-process contract tests: the extension's sheet client talks through a fake transport straight into the script core, over an in-memory sheet.
  - Fake timers drive the time rules.
  - One suite covers:
    - outbox coalescing and retry (after the next successful call, and every 5 min);
    - the 5-minute saved-state cache refresh;
    - the major-version write block;
    - last write wins;
    - the Price change flag against the cached row or a pending outbox entry.
- **Fetch queue and Divar broken state**: fake timers cover:
  - 429 pause of the whole queue, with backoff that honours `Retry-After`;
  - the 30-minute detail cache;
  - the raise thresholds (3 broken tokens in 10 min, 3 other-4xx responses);
  - the clear after 5 clean parses.
- **Persian number formatting and parsing**: table tests for:
  - the toman/millions display with one decimal;
  - Persian digits;
  - parsing settings input.

### Discipline

- TDD (red-green) for the pure modules: the cost model, Convertible comparison, Divar parsing, Persian numbers, the script core, the outbox and cache, and the fetch queue.
- No numeric coverage target.

### Where checks run

- No CI in v1.
- A pre-commit hook runs typecheck and `vitest run`.
- Add GitHub Actions later if friends start contributing.

### Live drift check

A manual, opt-in `pnpm check:divar` fetches 2–3 live tokens and runs the real parser. It never runs in CI. It is the first step of the release checklist.

### Manual release checklist (`docs/release-checklist.md`), run before sharing a build

1. `pnpm check:divar`.
2. A List page and a Detail page on live Divar, in both light and dark themes.
3. A Convertible Listing.
4. Save, Note and unsave against the test Tracking sheet (this exercises the real `SpreadsheetApp` adapter).
5. Change Cost settings and confirm that `recomputeAll` updated the rows and `_meta`.
6. Go offline, save, come back online, and confirm that the outbox drains.
7. The settings page `ping`.
8. Load unpacked from a clean Chrome profile.

### Left to Spec and implementation-issue slicing

- How the script core and adapter are built into a single Apps Script file that the template sheet ships (Apps Script has no modules).
- Which slice owns the fixture-capture script, `check:divar`, the pre-commit hook and the release checklist.


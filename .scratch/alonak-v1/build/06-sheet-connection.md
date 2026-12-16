# Tracking sheet connection: script, template and ping

Status: resolved
Note: human checklist pending (agent part done; status set to resolved only to unblock 07)
Blocked by: 04
Spec: §8.1 (envelope, `ping`, `list`, schema versioning, error classes), §8.2 (shared `sheetSchema.ts`), §8.3, §8.4, §7.3, §6 (`sheetConnection`), §11 (script core, contract test harness)

## What to build

### Agent part (AFK)

- `src/shared/sheetSchema.ts`: the key ↔ Persian header map from §8.2, plus schema version `1.0`.
- `apps-script/core.ts`, by TDD on a 2-D array + header map:
  - header lookup by name;
  - create missing headers;
  - leave unknown columns untouched;
  - read the recorded price inputs back from a row;
  - `ping` and `list`;
  - the schema-version check.

  The write actions come in 07 and 08. Design the core so they slot in.
- `apps-script/adapter.ts` and `entry.ts`:
  - `openById` from script properties, `LockService`, the JSON envelope;
  - `doPost` / `doGet`;
  - the `آلونک > راه‌اندازی` menu (store the sheet ID, generate and show the secret).
- `pnpm build:script` produces `dist/apps-script/Code.gs` (esbuild, globals by assignment, a header comment with version and date).
- The extension's sheet client in the service worker:
  - a transport-agnostic `call(action, args)`;
  - error classification (misconfigured, `bad_secret`, `schema_mismatch`, retryable);
  - the contract-test harness (fake transport → script core over an in-memory sheet).
- The settings page Tracking sheet section:
  - URL and secret fields;
  - `تست اتصال`;
  - store only after `ping` succeeds;
  - every status-line variant;
  - on connect, clear `savedState` and fill it from `list`.
- `docs/setup-guide.md`: the template `/copy` link (placeholder until the human fills it in) and the deploy steps.

### Human part (HITL checklist)

1. Create the template Google Sheet:
   - first tab with the headers;
   - a hidden `_meta` tab;
   - the Summary tab formulas (cheapest, average, count excluding Removed listings, assumptions from `_meta`);
   - the frozen header row, a filter view hiding Removed rows, a colour scale on `هزینه واقعی ماهانه`.
2. Paste `Code.gs` into its script editor.
3. Make a copy as the test Tracking sheet. Run `راه‌اندازی`, deploy as a web app (Execute as Me, Anyone), and authorize through the unverified-app screen.
4. Paste the `/exec` URL and the secret into the settings page. Confirm `ping` shows "connected (schema v1.0 + title)".
5. Put the template's `/copy` link into `docs/setup-guide.md`, and record in this issue whether the copy carried the bound script.

## Acceptance criteria

- Script-core and contract tests for `ping` and `list` pass.
- The human checklist is done, and the test Tracking sheet connects.
- A wrong secret shows "wrong secret". A Google login HTML response shows "misconfigured".

## Comments

- 2026-12-16: Agent part done on branch `impl/06-sheet-connection`. Status set to resolved only to unblock 07; **the Human part checklist above is still open** (template sheet, paste `Code.gs`, deploy, live ping, `/copy` link).
  - `src/shared/sheetSchema.ts`: `SHEET_COLUMNS` (key ↔ Persian header, spec §8.2 order), `SCHEMA_VERSION` `1.0`, sentinel cell text, `✓`/`✗`, the `_meta` layout (`META_KEYS`, key in column A, value in column B), and the wire types (`SheetActions`, `Envelope`, `RowSummary`, `PingData`, `ListData`). Header wording is unchanged from the spec.
  - `apps-script/core.ts` (TDD, `tests/script-core.test.ts`): `SheetTable` over the 2-D array (lookup by trimmed header name; missing headers appended after the last used column, never over an unheaded data column; edits written back as contiguous runs per row, so renter cells and formulas between our columns are never rewritten), `readPrice` / `rowSummary` / `readMeta` / `metaRows`, and `handleRequest` (JSON, secret, schema major, action; every action runs under the lock and creates missing headers first). `ACTIONS` holds `ping` and `list`; 07/08 add handlers there.
  - Secret not yet set up answers `bad_secret`. A missing `schemaVersion` is `bad_request`. `schema_mismatch` carries `scriptVersion`. `doGet` returns a JSON health check (`{app, schemaVersion}`), no data.
  - `apps-script/adapter.ts` + `entry.ts`: `openById` from the `ALONAK_SHEET_ID` script property, `ALONAK_SECRET`, `LockService` (20 s wait), `ContentService` JSON. `راه‌اندازی` keeps an existing secret unless the renter answers YES to "make a new one". Hand-written Apps Script types in `apps-script/gas.ts` (no `@types/google-apps-script`, so its globals stay out of the extension).
  - `pnpm build:script` (`scripts/build-script.ts`, esbuild IIFE, ES2019) writes `dist/apps-script/Code.gs` with the header comment, empty top-level stubs for `doPost` / `doGet` / `onOpen` / `alonakSetup` (so the editor and the menu see them), and the bundle assigning the real ones onto `globalThis`. `tests/script-build.test.ts` runs the built file in a `vm` with fake Apps Script services: setup, menu, ping and list over `doPost`.
  - `src/sheet/client.ts`: `createSheetClient(transport).call(connection, action, args)`, `classifyResponse` (non-JSON or non-envelope = misconfigured; HTTP 429 = retryable quota; 5xx = retryable http; `internal` = retryable; `bad_request` non-retryable), `fetchTransport()` (POST text/plain, redirects followed, 30 s timeout). A `ping` reporting another major is a mismatch even if the script did not check.
  - `src/sheet/connection.ts`: `validateExecUrl`, `connectSheet` (ping; on success store `sheetConnection`, clear `savedState`, reload it from `list`; a failed `list` leaves it connected with an empty cache), `checkStoredConnection`, `statusLine` for every variant. Messages `connectSheet` / `checkSheetConnection` in the service worker.
  - Storage: `sync:sheetConnection` (`SheetConnection | null`) and `local:savedState` (`{fetchedAt, rows by token}`), both versioned with an empty migrations map.
  - Settings section: URL (validated), secret (password + reveal), `تست اتصال`, status line, rows-read note; on open it pings the stored connection. DOM tests through the contract harness cover connected, wrong secret, login HTML = misconfigured, schema mismatch with link, unreachable.
  - `docs/setup-guide.md` (Persian, for renters): copy, `راه‌اندازی`, deploy (Execute as Me, Anyone), connect, error table, script update via "New version", and maintainer notes for the template (`_meta` layout, Summary formulas).
- Not done here, on purpose:
  - The stale-sheet `recomputeAll` on connect (spec §7.3) is left to 08; the hook point is marked in `connectSheet`.
- Unverified (needs the Human part):
  - That Apps Script picks up the globals from the stubs-plus-assignment pattern, runs the ES2019 bundle, and shows the menu; that `fetch` from the service worker follows the redirect to `script.googleusercontent.com`; the real login-page response shape.
  - `SETUP_GUIDE_URL` in `src/sheet/connection.ts` is a placeholder (`github.com/alonak/alonak`); point it at the published guide. `TEMPLATE_COPY_LINK` in `docs/setup-guide.md` is a placeholder.
  - The settings section was not looked at in a browser (only happy-dom tests).

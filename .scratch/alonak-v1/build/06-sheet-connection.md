# Tracking sheet connection: script, template and ping

Status: ready-for-human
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

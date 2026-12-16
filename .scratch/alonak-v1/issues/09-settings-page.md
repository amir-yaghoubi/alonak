# Settings page contents and storage

Type: grilling
Status: resolved
Blocked by: 04, 08

## Question

What does the settings page contain and how is it stored: Cost settings fields with defaults and validation, Tracking sheet connection setup, sync across the renter's browsers (`chrome.storage.sync` vs `local`), and how changed settings refresh Info cards already on screen? The Cost settings list and defaults are fixed by the Real cost model ticket; this ticket owns their validation and the display of when the dollar figures were last edited.

Inherited from the Tracking sheet integration ticket (08): the settings page holds the Apps Script `/exec` URL and the secret, a test-connection (`ping`) action that checks the schema version, and a "sheet not updated" state with a retry when the automatic `recomputeAll` after a Cost settings change fails.

## Answer

Resolved 2026-12-16 by grilling.

### Page form and storage

- A full-tab options page (`options_ui.open_in_tab`). The toolbar icon opens it, and so does the Cost settings link in the Info card's assumptions footer. There is no popup.
- Two WXT `defineItem`s in `chrome.storage.sync`:
  - `costSettings` (versioned, with migrations)
  - `sheetConnection` (`/exec` URL and secret)
- Syncing the secret is accepted: it only guards the renter's own sheet, and syncing means they never paste it twice.
- Caches (saved state, Divar detail fetches) and the recompute-failure flag live in `chrome.storage.local`.

### Cost settings form

- The form has one explicit save button (`ذخیره`), a dirty-state indicator and a discard option. There is no autosave. One save gives one recompute and one stamp.
- Validation is inline under each field, and any invalid field blocks save. The bounds are sanity checks, not opinions:
  - Lease term T: an integer from 1 to 36.
  - Dollar rate now / in 6 months / in 12 months: an integer amount of toman from 10,000 to 100,000,000. There is no ordering rule between them.
  - Deposit commission rate: 0% to 5%, in steps of 0.01.
  - Rent commission rate: 0% to 100% of one Monthly rent.
  - VAT on Commission: 0% to 30%.
- Number input:
  - Fields accept Persian, Arabic-Indic and Latin digits, and strip the `,` and `٬` separators.
  - On blur, a field is reformatted to Persian digits with thousands grouping.
  - Dollar rates are entered in full toman, with a live hint such as "= ۲۹۳ هزار تومان".
- A hint under the Commission fields says that setting both rates to zero covers Listings with no agent. There is no global Commission toggle. A per-Listing switch is left to the Save / Note interaction flow ticket.
- A reset-to-defaults button (`بازگشت به پیش‌فرض`) asks for confirmation. It also resets the dollar fields to the hardcoded defaults and sets the stamp to the date of those defaults, so stale figures show straight away.

### "Last edited" stamp

- Only a change to one of the three dollar rates bumps the stamp. Other Cost settings changes do not.
- It shows as relative time plus the absolute Jalali date.
- After 30 days the stamp turns amber, both on the settings page and in the Info card's assumptions footer. Nothing more intrusive is shown.

### Live refresh

Content scripts `watch` the `costSettings` item. After a save, every Info card already on screen recomputes in place without a page reload. The Divar detail cache is not affected.

### Tracking sheet connection section

- Fields:
  - The `/exec` URL, validated against `https://script.google.com/macros/s/…/exec`.
  - The secret, as a password field with a reveal toggle.
- A setup-guide link sits next to the fields: the template `/copy` link plus the deploy steps.
- The test-connection button (`تست اتصال`) runs `ping`. The connection has its own save, which stores it only after `ping` succeeds, so a broken URL is never stored.
- The status line shows one of:
  - not configured
  - connected (schema vX.Y, plus the sheet title if `ping` returns it)
  - misconfigured (the response is not JSON)
  - wrong secret
  - schema major mismatch, with a link to the new script
  - unreachable (network error)
- Switching to a different sheet migrates nothing, because the extension holds no rows of its own. On a successful connection, the extension clears the saved-state cache in `local` and reloads it from the new sheet's `list`.

### Recompute after a Cost settings change

- With no sheet connected, `recomputeAll` is skipped silently.
- When a connection succeeds, the extension compares the `_meta` Cost settings snapshot returned by `ping` with the current Cost settings. If they differ, it runs `recomputeAll` straight away. **This extends the `ping` contract from the Tracking sheet integration ticket: `ping` must return the `_meta` snapshot (and the sheet title) along with the schema version.**
- When `recomputeAll` fails:
  - The extension stores `{failedAt, error}` in `local`.
  - The settings page shows a "sheet not updated" banner with a retry button (`تلاش دوباره`).
  - The toolbar icon shows a badge.
  - The extension retries once, automatically, after the next successful sheet call (any `upsert` or `ping`), and clears the flag on success.

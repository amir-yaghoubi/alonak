# Tracking sheet integration and row schema

Type: grilling
Status: resolved
Blocked by: 02, 04, 05

## Question

Which Sheets integration approach do we use (from the research), and what is the Tracking sheet's row schema: key (Listing token), Listing fields, computed Real cost figures (and the Cost settings snapshot they were computed with), Note, saved-at timestamps? Does the extension create/format the sheet (headers, summary formulas like cheapest Listing) or does the renter start from a template? How is saved state read back to show on Info cards?

The schema must include the Convertible columns from the Convertible what-if ticket (05): Convertible flag, Conversion rate, and the cheapest end's Deposit, Monthly rent and Real cost.

## Answer

Resolved 2026-12-16 by grilling.

### Integration approach

- An Apps Script web app bound to each renter's Tracking sheet. It runs as the owner, allows anonymous access and is protected by a shared secret. See [research/sheets-write-options.md](../research/sheets-write-options.md).
- All calls go through the service worker, with `host_permissions` for `script.google.com` and `script.googleusercontent.com`.
- The script returns a JSON envelope `{ok, data|error}`. The extension treats a non-JSON response as "deployment misconfigured".
- Writes run under `LockService`. The script opens the sheet with `openById`.
- Script actions: `ping` (returns the schema version), `list`, `upsert` (by Listing token) and `recomputeAll` (a batch update of the cost columns).
- Fallback, if friends find the deploy step too hard: `chrome.identity` `getAuthToken` with the `drive.file` scope, and the extension creates the sheet (Chrome-only).

### Provisioning and setup

1. The renter copies a **template sheet** through a `/copy` link. The script is already attached.
2. The template ships a frozen header row, a filter, a colour scale on Real monthly cost, and a **Summary** tab built from plain formulas (cheapest, average, count, and the assumptions read from `_meta`). The script never writes to the Summary tab.
3. The script also creates any missing headers on first call, so a blank sheet works too.
4. The custom menu `آلونک > راه‌اندازی`, run from the sheet, stores the sheet ID and a generated random secret as script properties, then shows the secret.
5. The renter deploys the web app and pastes the `/exec` URL and the secret into the extension settings.
6. A test-connection call (`ping`) checks the schema version.

### Row schema (one row per Saved listing, keyed by Listing token)

1. Listing token
2. Link: `HYPERLINK` to the Detail page, labelled with the Listing's title
3. Neighbourhood
4. Deposit, Monthly rent (the advertised split)
5. Area, rooms, year built, floor, elevator, parking
6. Real monthly cost, Real cost over T, Real rent, Commission, Deposit erosion, Real monthly cost per m²
7. Convertible flag, Conversion rate, low-Deposit end (Deposit, Monthly rent), high-Deposit end (Deposit, Monthly rent), cheapest end's Real monthly cost
8. Note
9. Saved at, updated at

Headers are in Persian.

Rules:

- Toman amounts are stored as full numbers, and a number format displays them in millions.
- There is no dollar column, because it is Real monthly cost / r0.
- Columns are addressed by **header name**, never by position. The renter may add and reorder their own columns, and the script never touches unknown columns.
- A price sentinel (`توافقی` / `نامشخص` / `معاوضه`) is saved as text in the Deposit/rent cells, with the cost cells left empty.
- A Convertible Listing with no slider data leaves the range columns empty.

### Computed figures always match the current Cost settings

- The sheet stores the inputs: the advertised split and both range ends.
- When Cost settings are saved, the extension recomputes every Saved listing after a short delay and pushes one `recomputeAll`. If that fails, the settings page shows "sheet not updated" with a retry.
- A hidden `_meta` tab, written only by the script, holds the schema version, a snapshot of the Cost settings (T, r0/r6/r12, Commission rates, VAT) and the last recompute time.
- Rows carry no per-row settings snapshot.

### Listing field refresh

Any write by the renter (save, re-save, Note edit) refreshes the row's Listing fields from the current Divar data and recomputes its figures. Viewing a Listing never writes.

### Schema versioning

- The script reports `major.minor`.
- A minor difference is accepted, because columns are addressed by header.
- A major mismatch blocks writes and shows "update the sheet script" with a link to the new code. Cached saved state still shows.

### Read-back

`list` returns the token, the Note and updated-at for each row, which is enough for the List band's `✎` line and the Detail panel's Note preview. Caching and freshness belong to the Save / Note interaction flow ticket.

### Left to other tickets

- Whether unsaving deletes the row or marks it, and therefore whether a status column is needed: the Save / Note interaction flow ticket.
- The settings fields for the URL and secret, the test-connection UI and the recompute-failure display: the Settings page contents and storage ticket.

## Comments

- 2026-12-16: The Settings page contents and storage ticket (09) extends `ping`: it now returns the `_meta` Cost settings snapshot and the sheet title along with the schema version, so a newly connected sheet can be recomputed when its figures are stale.
- 2026-12-16: The Save / Note interaction flow ticket (10) extends the schema (minor bump): a `حذف‌شده در` column marks a Removed listing instead of deleting the row; the script gains an unsave write (no-op success when the token has no row); `list` also returns `removedAt`; `recomputeAll` includes Removed rows; the template's filter and Summary formulas exclude them.
- 2026-12-16: The Price changed since saved ticket (11) extends the schema (minor bump): `list` also returns each row's recorded price inputs (split, range ends, Convertible flag, sentinel); new columns `ودیعه قبلی` / `اجاره قبلی` / `تغییر قیمت در`, filled by the script on any `upsert` that changes the split or sentinel.
- 2026-12-16: The Resilience to Divar changes ticket (12) changes the `upsert` contract: a Listing field whose key is absent leaves its cell untouched. A Divar parse gap never clears a recorded value.

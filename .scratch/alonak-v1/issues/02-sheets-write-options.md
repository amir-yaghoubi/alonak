# Google Sheets: how a personal extension writes and reads Saved listings

Type: research
Status: resolved
Blocked by: —

## Question

For an unpacked MV3 extension used by a handful of people, compare the ways to append/update/read rows in the renter's own Google Sheet:

- (a) `chrome.identity` OAuth + Sheets API: Google Cloud project setup, unverified-app limits (test users cap, scope warnings), token refresh, behaviour with unpacked extension IDs.
- (b) Apps Script web app bound to the sheet, URL pasted into settings: deploy steps, auth ("anyone" access + shared secret), CORS / fetch from extension service worker, quotas, latency, read-back support.
- Any other viable option.

For each: setup steps for a non-technical friend, ability to read back Saved listings (to show saved state on Info cards), update an existing row by Listing token, failure modes.

Write findings to `.scratch/alonak-v1/research/sheets-write-options.md`.

## Answer

Recommended for this audience: Apps Script web app bound to each renter's Tracking sheet (Execute as me, access Anyone, shared secret), called from the service worker; upsert-by-token and list-saved done in the script; open sheet by ID (getActiveSpreadsheet unavailable in web-app context). Fallback upgrade: chrome.identity getAuthToken + drive.file scope, extension-created sheet, Chrome-only.

Findings: [research/sheets-write-options.md](../research/sheets-write-options.md)

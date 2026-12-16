# Research: how the extension writes and reads Saved listings in the Tracking sheet

Resolves `issues/02-sheets-write-options.md`. Researched 2026-12-16 against developer.chrome.com, developers.google.com and support.google.com (Google Cloud help), plus one Microsoft Learn page. A claim marked **[unverified]** has no primary source behind it; it comes from community reports or from reasoning.

Audience: an unpacked MV3 extension used by the author and a few non-technical friends. Each friend has their own Tracking sheet, and rows are keyed by Listing token.

---

## Option A: `chrome.identity` OAuth + Google Sheets API v4

### How it works

The service worker gets an OAuth access token and calls `https://sheets.googleapis.com/v4/spreadsheets/{id}/values/...` with `Authorization: Bearer <token>`.

There are two ways to get a token:

| | `identity.getAuthToken` | `identity.launchWebAuthFlow` |
|---|---|---|
| Source of client ID and scopes | The manifest `oauth2` section ("Gets an OAuth2 access token using the client ID and scopes specified in the `oauth2` section of manifest.json") [1] | Any OAuth URL you build. Redirect URL is `https://<app-id>.chromiumapp.org/*` [1] |
| Account | Tied to Chrome sign-in: it "may require the user to sign-in to Chrome". Defaults to "the Sync account if there is one, or otherwise the first Google web account" [1] | Whatever Google account the user picks in the popup |
| Token refresh | Chrome does it: "The Identity API caches access tokens in memory… The token cache automatically handles expiration." [1] | You do it yourself. The token-only (implicit) flow returns `access_token` + `expires_in` (examples show 3600 s) [7]. Google labels that flow "legacy support". Silent renewal would use `interactive:false` + `prompt=none` [1][7] **[reasoned, untested]** |
| Browsers | Chrome. Microsoft lists `identity.getAuthToken` as **unsupported in Edge** and points to `launchWebAuthFlow` [11]. Brave and other Chromium forks are reported not to support Google sign-in for it **[unverified]** | Any Chromium browser with the identity API |
| OAuth client type in Cloud Console | "Chrome Extension", with the extension ID as Item ID [2] | "Web application", with the chromiumapp.org redirect URI **[reasoned]** |

### A stable extension ID is mandatory

The OAuth client is bound to the extension ID. An unpacked extension's ID is derived from its path unless the manifest has a `"key"`. The documented way to get one is to upload a zip to the Chrome Web Store Developer Dashboard **without publishing**, copy the public key from the Package tab, flatten it to one line, and put it in `manifest.json` `"key"` [2][3]. That needs a developer account (one-time registration fee **[unverified amount]**). Generating the key pair locally with openssl is common practice, but the Chrome docs don't describe it **[unverified]**. Every friend loading the same folder (same `key`) gets the same ID.

### Cloud project and consent screen

1. Create a Google Cloud project, enable the Sheets API, and configure the OAuth consent screen.
2. Create an OAuth client (see the table above for which type).
3. Choose a scope:
   - `spreadsheets` is **Sensitive** ("See, edit, create, and delete all your Google Sheets spreadsheets") [4].
   - `drive.file` is **Recommended, Non-sensitive** ("only the specific Google Drive files you use with this app") [4]. The catch: the app can only touch files it created or that the user opened with it (for example via Google Picker). The simplest pattern is for the extension to *create* the Tracking sheet on first run **[reasoned]**.
4. Publishing status:
   - **Testing.** Capped at **100 test users**, each added by email. "Authorizations by a test user will expire seven days from the time of consent" [5], and the refresh token likewise expires in 7 days unless only name, email and profile scopes are requested [6]. In practice each friend must re-consent every week. That is a real nuisance.
   - **In production, unverified.** Any Google user can authorize, but a sensitive scope shows the "Unverified apps" screen. There is a cap of "100 new users in total, after the app presents the unverified app screen", lifetime, and it cannot be reset [5]. That cap is fine for a few friends. With `drive.file` only (non-sensitive), the unverified screen should not appear [4][5] **[reasoned]**.
5. Separate limit: 100 refresh tokens per Google Account per client; the oldest is silently revoked [6]. This is irrelevant at this scale.

### Sheets API capabilities

- Read: `values.get` / `batchGet`. Append: `values.append` ("finds a table" and writes to its next row; use `insertDataOption=INSERT_ROWS`). Update: `values.update` / `batchUpdate` [8].
- **There is no lookup by value.** To update the row for a Listing token, read the token column, find the row index locally, then `values.update` that A1 range [8]. Reading the whole token column is also how the Info cards get saved state.
- Quotas: 60 read and 60 write requests per minute per user per project, 300 per project, no cost [9]. That is ample if reads are cached.

### Failure modes

- A 401 from an expired or revoked token. With getAuthToken, call `removeCachedAuthToken` and retry [1].
- The weekly re-consent in Testing mode.
- Using Edge or Brave with getAuthToken.
- A key or ID mismatch that breaks the OAuth client.
- The friend deleting or renaming the sheet or tab.
- A race between two tabs appending the same token. Mitigation: read first, then append.

### Setup for a non-technical friend

- **With the author's shared Cloud project:** load the unpacked folder, click "Connect Google", click through the consent (plus the unverified warning if using `spreadsheets`), and paste the Sheet URL (or let the extension create the sheet). The friend does nothing in Cloud Console. The author does it all once.
- **Without a shared project:** each friend would need their own Cloud project. That is not realistic.

---

## Option B: Apps Script web app bound to the friend's sheet

### How it works

The friend's Tracking sheet holds a bound script with `doGet(e)` / `doPost(e)`. The parameters arrive in `e.parameter` / `e.postData.contents` [10]. The script returns JSON via `ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON)` [10]. The extension stores the `/exec` URL and a shared secret in its settings.

### Deploy steps (the friend does these)

1. Open the Tracking sheet, go to Extensions > Apps Script, and paste the provided code (or use a template sheet that already contains it). Copying a sheet is widely reported to copy its bound script, but the bound-script doc only states this explicitly for view-only collaborators [12] **[partly unverified]**.
2. Deploy > New deployment > Web app [10]. Set **Execute as: Me** (`USER_DEPLOYING`) and **Who has access: Anyone**. In the manifest these are `ANYONE_ANONYMOUS` ("Any user, even if not logged in") and `ANYONE` ("Any logged-in user") [13]. Use anonymous access: the service worker's fetch would not reliably carry Google login **[reasoned]**.
3. Authorize the script. On a Gmail account the owner themselves sees the unverified-app screen ("users outside your domain see an unverified app screen"; the table shows Gmail-to-same-Gmail takes the unverified flow) [14]. They click Advanced and continue. This is a one-time, scary-looking step.
4. Copy the `/exec` URL into the extension settings. To change the code later without changing the URL: Manage deployments > Edit > New version [15].

### Important gotchas

- **`getActiveSpreadsheet()` is not available when a bound script runs as a web app** [12]. Use `SpreadsheetApp.openById(<id>)`, with the ID stored in a script property or a constant.
- **Redirects.** "Content returned by the Content service is redirected to a one-time URL at `script.googleusercontent.com`", so the client must follow redirects [16]. `fetch` follows them by default. On a 302 after a POST, fetch re-issues a GET to the redirect target. That is fine, because `doPost` has already run and the target just serves its output **[reasoned from the Fetch spec]**.
- **CORS.** Extension service workers "can talk to remote servers outside of its origin, as long as the extension requests host permissions" [17]. Add `host_permissions: ["https://script.google.com/*", "https://script.googleusercontent.com/*"]`. Content scripts stay bound by the same-origin policy even with host permissions [17], so route all calls through the service worker.
- **Auth is just the secret.** The documented event fields don't include request headers [10], so the secret has to travel in the query string or the JSON body. Compare it in the script and return an error if it doesn't match. Anyone holding URL + secret can read and write that sheet. That is acceptable for a personal Tracking sheet.
- **No HTTP status control.** Return `{ok:false,error}` in the body and have the extension check it **[unverified that status codes can't be set; ContentService docs show only text output]**.
- **Concurrency.** Wrap upsert logic in `LockService.getScriptLock()` **[reasoned; standard Apps Script service]**.

### Capabilities

- Read: `doGet?action=list` returns `[{token, note, ...}]` or just the token list, which feeds Info card saved state.
- Upsert by token: the script uses `TextFinder` or a column scan, then `setValues` on that row or `appendRow`. The keyed logic lives server-side, so the extension makes one call per operation.

### Quotas and latency

- Consumer accounts: 30 simultaneous executions per user, 1,000 per script, 6 minutes max per run [18]. That is plenty.
- Latency: there is no official figure. Cold starts plus the redirect typically cost about 1–3 s per call **[unverified, community experience]**. Cache the token list in `chrome.storage` and refresh it in the background rather than on every Info card render.

### Failure modes

- The friend redeploys as a new deployment, which changes the URL.
- The friend forgets Execute as Me or Anyone access; the response is then an HTML login page instead of JSON, so detect a non-JSON response.
- Authorization was revoked.
- The script hits a quota or timeout.
- Leaked URL + secret.
- Slow first call.

---

## Other options considered

| Option | Verdict |
|---|---|
| Google Form linked to the sheet, POSTing to `formResponse` | Append-only. There is no read-back and no update by token, so it fails the requirements. |
| "Publish to web" CSV for reads + something else for writes | It makes the sheet public. No. |
| Apps Script **API executable** (`scripts.run`) | Still needs OAuth, so it combines Option A's setup with Option B's. No benefit. |
| Service account key embedded in the extension | Each friend would have to share their sheet with the service account, and the private key would ship in plain files. No. |
| Local storage only + CSV export | No Google setup at all, but it fails "my own Google Sheet". Worth keeping as an offline cache in any case. |

---

## Comparison

| Criterion | A1: getAuthToken + Sheets API | A2: launchWebAuthFlow + Sheets API | B: Apps Script web app |
|---|---|---|---|
| Author one-time setup | Cloud project, consent screen, Chrome Extension client, `key` via Dev Dashboard | Same, but a Web client + redirect URI | Write the script + a template sheet |
| Friend setup | Load extension, consent click-through, paste or create sheet | Same; re-login when the token expires (~1 h) unless silent refresh works | Copy template sheet, deploy web app, click through the unverified warning, paste URL + secret (about 6 steps, one scary screen) |
| Browsers | Chrome only (not Edge [11]; Brave doubtful) | Any Chromium | Any Chromium |
| Testing mode | 100 test users; **re-consent every 7 days** [5][6] | Same | N/A |
| Production unverified | Warning + 100-user lifetime cap with `spreadsheets`; likely no warning with `drive.file` [4][5] | Same | Unverified screen per owner, once [14] |
| Read back saved state | Yes, `values.get` on the token column | Yes | Yes, custom `list` action |
| Update row by Listing token | Client-side lookup, then `values.update` [8] | Same | Server-side in one call |
| Latency | Low (a direct REST call) | Low | Higher (script start + redirect) **[unverified]** |
| Quotas | 60 r/w per min per user [9] | Same | 30 concurrent per user, 6 min per run [18] |
| Security | Scoped OAuth token, revocable in Google Account | Same | Bearer secret in the URL or body; anonymous endpoint |
| Moving parts the author maintains | Cloud project, consent screen, key | Same, plus refresh logic | Script code, but each friend's deployment must be updated by hand |

---

## Recommendation

**Use Option B (Apps Script web app) for v1. Keep Option A as a later upgrade.**

Reasons, for this audience (author + a few friends, unpacked, no Web Store):

1. **No Google Cloud project, consent screen, test-user list, or extension `key` ceremony.** The 7-day Testing-mode expiry [5][6] alone makes A painful unless the author publishes the consent screen to production and lives with the unverified warning.
2. **Browser-agnostic.** Friends on Edge or Brave work. getAuthToken does not run on Edge [11], and launchWebAuthFlow brings its own token-refresh burden.
3. **Upsert-by-token and "list saved" live server-side,** next to the sheet, so the extension makes simple single calls that are easy to cache.
4. **Each friend's data stays in their own Google account,** behind their own secret. The author holds no credentials.

Design guidance for issue 08:

- Do all calls from the service worker, with `host_permissions` for `script.google.com` and `script.googleusercontent.com` [17].
- Use `openById` rather than `getActiveSpreadsheet` [12].
- Use anonymous access with a random secret generated by the extension and pasted into a script property.
- Return a JSON envelope `{ok, data|error}` and treat a non-JSON response as "deployment misconfigured".
- Wrap writes in `LockService`.
- Cache the saved-token set in `chrome.storage.local`.
- Ship a template sheet with the script pre-attached, plus a one-page illustrated deploy guide.

**When to switch to A:** if friends find the deploy step too hard, or if latency is unacceptable. In that case, use getAuthToken with the `drive.file` scope (non-sensitive, so no unverified screen expected [4]), have the extension create the Tracking sheet itself, and put the consent screen **In production**, not Testing, to avoid the 7-day expiry. Chrome-only.

Illustrative only (B, from the service worker):

```js
const r = await fetch(`${execUrl}?action=list&secret=${encodeURIComponent(secret)}`); // follows the 302
const body = await r.json(); // throws if HTML login page => misconfigured deployment
```

---

## Sources

1. chrome.identity API reference: https://developer.chrome.com/docs/extensions/reference/api/identity
2. OAuth 2.0: authenticate users with Google (Chrome extensions): https://developer.chrome.com/docs/extensions/how-to/integrate/oauth
3. Manifest `key`: https://developer.chrome.com/docs/extensions/reference/manifest/key
4. Sheets API scopes: https://developers.google.com/workspace/sheets/api/scopes
5. Google Cloud help, OAuth app publishing status / user cap: https://support.google.com/cloud/answer/15549945
6. Using OAuth 2.0 to access Google APIs (refresh token expiration): https://developers.google.com/identity/protocols/oauth2
7. OAuth 2.0 for client-side web apps (implicit flow): https://developers.google.com/identity/protocols/oauth2/javascript-implicit-flow
8. Sheets API, reading & writing values: https://developers.google.com/workspace/sheets/api/guides/values
9. Sheets API usage limits: https://developers.google.com/workspace/sheets/api/limits
10. Apps Script web apps: https://developers.google.com/apps-script/guides/web
11. Microsoft Edge, supported extension APIs (getAuthToken unsupported): https://learn.microsoft.com/microsoft-edge/extensions-chromium/developer-guide/api-support
12. Apps Script container-bound scripts: https://developers.google.com/apps-script/guides/bound
13. Apps Script manifest, webapp `access` / `executeAs`: https://developers.google.com/apps-script/manifest/web-app-api-executable
14. Apps Script client verification: https://developers.google.com/apps-script/guides/client-verification
15. Apps Script deployments: https://developers.google.com/apps-script/concepts/deployments
16. Apps Script Content service: https://developers.google.com/apps-script/guides/content
17. Chrome extensions, cross-origin network requests: https://developer.chrome.com/docs/extensions/develop/concepts/network-requests
18. Apps Script quotas: https://developers.google.com/apps-script/guides/services/quotas

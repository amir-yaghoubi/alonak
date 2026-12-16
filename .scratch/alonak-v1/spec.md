# Alonak v1: build spec

Status: ready to build (2026-12-16)

This spec is the self-contained build document for Alonak v1. It gathers the answers of the wayfinder tickets under `issues/` (01–15), with every later amendment from their comments folded in. Each section names its source tickets. Those tickets record *why* a decision was made; this spec says *what* to build. Where they disagree, this spec wins, and the disagreement is a bug to report.

Domain language comes from [`/CONTEXT.md`](../../CONTEXT.md). Every term in **bold capitals** below (Listing, Info card, Real cost, Saved listing...) is used exactly as defined there. The glossary is not repeated here.

The build is sliced into implementation issues under [`build/`](build/). The [Implementation issues](#16-implementation-issues) section lists them.

---

## 1. Product in one paragraph

Alonak is a Chromium MV3 extension that augments Divar `rent-apartment` pages. On every List page it adds a compact Info card band to each Listing's card. On every rental-apartment Detail page it adds a full Info card panel. Both show the Listing's inflation-aware Real monthly cost, computed from the renter's Cost settings. The renter can save a Listing, with a Note, into their own Tracking sheet (a Google Sheet behind an Apps Script web app). A full-tab settings page holds the Cost settings, the Tracking sheet connection and the Divar status.

Audience: the author plus a few friends, who load it unpacked. UI is Persian, RTL, Persian digits.

## 2. Stack and project layout

Sources: Extension tooling for MV3 + Svelte with injected cards (03); Testing strategy (13); Spec and implementation-issue slicing (15).

- **WXT 0.21.x** with **`@wxt-dev/module-svelte`** (Svelte 5), TypeScript, pnpm.
- Svelte options go through `svelte: { vite: {...} }` in `wxt.config.ts`, because the module passes `configFile: false`.
- Info cards are mounted with `createShadowRootUi` (`cssInjectionMode: 'ui'`, `position: 'inline'`) plus `autoMount`. SPA navigation is followed with `wxt:locationchange`.
- Card CSS: `dir="rtl"` on the card root, logical properties, px not rem. Vazirmatn is shipped in `public/` as a web-accessible `@font-face`.
- Storage through `@wxt-dev/storage` (`defineItem`).
- Vitest with `WxtVitest()` and `fakeBrowser`; happy-dom for DOM tests.

Proposed layout (module names are guidance; the boundaries are the decision):

```
entrypoints/
  divar.content/        content script on https://divar.ir/*: page detection, anchors, card mounting
  background.ts         service worker: Divar fetch queue, sheet client, outbox, alarms, badge
  options/              full-tab settings page (Svelte)
src/
  cost/                 cost model + Convertible comparison (pure)
  divar/                parseListing, title normalisation (pure); fetch queue + detail cache; broken state
  format/               Persian digits, millions formatting, input parsing (pure)
  sheet/                sheet client (transport-agnostic), saved-state cache, outbox, price change, comparison
  settings/             storage items, defaults, validation, migrations
  shared/sheetSchema.ts column keys ↔ Persian headers, schema version: imported by both the extension and the script
  ui/                   Svelte components: ListBand, DetailPanel, NoteEditor
apps-script/
  core.ts               pure: works on a 2-D array + header map
  adapter.ts            SpreadsheetApp / LockService / PropertiesService / ContentService, menu
  entry.ts              global doGet / doPost / onOpen / setup
scripts/
  fixtures-capture.ts   pnpm fixtures:capture <token>…
  check-divar.ts        pnpm check:divar
  build-script.ts       pnpm build:script
tests/fixtures/divar/   recorded detail-API JSON, plus trimmed List and Detail page HTML
docs/release-checklist.md
docs/setup-guide.md     renter's setup guide (template /copy link + deploy steps)
```

Message passing: content scripts never call Divar's API or the sheet directly. They send typed messages to the service worker (`fetchListing`, `save`, `unsave`, `saveNote`, `refreshSaved`...) and `watch` storage items for state changes (Cost settings, saved-state cache, outbox, broken state).

## 3. Cost model

Sources: Real cost model (04); Convertible Listings what-if (05).

### 3.1 Cost settings and defaults

| Setting | Default | Allowed |
|---|---|---|
| Lease term T | 12 months | integer 1–36 |
| Dollar rate now r0 | 293,000 toman | integer 10,000–100,000,000 |
| Dollar rate in 6 months r6 | 450,000 toman | same |
| Dollar rate in 12 months r12 | 600,000 toman | same |
| Deposit commission rate | 0.5% of Deposit | 0%–5%, step 0.01 |
| Rent commission rate | 25% of one Monthly rent | 0%–100% |
| VAT on Commission | 10% | 0%–30% |

- No ordering rule between the dollar rates. They may fall.
- The Dollar rate scenario is the **only** inflation source. There is no inflation-% setting.
- Defaults are hardcoded, with a `defaultsDate` (the date the default dollar figures were set) used by reset-to-defaults.

### 3.2 Dollar rate for month m (piecewise geometric)

- 0 ≤ m ≤ 6: `rate(m) = r0 × (r6/r0)^(m/6)`
- m > 6: `rate(m) = r6 × (r12/r6)^((m−6)/6)`. Past 12 months this keeps the 6→12 monthly growth.

### 3.3 Formulas

D = Deposit, R = Monthly rent, both in toman. All results are in Today's toman.

- Real rent = `Σ_{k=0}^{T−1} R × r0 / rate(k)`. Rent is paid at the start of each month.
- Commission = `(D × depositCommissionRate + R × rentCommissionRate) × (1 + VAT)`. It is paid at month 0 and not deflated. It is **always charged**; there is no per-Listing switch.
- Deposit erosion = `D × (1 − r0 / rate(T))`. The Deposit is returned at month T.
- Real cost = Real rent + Commission + Deposit erosion.

Outputs:

1. Real monthly cost = Real cost / T (the headline)
2. Real cost over T
3. Breakdown: Real rent, Commission, Deposit erosion
4. Real monthly cost in today's dollars = Real monthly cost / r0
5. Real monthly cost per m² = Real monthly cost / area (only when area is known)

Golden case (defaults, T = 12): D = 700M, R = 45M gives Real rent 384.0M + Commission 16.2M + Deposit erosion 358.2M = Real cost 758.3M, i.e. Real monthly cost 63.2M (≈ $216).

### 3.4 Convertible comparison

- A Convertible Listing has an advertised split and a Conversion range with two ends (from `RENT_SLIDER`, §4.3).
- Real cost is linear in D and R, and the range is a line, so **the cheapest split is always one of the two ends**. The card evaluates three points: the advertised split, the low-Deposit end and the high-Deposit end. It marks the cheapest. There is no slider and no custom split.
- Conversion rate = `(rent_t − rent_v) / (credit_v − credit_t)`, in % per month. It is the slope between the advertised split (v) and the other end (t).
- Break-even rate = `costPerTomanOfDeposit / costPerTomanOfMonthlyRent`, where:
  - cost per toman of Deposit = `(1 − r0/rate(T)) + depositCommissionRate × (1 + VAT)`
  - cost per toman of Monthly rent = `Σ_{k=0}^{T−1} r0/rate(k) + rentCommissionRate × (1 + VAT)`

  At the defaults this is ≈ 0.517 / 8.81 ≈ **5.9% per month**.
- A Convertible Listing without slider data gets no what-if: only the advertised split is costed.
- The token 1,000-toman rent is used as-is.
- "Cheaper when converted" holds when the cheapest end's Real monthly cost is at least 1% below the advertised split's. When the ends cost the same, there is no hint.

### 3.5 Edge cases

- A price sentinel on Deposit or Monthly rent (`توافقی` −1, `معاوضه` −2, `نامشخص` −3) means no Real cost. The card shows "—" and the reason.
- `رایگان` / `رهن کامل` means rent = 0, computed normally.

### 3.6 Tests

- Table-driven golden cases from `research/reference-sheet.md`, adjusted where the model deliberately differs: rent is deflated, so the reference sheet's 914M becomes 758.3M.
- Property checks:
  - Real cost is linear along the Conversion range.
  - The cheapest end is ≤ the advertised split and ≤ the other end.
  - Zero Commission rates give zero Commission.
  - A flat Dollar rate scenario gives zero Deposit erosion.

## 4. Divar data

Sources: Divar listing data (01, `research/divar-listing-data.md`); Resilience to Divar changes (12).

### 4.1 Pages

- The content script matches `https://divar.ir/*`. It detects the page kind from `location.pathname` and re-detects on `wxt:locationchange`.
  - List page: `/s/<city>/rent-apartment…`.
  - Detail page: `/v/<slug>/<token>`. Its Info card is shown only when the parsed `category === "apartment-rent"`.
- Other Divar categories are ignored.

### 4.2 Source

- `GET https://api.divar.ir/v8/posts-v2/web/<token>` is the only data source. It is anonymous, and CORS allows divar.ir.
- Every call goes through the service worker, with `host_permissions` for `https://api.divar.ir/*`.
- The DOM is used only to find tokens and anchors, never to read values.

### 4.3 `parseListing(json) → ParsedListing | Broken`

Pure function. Fields live in the `LIST_DATA` section's widgets, matched by `widget_type` plus the normalised Persian `title`.

| Field | Source |
|---|---|
| Title | `TITLE` section `LEGEND_TITLE_ROW.data.title` (fallback `seo.web_info.title`) |
| Neighbourhood | `seo.web_info.district_persian` |
| Area | `GROUP_INFO_ROW.items[title="متراژ"].value` |
| Year built | `GROUP_INFO_ROW.items[title="ساخت"].value` |
| Rooms | `GROUP_INFO_ROW.items[title="اتاق"].value` |
| Floor | `UNEXPANDABLE_ROW[title="طبقه"].value` (`"۲ از ۴"` = floor 2 of 4) |
| Elevator, parking | `GROUP_FEATURE_ROW.items[]`: `available: true` means ✓; absent or a `… ندارد` title means ✗ |
| Deposit / Monthly rent (non-convertible) | `UNEXPANDABLE_ROW[title="ودیعه"]` / `[title="اجارهٔ ماهانه"]` (`"رایگان"` = 0) |
| Convertible | `FEATURE_ROW.title == "ودیعه و اجارهٔ این ملک قابل تبدیل است."` or a `RENT_SLIDER`; false when `ودیعه و اجاره` = `غیر قابل تبدیل` |
| Advertised split (convertible) | `RENT_SLIDER.data.credit.value` / `.rent.value` (ASCII digit strings; an absent rent means 0) |
| Other end of the Conversion range | `RENT_SLIDER.data.credit.transformed_value` / `.rent.transformed_value` |

Rules:

- **Title normalisation** before matching: strip ZWNJ and RLM; unify `ه/هٔ/ۀ`, `ی/ي` and `ک/ك`; collapse whitespace.
- **Number parsing**: accept Persian, Arabic-Indic and Latin digits; strip `,`, `٬`, RLM and the `تومان` suffix.
- **Sentinels**: `0` / `رایگان` = 0. `-1` / `توافقی`, `-2` / `معاوضه` and `-3` / `نامشخص` are price sentinels. They are numbers in `RENT_SLIDER` and text in `UNEXPANDABLE_ROW`.
- **Three tiers**:
  - **Price inputs** (the advertised split, the `RENT_SLIDER` ends, or a sentinel) are required. If none parse, the result is **Broken**.
  - Area, rooms, year built and floor are optional. An absent field is "missing", not broken. Rare shapes (`همکف`, `قبل از ۱۳۷۰`, `بدون اتاق`) are kept as display text, and their numeric value is missing.
  - Elevator and parking: absent means ✗.
- **Shape**: the result is also Broken if the response is non-JSON or has no `sections` or no `LIST_DATA`.
- `ParsedListing` keeps both Conversion range ends, so the cost model can cost all three points.

### 4.4 Fetch queue and detail cache (service worker)

- One queue for all tabs.
  - Concurrency 3.
  - De-duplicated per token.
  - List pages enqueue only cards near the viewport, using an `IntersectionObserver` with a margin of about one screen.
- **429**: the whole queue pauses. Backoff is exponential: 30 s, 60 s, … up to 5 min, and honours `Retry-After`. Cards stay in skeleton with `دیوار محدود کرده، کمی صبر` and resume on their own.
- **Network error or 5xx**: the card shows `اطلاعات بارگذاری نشد` and a `تلاش دوباره` retry link.
- **404 / 410**: the card shows `آگهی دیگر در دیوار نیست`. Save is disabled; unsave is still allowed.
- **Other 4xx**: counts as broken.
- **Cache**:
  - per token, in `storage.local`;
  - 30-minute lifetime, used on List pages only;
  - Detail pages always refetch;
  - broken or failed responses are never cached.

### 4.5 Divar broken state

- **Raised** (stored in `storage.local` as `{dependency, firstSeenAt, sampleToken, sample}`) when:
  - 3 distinct tokens parse Broken within 10 minutes (dependency "detail API");
  - 3 "other 4xx" responses come from the endpoint (dependency "detail API");
  - a `rent-apartment` List page shows no `a[href^="/v/"]` links 10 s after it settles (dependency "List page");
  - the Detail price-row anchor is not found (dependency "Detail page").
- **Cleared** on its own after the next 5 Listings parse cleanly.
- **Surface**:
  - a red `!` toolbar badge, which takes precedence over the orange badge (§9);
  - the `وضعیت دیوار` section on the settings page (§7.4).
- No telemetry and no update check.

### 4.6 DOM anchors

- **List page**:
  - Listings are found by `a[href^="/v/"]`; the token is the last path segment. `kt-post-card__action` is only a preferred hint.
  - The band is placed inside the nearest card-like ancestor, below Divar's content.
  - A `MutationObserver` re-injects when the virtualized list recycles cards, and never duplicates a band for the same token.
- **Detail page**:
  - The panel goes directly under Divar's price rows (the `kt-unexpandable-row`s for Deposit and Monthly rent, or the `RENT_SLIDER` block), before the description.
  - Fallback: the top of the main column with a small `جای‌گذاری جایگزین` marker. This also raises the broken state (dependency "Detail page"). The panel still shows.
- Avoid suffix-hashed classes. `kt-*` classes are acceptable hints.

### 4.7 Dev scripts

- `pnpm fixtures:capture <token>…`:
  - fetches live responses;
  - strips `contact` and any phone or contact data;
  - trims unneeded sections;
  - writes `tests/fixtures/divar/<name>.json`.
- `pnpm check:divar`:
  - fetches 2–3 live tokens (taken from a live `postlist/w/search` call, or passed as arguments);
  - runs `parseListing`;
  - fails on Broken.

  It is opt-in, never run by the pre-commit hook.
- Live Divar was reachable anonymously from the research agent's (non-Iranian) network, so both scripts can be run by an agent.

## 5. Info card

Sources: Info card contents (06); Info card prototype (07, primary visual reference: `prototypes/info-card/index.html?variant=A`); Save / Note flow (10); Price changed since saved (11); Resilience to Divar changes (12); Comparison against Saved listings (14).

### 5.1 Formatting (both cards)

- Computed toman figures are shown in millions with one decimal and Persian digits: `۶۳٫۲ میلیون`.
- The dollar figure is a whole number of dollars.
- Fields use Persian digits.
- Visual identity:
  - the card's own teal accent, not Divar's red;
  - Vazirmatn;
  - a small "آلونک" mark.
- Exact colours and spacing are an implementation choice. The card must be legible in Divar's light and dark themes.

### 5.2 List page band

The band sits inside Divar's list card, below its content, after a dashed rule.

1. Line 1:
   - the headline `X میلیون در ماه` (Real monthly cost);
   - `· X میلیون / م²` (hidden when area is missing);
   - the convertible hint chip `با تبدیل: X` (§3.4);
   - the Price change chip `قیمت تغییر کرده` (§8.6).
2. Line 2: the Divar fields row, in order:
   - area;
   - rooms;
   - year built;
   - floor;
   - elevator ✓/✗;
   - parking ✓/✗.

   A missing field is left out.
3. At the band's end: the save toggle (bookmark, filled when saved) and the Note button (pencil). The Note editor opens inline in the band.
4. A saved Note shows as one muted `✎ …` line under the band.

No dollar figure and no comparison line.

### 5.3 Detail page panel

One bordered panel, everything visible, in this order:

1. Headline: Real monthly cost (large). Under it: `≈ $X در ماه به دلار امروز · X میلیون / م²`.
2. Real cost over the Lease term.
3. Comparison line (§8.7), when shown.
4. Breakdown: Real rent / Commission / Deposit erosion.
5. Convertible section, for Convertible Listings with slider data:
   - a three-point table (advertised split, low-Deposit end, high-Deposit end; Deposit, Monthly rent and Real monthly cost for each), with the cheapest row marked ★;
   - the break-even line `این مالک: ۳٫۰٪ در ماه · نقطهٔ سربه‌سر شما: ۵٫۹٪`.
6. Price change block (§8.6), when flagged.
7. Save and Note:
   - the bookmark;
   - the add/edit Note button;
   - the Note preview;
   - the inline editor.
8. Assumptions footer: `T = ۱۲ ماه · دلار ۲۹۳ → ۴۵۰ → ۶۰۰ هزار · ویرایش X روز پیش`. The stamp turns amber when more than 30 days old (§7.2). A link opens Cost settings.

The panel does not repeat any Divar field.

### 5.4 States (both cards)

| State | Shows | Save / Note |
|---|---|---|
| Loading | skeleton lines | disabled |
| Rate-limited | skeleton + `دیوار محدود کرده، کمی صبر` | disabled |
| Fetch failed | `اطلاعات بارگذاری نشد` + `تلاش دوباره` | disabled |
| Gone (404/410) | `آگهی دیگر در دیوار نیست` | save disabled, unsave allowed |
| Broken | `قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید`; fields row if parsed | save and Note disabled, unsave allowed; no Price change check |
| Price sentinel | `—` + reason (e.g. `اجاره توافقی`); fields row | allowed |
| No sheet connected | normal figures | clicking shows `اول شیت را وصل کنید` → settings |
| Pending sync | figures + small syncing dot or `در انتظار همگام‌سازی` | allowed |

### 5.5 Live refresh

- Cards `watch` the `costSettings` item and recompute in place when the Cost settings change. The detail cache is not affected.
- Cards also watch the saved-state cache and the outbox.

## 6. Storage

Sources: Settings page (09); Save / Note flow (10); Resilience to Divar changes (12).

| Item | Area | Contents |
|---|---|---|
| `costSettings` | sync | §3.1 fields + `dollarEditedAt`; versioned with migrations |
| `sheetConnection` | sync | `/exec` URL, secret |
| `updateUrl` | sync | "where to get the new version" repo URL |
| `detailCache` | local | per token: parsed Listing + `fetchedAt` |
| `savedState` | local | `fetchedAt` + per token: Note, updatedAt, removedAt, recorded price inputs |
| `outbox` | local | per token: latest pending write (§8.3) |
| `recomputeFailure` | local | `{failedAt, error}` or empty |
| `divarBroken` | local | §4.5 |

## 7. Settings page

Source: Settings page contents and storage (09).

A full-tab options page (`options_ui.open_in_tab`). The toolbar icon and the Info card's Cost settings link open it. There is no popup.

### 7.1 Cost settings form

- One explicit `ذخیره` button, a dirty-state indicator and a discard option. No autosave. One save gives one recompute and one stamp.
- Validation is inline, with the bounds from §3.1. Any invalid field blocks save.
- Number input:
  - fields accept Persian, Arabic-Indic and Latin digits, and strip `,` and `٬`;
  - on blur, a field is reformatted to Persian digits with grouping;
  - dollar fields are entered in full toman, with a live hint `= ۲۹۳ هزار تومان`.
- Under the Commission fields: a hint that zeroing both rates covers Listings with no agent.
- `بازگشت به پیش‌فرض` (with confirmation) restores the defaults and sets `dollarEditedAt` to `defaultsDate`.

### 7.2 Last-edited stamp

- Only a change to r0, r6 or r12 bumps `dollarEditedAt`.
- It is shown as relative time plus the absolute Jalali date.
- After 30 days it turns amber, here and in the card footer.

### 7.3 Tracking sheet connection

- Fields:
  - the `/exec` URL, validated against `https://script.google.com/macros/s/…/exec`;
  - the secret, as a password field with a reveal toggle.
- A setup-guide link points to `docs/setup-guide.md` (template `/copy` link plus deploy steps).
- `تست اتصال` runs `ping`. The connection has its own save and is stored **only after `ping` succeeds**.
- The status line shows one of:
  - not configured;
  - connected (schema vX.Y + sheet title);
  - misconfigured (non-JSON response);
  - wrong secret;
  - schema major mismatch (+ link to the new script);
  - unreachable.
- On a successful connection:
  - clear `savedState` and reload it with `list`;
  - compare `ping`'s `_meta` Cost settings snapshot with the current Cost settings, and if they differ, run `recomputeAll` right away.
- Switching sheets migrates nothing.

### 7.4 Divar status (`وضعیت دیوار`)

- Shows the broken dependency, since when, and the sample token, or "OK".
- "Copy diagnostic report" copies:
  - the dependency;
  - the extension version;
  - Divar's `RELEASE_VERSION` (read from the page's `window.env`, or "unknown");
  - the trimmed sample response.
- A "where to get the new version" link to `updateUrl`.

### 7.5 Recompute after a Cost settings save

- With no sheet connected, it is skipped silently.
- Otherwise, after a short delay, the extension recomputes every Saved listing and Removed listing from the recorded price inputs in `savedState`, and sends one `recomputeAll`.
- On failure:
  - store `recomputeFailure`;
  - show the banner "شیت به‌روز نشد" with `تلاش دوباره`;
  - light the orange badge;
  - retry once after the next successful sheet call, and clear on success.

## 8. Tracking sheet

Sources: Google Sheets research (02); Tracking sheet integration (08) and its comments; Save / Note flow (10); Price changed since saved (11); Resilience to Divar changes (12); Comparison against Saved listings (14).

### 8.1 Apps Script web app

- The script is bound to the renter's Tracking sheet and deployed with **Execute as: Me** and **Who has access: Anyone** (anonymous).
- It opens the sheet with `SpreadsheetApp.openById(sheetId)`. The sheet ID and the secret are script properties.
- Writes run under `LockService.getScriptLock()`.
- Calls (service worker only, with `host_permissions` for `https://script.google.com/*` and `https://script.googleusercontent.com/*`):
  - `POST <exec>` with the body `{secret, action, ...args}` as JSON text (`Content-Type: text/plain`);
  - `fetch` follows the redirect to `script.googleusercontent.com`.
- Every response is the envelope `{ok: true, data}` or `{ok: false, error: {code, message}}`.
  - Error codes: `bad_secret`, `bad_request`, `schema_mismatch`, `internal`.
  - A non-JSON response means "deployment misconfigured".
- Error classes on the extension side:
  - **non-retryable**: misconfigured, `bad_secret`, schema major mismatch;
  - **retryable**: network error, HTTP 5xx, quota, `internal`.

#### Actions

| Action | Args | Data returned |
|---|---|---|
| `ping` | — | `{schemaVersion: "M.m", title, meta: {costSettings, lastRecomputeAt} \| null}` |
| `list` | — | `{rows: [{token, note, updatedAt, removedAt, price}]}`, Removed rows included |
| `upsert` | `{row}`: a key → value map (§8.2) | `{row: {token, note, updatedAt, removedAt, price}}` |
| `unsave` | `{token}` | same row summary; a no-op success when the token has no row |
| `recomputeAll` | `{costSettings, rows: [{token, figures}]}` | `{updated: n}`; writes `_meta` |

- `price` = `{deposit, rent, sentinel, convertible, lowEnd: {deposit, rent} | null, highEnd: {deposit, rent} | null}`.
  - These are the recorded price inputs. The script reads them back from the row's cells.
  - The advertised split is in the Deposit/rent cells. A sentinel is stored as text there.
- The extension sends the schema version it expects with every call. The script answers `schema_mismatch` when the **major** differs. A minor difference is accepted.

#### `upsert` semantics

- It finds the row by token, or appends one.
- It writes only the keys present in `row`. **An absent key leaves its cell untouched**, so a Divar parse gap never erases a recorded value.
- It sets `updatedAt`. It sets `savedAt` on first insert.
- It clears `removedAt`, so saving a Removed listing re-saves it.
- **Price history**: if the incoming advertised split or sentinel differs from the row's current one, the script first copies the old Deposit and Monthly rent into `ودیعه قبلی` / `اجاره قبلی` and stamps `تغییر قیمت در`. One level only; the Note is never touched by this.
- It never touches unknown columns.

#### `unsave`

Sets `removedAt` to now. The row, its Note and the renter's columns are kept.

#### `recomputeAll`

- It writes the cost columns for each listed token, including Removed rows.
- It writes `_meta` (schema version, the Cost settings snapshot: T, r0, r6, r12, Commission rates and VAT; `lastRecomputeAt`).

#### Headers

The script creates any missing header on first call, so a blank sheet works.

### 8.2 Row schema

- One row per Listing token, in the first tab.
- Columns are addressed by header **name**, never by position. The renter may add and reorder their own columns.
- The key ↔ Persian header map lives in `src/shared/sheetSchema.ts` and is shared by the extension and the script. Header wording may be polished during implementation, but only there.
- Schema version **1.0**: the minor bumps discussed in tickets 10 and 11 were all made before any release, so they are folded into 1.0.

| Key | Header | Written by | Notes |
|---|---|---|---|
| `token` | `توکن` | upsert | key |
| `title` / link | `آگهی` | upsert | `=HYPERLINK("https://divar.ir/v/<token>", "<title>")` |
| `neighbourhood` | `محله` | upsert | |
| `deposit` | `ودیعه` | upsert | advertised; full toman, or sentinel text |
| `rent` | `اجاره` | upsert | advertised; full toman, or sentinel text |
| `area` | `متراژ` | upsert | |
| `rooms` | `اتاق` | upsert | |
| `yearBuilt` | `سال ساخت` | upsert | |
| `floor` | `طبقه` | upsert | text, e.g. `۲ از ۴` |
| `elevator` | `آسانسور` | upsert | ✓/✗ |
| `parking` | `پارکینگ` | upsert | ✓/✗ |
| `realMonthly` | `هزینه واقعی ماهانه` | upsert, recomputeAll | |
| `realTotal` | `هزینه واقعی کل دوره` | upsert, recomputeAll | |
| `realRent` | `اجاره واقعی` | upsert, recomputeAll | |
| `commission` | `کمیسیون` | upsert, recomputeAll | |
| `depositErosion` | `فرسایش ودیعه` | upsert, recomputeAll | |
| `realMonthlyPerM2` | `هزینه ماهانه هر متر` | upsert, recomputeAll | |
| `convertible` | `قابل تبدیل` | upsert | ✓/✗ |
| `conversionRate` | `نرخ تبدیل` | upsert | % per month |
| `lowEndDeposit`, `lowEndRent` | `ودیعه (کم‌ودیعه)`, `اجاره (کم‌ودیعه)` | upsert | empty when there is no slider data |
| `highEndDeposit`, `highEndRent` | `ودیعه (پرودیعه)`, `اجاره (پرودیعه)` | upsert | empty when there is no slider data |
| `cheapestEndMonthly` | `هزینه ماهانه بهترین تبدیل` | upsert, recomputeAll | |
| `note` | `یادداشت` | upsert | |
| `savedAt` | `ذخیره در` | script | |
| `updatedAt` | `به‌روزرسانی در` | script | |
| `removedAt` | `حذف‌شده در` | script (unsave) | empty = saved |
| `prevDeposit`, `prevRent` | `ودیعه قبلی`, `اجاره قبلی` | script | price history |
| `priceChangedAt` | `تغییر قیمت در` | script | |

Rules:

- Toman amounts are stored as full numbers. A number format displays them in millions.
- There is no dollar column.
- For a sentinel, the cost cells are left empty.
- Rows carry no per-row settings snapshot; `_meta` holds the one snapshot.

### 8.3 Template sheet and setup

- A template sheet, shared via a `/copy` link, ships:
  - the script attached;
  - a frozen header row;
  - a filter view that hides Removed listings;
  - a colour scale on Real monthly cost;
  - a **Summary** tab of plain formulas (cheapest, average, count, excluding Removed rows; the assumptions read from `_meta`);
  - a hidden `_meta` tab.
- The script never writes to Summary.
- The custom menu `آلونک > راه‌اندازی`:
  1. stores the active sheet's ID;
  2. generates a random secret into script properties;
  3. shows the secret.
- The renter then deploys the web app (Execute as Me, Anyone) and pastes the `/exec` URL and the secret into the settings page.
- `docs/setup-guide.md` walks through this.
- Fallback, if friends find the deploy step too hard (not built in v1): `chrome.identity.getAuthToken` with `drive.file`.

### 8.4 Script build

- `apps-script/core.ts` (pure, on a 2-D array + header map), `adapter.ts` and `entry.ts` are TypeScript in the repo.
- `pnpm build:script` bundles them with esbuild into one file, `dist/apps-script/Code.gs`:
  - no module syntax;
  - the globals `doGet`, `doPost`, `onOpen` and the menu handler are exposed by assignment;
  - a header comment carries the schema version and the build date.
- No `clasp`. The maintainer pastes `Code.gs` into the template sheet's script editor (and friends into theirs on a major update).
- The release checklist confirms that the pasted script's `ping` version matches the extension's.

### 8.5 Save / Note flow

- **Writes**:
  - The save toggle writes immediately (`upsert` with every parsed key, the figures and the Note unchanged), with no debounce.
  - The Note is written only on the inline editor's Save button; saving a Note also saves the Listing, including a Removed listing.
  - An empty Note keeps the Listing saved.
  - Only the bookmark unsaves (`unsave`).
- **Optimistic UI**: the bookmark and Note preview update at once, with a syncing dot until success.
- **Outbox** (`storage.local`):
  - Retryable failures enqueue `{type: save | note | unsave, inputs}` per token, where `inputs` are the parsed Listing inputs, not figures. Only the latest entry per token is kept.
  - Figures are computed **when sent**, from the Cost settings current at that moment.
  - The outbox is retried after any successful sheet call and on a `chrome.alarms` timer every 5 min while non-empty. Entries never expire.
  - While non-empty, the card shows `در انتظار همگام‌سازی` and the orange badge is lit.
- **Non-retryable** failures revert the card and show the error with a settings link.
- **Saved-state cache**:
  - When a Divar tab loads and `savedState` is older than 5 min, cards render from the cache at once and `list` refreshes it in the background.
  - Every successful `upsert` / `unsave` response updates its token.
  - Removed rows show as not saved, and re-saving restores their Note into the preview.
- Last write wins; there are no preconditions.
- **With no sheet connected**: no local store. Save and Note prompt `اول شیت را وصل کنید`.
- Save and Note are disabled while the Listing loads, and in the Broken and Gone states (§5.4). A Listing with a price sentinel can be saved.

### 8.6 Price change

- **Compared**, in exact toman: the advertised split, both Conversion range ends, the Convertible flag, and a sentinel appearing or disappearing.
- **Baseline**: the pending outbox entry for the token, else the cached row's recorded price inputs.
- **Not flagged**: Removed listings, Broken cards, and cards without current Divar data.
- **Shown**:
  - Detail: `قیمت از زمان ذخیره تغییر کرده`, old → new Deposit and Monthly rent (and the range if it changed), the Real monthly cost delta, and the button `به‌روزرسانی در شیت`.
  - List: the chip `قیمت تغییر کرده`, with an old → new tooltip. Clicking it refreshes.
- **Refresh**: an ordinary save through §8.5. The marker clears when the cache updates.
- Nothing is written automatically. Viewing never writes.

### 8.7 Comparison against Saved listings (Detail panel only)

- **Line**:
  - `رتبه N از M ذخیره‌شده · X میلیون گران‌تر از ارزان‌ترین`;
  - when cheapest: `ارزان‌ترین از M ذخیره‌شده` + the gap to 2nd place;
  - `(با تبدیل)` when this Listing's figure is its cheapest Conversion end.
- **Figures**:
  - Computed locally from `savedState` recorded price inputs (and pending outbox inputs) with the current Cost settings.
  - Convertible Listings on both sides use their cheapest end.
  - This Listing uses current Divar data.
- **Pool**:
  - Saved listings, excluding Removed listings and those with a sentinel.
  - If this Listing is saved, it counts in M and is compared against the others.
- **Hidden when**:
  - fewer than 3 other priced Saved listings (code constant);
  - no sheet connected;
  - this Listing has a sentinel;
  - the card is Broken.
- It recomputes on Cost settings change and on a cache refresh.

## 9. Toolbar badge

| Badge | When |
|---|---|
| red `!` | Divar broken state raised (wins over orange) |
| orange | outbox non-empty, or `recomputeFailure` set |
| none | otherwise |

## 10. Manifest

- `permissions`: `storage`, `alarms`.
- `host_permissions`: `https://api.divar.ir/*`, `https://script.google.com/*`, `https://script.googleusercontent.com/*`.
- Content script on `https://divar.ir/*`.
- `options_ui.open_in_tab: true`.
- The action opens the options page.
- `web_accessible_resources`: the font files.

## 11. Testing

Source: Testing strategy (13).

- Vitest only, with `WxtVitest()` + `fakeBrowser`. No Playwright and no E2E.
- **TDD** (red-green) for the pure modules:
  - cost model;
  - Convertible comparison;
  - `parseListing`;
  - Persian numbers;
  - script core;
  - outbox and caches;
  - fetch queue;
  - broken-state counters;
  - Price change;
  - comparison.
- No coverage target.
- **Suites**:
  - cost (golden + properties, §3.6);
  - Divar parsing against `tests/fixtures/divar/`. Fixture set:
    - fixed split;
    - Convertible with `RENT_SLIDER`;
    - Convertible without slider data;
    - each sentinel (hand-edited from a real fixture when none is found live);
    - optional fields missing;
    - a broken response;
    - 404 and 429 stubs.
  - DOM anchors with happy-dom against trimmed saved List and Detail HTML:
    - discovery and walk-up;
    - the Detail anchor and fallback;
    - the 10 s no-links trigger.
  - script core (§8.1 semantics);
  - extension ↔ script contract: the sheet client through a fake transport into the script core over an in-memory sheet, with fake timers. Covers:
    - outbox coalescing and retry;
    - the 5-min cache refresh;
    - the major-version write block;
    - last write wins;
    - Price change against the cache or outbox.
  - fetch queue and broken state, with fake timers;
  - Persian formatting and input parsing tables.
- The **pre-commit hook** (husky or `simple-git-hooks`) runs typecheck and `vitest run`. No CI.
- When Divar changes, the diagnostic report's sample becomes a failing fixture first.
- **`docs/release-checklist.md`**, run before sharing a build:
  1. `pnpm check:divar`.
  2. A List page and a Detail page on live Divar, in light and dark themes.
  3. A Convertible Listing.
  4. Save, Note and unsave against the test Tracking sheet.
  5. Change Cost settings; check `recomputeAll` updated the rows and `_meta`.
  6. Offline save, then back online: the outbox drains.
  7. Settings `ping`; the script version matches.
  8. Load unpacked in a clean Chrome profile.

## 12. Out of scope (v1)

- Chrome Web Store publishing and Google OAuth verification.
- Auto-fetching the dollar rate.
- A comparison or ranking view inside the extension beyond the one Detail line.
- Non-Chromium browsers.
- Divar categories other than `rent-apartment`.
- A per-Listing "no agent" switch.
- Detecting Listings deleted or expired on Divar beyond the card's own 404/410 state.
- A local-only store of Saved listings.
- Custom splits outside a Conversion range.
- The OAuth `drive.file` fallback.
- E2E tests and CI.

## 13. Known unknowns (verify while building)

- Divar's real rate-limit threshold, and behaviour while logged in.
- Rare value shapes (`همکف`, `قبل از ۱۳۷۰`, `بدون اتاق`, sentinel rents): handled as display text or missing, as described above, until real samples appear.
- Whether Svelte 5's CSS always lands in WXT's entry CSS for the shadow root.
- Back/forward SPA navigation (only forward `pushState` was observed).
- Whether copying the template sheet always copies its bound script.

## 14. Implementation issues

See [`build/`](build/). Status uses the triage labels (`ready-for-agent` = AFK, `ready-for-human` = needs the human).

| # | Issue | Status | Blocked by |
|---|---|---|---|
| 01 | [Detail tracer: Real cost on a fixed-split Detail page](build/01-detail-tracer.md) | ready-for-agent | — |
| 02 | [Convertible Listings and price sentinels on the Detail panel](build/02-detail-convertible-sentinels.md) | ready-for-agent | 01 |
| 03 | [List page band](build/03-list-band.md) | ready-for-agent | 02 |
| 04 | [Settings page: Cost settings](build/04-settings-cost.md) | ready-for-agent | 01 |
| 05 | [Divar broken state and drift check](build/05-divar-broken-state.md) | ready-for-agent | 03, 04 |
| 06 | [Tracking sheet connection: script, template and ping](build/06-sheet-connection.md) | ready-for-human | 04 |
| 07 | [Save, unsave and Note](build/07-save-note.md) | ready-for-agent | 03, 06 |
| 08 | [Recompute the Tracking sheet on Cost settings change](build/08-recompute-all.md) | ready-for-agent | 07 |
| 09 | [Price change flag and history](build/09-price-change.md) | ready-for-agent | 07 |
| 10 | [Comparison against Saved listings](build/10-comparison-line.md) | ready-for-agent | 07 |
| 11 | [Release checklist and first full run](build/11-release-checklist.md) | ready-for-human | 05, 08, 09, 10 |

# Research: Divar listing data — where it comes from and what is available

Resolves `.scratch/alonak-v1/issues/01-divar-listing-data.md`.
Investigated 2026-12-16 from a non-Iranian network. **Nothing was geo-blocked**: `divar.ir` and `api.divar.ir` both answered anonymous requests (no cookies, no auth) with HTTP 200.
Web build observed: `RELEASE_VERSION: "the-wall-v16-34-2"` (from `window.env` in the HTML), with assets under `s100.divarcdn.com/web-assets/2026/12/`.

## TL;DR

- **Primary source: Divar's own JSON API.** Two endpoints cover everything:
  - `GET https://api.divar.ir/v8/posts-v2/web/<token>` returns the full Detail page payload, including every field we need.
  - `POST https://api.divar.ir/v8/postlist/w/search` returns a List page (one "page" per call). It carries only title, Deposit text, rent text and district, with **no area, rooms, year, floor, amenities or Convertible flag**.
- So an Info card on a **List page needs one detail call per Listing** (token taken from the card's `href`). Detail calls are about 80–200 ms each. 26 sequential calls returned 26×200 with no throttling (see "Rate limits" for the caveat).
- `api.divar.ir` sends `Access-Control-Allow-Origin: https://divar.ir` with credentials allowed, so a content-script `fetch` works. A service-worker `fetch` with `host_permissions: ["https://api.divar.ir/*"]` also works.
- **The DOM is a poor data source**: the list is virtualized (about 15 cards in the DOM at once, recycled while scrolling), Convertible prices on the Detail page are shown rounded ("۲.۰۰۰ میلیارد"), and class names mix stable `kt-*` design-system classes with hashed ones (`post-list-eb562`). Use the DOM only to **find tokens and anchor points**, not to read values.
- **Embedded state** (`window.__PRELOADED_STATE__`) contains the same API payloads for the server-rendered page only. It is absent after hydration and after client-side navigation, so it is not a viable steady-state source.

## 1. Sources compared

| Source | List page | Detail page | Verdict |
|---|---|---|---|
| `api.divar.ir/v8/postlist/w/search` (POST) | Title, `ودیعه: … تومان` text, `اجاره: … تومان` / `رهن کامل` text, district, token | — | Good for tokens and the list order. Lacks area, rooms and the rest. |
| `api.divar.ir/v8/posts-v2/web/<token>` (GET) | — | All fields (§3) | **Use this.** |
| `window.__PRELOADED_STATE__` (inline `<script>`) | `nb.listWidgets[]` = same POST_ROW widgets | `currentPost.post.sections` = same sections | SSR first load only. `typeof window.__PRELOADED_STATE__ === "undefined"` after hydration (checked in the live browser on a Detail page). |
| `<script type="application/ld+json">` (schema.org `Apartment`) | First page only (24 items): `url`, `floorSize.value` (m²), `numberOfRooms` (Persian word, e.g. "سه"), geo | Same, plus `description` (in API `seo.post_seo_schema`) | Has no prices, and only covers SSR items. |
| DOM (`article.kt-post-card`, `.kt-unexpandable-row`, …) | Title and the two description lines | Rows, but Convertible prices are abbreviated | Use only for token discovery and injection anchors. |

How this was established:

```sh
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
curl -sSL -A "$UA" https://divar.ir/s/tehran/rent-apartment   # 876 KB, 200
curl -sSL -A "$UA" https://divar.ir/v/x/waiwEzLy               # 200; the slug is ignored and it redirects to the canonical slug
# → parse the JSON after `window.__PRELOADED_STATE__ =` in the inline <script>
```

The endpoint paths come from the web bundle (`bootstrap-7016.76a16b8d.desktop.js`, `vendors-pb.148ad2ca.desktop.js`):

```js
// bootstrap-*.js
a="".concat(API_URL,"v8"), c="".concat(a,"/posts-v2"), A="".concat(a,"/postlist/w")
n="".concat(C.zj,"/web/").concat(encodeURIComponent(token))   // label:"/v8/posts-v2/web/<TOKEN>"
// optional ?tracker_session_id=<id> is appended when coming from a list card
Z="".concat(k.pd,"/search")  // label:"/v8/postlist/w/search"; also "/v8/postlist/w/search/<SLUG>"
// vendors-pb-*.js (generated gRPC/REST descriptor)
GetListWeb:{path:"/v8/postlist/w/search",method:"post"},
GetListWebBySlug:{path:"/v8/postlist/w/search/{slug}",method:"post"},
GetFilters:{path:"/v8/postlist/w/filters",method:"post"}
```

The SPA uses axios (that is, `XMLHttpRequest`) and sends the headers `X-Standard-Divar-Error: true` and `X-Render-Type: CSR`. Neither is required: plain curl without them returns 200.

## 2. List page: `POST /v8/postlist/w/search`

Request (minimal, verified 200):

```sh
curl -sS -A "$UA" -H 'Content-Type: application/json' -X POST \
  https://api.divar.ir/v8/postlist/w/search \
  --data '{"city_ids":["1"],"source_view":"FILTER",
           "search_data":{"form_data":{"data":{"category":{"str":{"value":"apartment-rent"}}}}}}'
```

To get the next page, send back the previous response's `pagination.data` as `pagination_data` (verified: page 2 returned 200 with `page: 2`). Pages are keyed by `last_post_date`, so new posts arriving between calls cause **overlap**. Dedupe by token.

Response top-level keys: `list_top_widgets, list_widgets, list_bottom_widgets, search_data, action_log, search_bar, pagination, search_id, seo_details, location_row, map_data, show_no_search_result_notice`. One page holds 26 `POST_ROW`s (24 organic and 2 promoted "پله" items).

One `POST_ROW` (trimmed):

```json
{
  "widget_type": "POST_ROW",
  "data": {
    "@type": "type.googleapis.com/widgets.PostRowData",
    "title": "۶۱/۵متر تک خواب شیک",
    "token": "waeUk_Ke",
    "top_description_text": "ودیعه: ۱,۷۰۰,۰۰۰,۰۰۰ تومان",
    "middle_description_text": "رهن کامل",
    "bottom_description_text": "مهندس زمانی (مشاور املاک رابین) در جنت‌آباد جنوبی",
    "red_text": "پله شده",
    "action": { "type": "VIEW_POST", "payload": {
      "token": "waeUk_Ke",
      "web_info": { "title": "…", "district_persian": "جنت‌آباد جنوبی", "city_persian": "تهران" } } },
    "image_url": "https://s100.divarcdn.com/static/photo/neda/webp_thumbnail/…webp"
  }
}
```

- `middle_description_text` is either `اجاره: <n> تومان` or `رهن کامل` (full Deposit, no rent).
- Prices here are **text only**, in Persian digits with `,` separators. No numeric field exists, and there is **no Convertible flag**.
- Several Listings show `اجاره: ۱,۰۰۰ تومان`. Every one checked on the Detail page (`waOA5Pvt`, also `waSQNadr`, `waaoVn-F`, `waiw4sAL` from the list) is a **Convertible** Listing whose landlord entered a token 1,000 toman rent (`rent.value: "1000"` in `RENT_SLIDER`). Treat a rent ≤ ~1,000 toman as "effectively full Deposit, see the convertible terms".

URL filters are reflected as `form_data`. For example `?credit=-1000000000&rooms=2&elevator=true&parking=true` 301-redirects to `rooms=دو` and becomes:

```json
{"credit":{"number_range":{"maximum":"1000000000"}},"rooms":{"repeated_string":{"value":["دو"]}},
 "elevator":{"boolean":{"value":true}},"parking":{"boolean":{"value":true}},
 "category":{"str":{"value":"apartment-rent"}}}
```

## 3. Detail page: `GET /v8/posts-v2/web/<token>`

```sh
curl -sS -A "$UA" https://api.divar.ir/v8/posts-v2/web/waiwEzLy    # 200, ~27 KB
curl -sS -A "$UA" https://api.divar.ir/v8/posts-v2/web/AAAAAAAA    # 404 for an unknown token
```

Top-level keys: `sections, share, seo, contact, city, category`.
- `category: "apartment-rent"`. Check this before computing anything.
- `city: {id:"1", slug:"tehran", name:"تهران"}`.
- `seo.web_info: {title, district_persian, city_persian, category_slug_persian}`.
- `seo.post_seo_schema` holds the schema.org Apartment: `floorSize.value` (ASCII digits), `numberOfRooms` (Persian word), `geo`, and the full `description`.
- `sections[]` is a list of `{section_name, widgets[]}`, with names `BREADCRUMB, TITLE, DESCRIPTION, IMAGE, LIST_DATA, TAGS, MAP, NOTE, STATIC, BUSINESS_SECTION`. Every field we need is in **`LIST_DATA`**, identified by `widget_type` and the Persian `title`:

| Field | Widget (in `LIST_DATA`) | Example value |
|---|---|---|
| Area (m²) | `GROUP_INFO_ROW.items[title="متراژ"].value` | `"۵۵"` |
| Year built (Solar Hijri) | `GROUP_INFO_ROW.items[title="ساخت"].value` | `"۱۳۹۵"` |
| Rooms | `GROUP_INFO_ROW.items[title="اتاق"].value` | `"۱"` |
| Deposit, **non-convertible** | `UNEXPANDABLE_ROW[title="ودیعه"].value` | `"‏۴۰۰,۰۰۰,۰۰۰ تومان"` (leading U+200F RLM) |
| Monthly rent, **non-convertible** | `UNEXPANDABLE_ROW[title="اجارهٔ ماهانه"].value` | `"‏۳۰,۰۰۰,۰۰۰ تومان"` or `"رایگان"` (= 0, full Deposit) |
| Convertible = **false** | `UNEXPANDABLE_ROW[title="ودیعه و اجاره"].value == "غیر قابل تبدیل"` | — |
| Convertible = **true** | `FEATURE_ROW.title == "ودیعه و اجارهٔ این ملک قابل تبدیل است."` **and** a `RENT_SLIDER` widget | — |
| Deposit / rent and terms, **convertible** | `RENT_SLIDER.data.credit / .rent` (numeric strings, toman) | see below |
| Floor | `UNEXPANDABLE_ROW[title="طبقه"].value` | `"۱"`, `"۲ از ۴"` (floor X of Y) |
| Elevator / parking / storage | `GROUP_FEATURE_ROW.items[]` | `{"title":"آسانسور","available":true}` / `{"title":"پارکینگ ندارد"}` |
| More features (units per floor, total floors, orientation, …) | `SELECTOR_ROW["سایر ویژگی‌ها و امکانات"].action.payload.modal_page.widget_list[]` | `UNEXPANDABLE_ROW "تعداد کل طبقات ساختمان" = "۴"` |
| District / city | `seo.web_info.district_persian`, `city.slug`; district id in `seo.bread_crumb[].search_data.form_data.data.districts` | `"مجیدیه"`, `"126"` |
| Exact location | `MAP` section: `MAP_ROW.data.location.exact_data.point` | `{latitude, longitude}` (`type` may be other than `EXACT`; not verified) |
| Title | `TITLE` section: `LEGEND_TITLE_ROW.data.title` | — |
| Posted / updated time | `TITLE` section: `EXPANDABLE_SECTION` → `DESCRIPTION_ROW.text` | `"انتشار آگهی: ۲۵ آذر ۱۴۰۵، ۱۶:۲۳ …"` |

Proto3-JSON quirks to handle:
- Default values are **omitted**. "Not available" amenities have no `available` key, and their title gains the suffix ` ندارد` ("has none"). A zero rent in `RENT_SLIDER` simply lacks `value` or `transformed_value`.
- Display values use Persian digits (`۰-۹`), `,` thousands separators, and an RLM prefix. Numeric strings inside `RENT_SLIDER` use ASCII digits.

### Convertible Listings: `RENT_SLIDER`

```json
{ "widget_type": "RENT_SLIDER",
  "data": { "@type": "type.googleapis.com/widgets.RentSliderData",
    "credit": { "value": "400000000", "transformed_value": "500000000" },
    "rent":   { "value": "25000000",  "transformed_value": "22000000" },
    "label": "برای تبدیل بکشید" } }
```

- `credit.value` / `rent.value` are the **advertised** Deposit and Monthly rent (toman). `transformed_value` gives the **other end** of the landlord's accepted range. Either end may be full Deposit (rent omitted, meaning 0).
- The web client interpolates **linearly** between the two ends in 200 steps (`widget-base-7148.*.js`: `v = |value − transformedValue| / steps * step + min(...)`), rounding Deposit to 25M steps when above 1B and rent to 50K steps. So **the conversion rate is the slope** `(rent_t − rent_v) / (credit_v − credit_t)` per month.
- In 16 Convertible samples the slope was 3.00% per month in 12 cases, and 2.67%, 2.97%, 3.33% and 3.75% in the others. So the rate is per Listing and must be computed, not assumed.

| token | Deposit → | rent → | slope |
|---|---|---|---|
| waiwEzLy | 400M → 500M | 25M → 22M | 3.00% |
| wai0IaX- | 2B → 4B | 60M → 0 | 3.00% |
| wai0ISg- | 24.5B → 10B | 0 → 430M | 2.97% |
| waOA5Pvt | 17B → 2B | 1,000 → 450M | 3.00% |
| waaQ456c | 1.5B → 700M | 30M → 60M | 3.75% |

Price sentinels (from `malaat-7256.*.js` `getSpecificPriceText`): `0` = "رایگان" (free), `-1` = "توافقی" (negotiable), `-2` = "معاوضه" (swap), `-3` = "نامشخص" (unspecified). Expect these as numbers in `RENT_SLIDER` and as text in `UNEXPANDABLE_ROW` values. Only `رایگان` was actually seen.

### Full Deposit (رهن کامل)

- Non-convertible: `اجارهٔ ماهانه = "رایگان"` plus `ودیعه و اجاره = "غیر قابل تبدیل"` (e.g. `waeUk_Ke`). On the list card this shows as `رهن کامل`.
- Convertible: the `RENT_SLIDER` end has no `rent.value` (e.g. `wai0ISg-`), and it is also `رهن کامل` on the list card.

## 4. SPA behaviour (verified in a live Chromium tab)

- **Client-side routing.** Clicking a card calls `history.pushState(…, "/v/<slug>/<token>")`. A `window` marker survived, so the page did not reload, and the list DOM was unmounted. The same is assumed for back navigation (not separately tested). The extension must watch URL changes: patch `pushState`/`replaceState` in the MAIN world or poll `location.href`, plus `popstate`. In Chrome, the `navigation` API's `navigate` event is also available.
- **Infinite scroll with virtualization.** The scroll container is an inner div (`DIV.content-dd848`, hashed), not `window`. Each row is an absolutely positioned `div.post-list__items-container-e44b2` (`style="position:absolute; top:…px"`). Over 10 scroll steps a MutationObserver saw 113 card nodes added and 120 removed, while the DOM held about 15 `article.kt-post-card` at a time out of 128 seen. Each new page triggered `POST /v8/postlist/w/search`. **The URL does not change** while paging.
  - Consequence: inject with a `MutationObserver` on the list root, keyed by token. Expect the same `<article>` to be torn down and re-created on scroll, so keep the data in a token→data cache, not on DOM nodes.
- Card markup (stable `kt-` design-system classes):

```html
<article class="kt-post-card kt-post-card--outlined">
  <a class="kt-post-card__action" href="/v/<url-encoded-slug>/waLIOWhb">
    <div class="kt-post-card__body"><div class="kt-post-card__info">
      <h2 class="kt-post-card__title">…</h2>
      <div class="kt-post-card__description">ودیعه: ۱,۰۰۰,۰۰۰ تومان</div>
      <div class="kt-post-card__description">اجاره: ۱,۰۰۰,۰۰۰ تومان</div>
      <div class="kt-post-card__bottom"><span class="kt-post-card__red-text">پله شده</span>…</div>
    </div><div class="kt-post-card-thumbnail">…</div></div>
  </a>
</article>
```

  Token = last path segment of `a.kt-post-card__action[href]`.
- Detail page DOM: `.kt-group-row-item__value` (area/year/rooms), `.kt-unexpandable-row` (Deposit, rent, floor), `.kt-feature-row` (Convertible text), `input.kt-range-slider__input[type=range][max=200]`, `h1.kt-page-title__title`. For a Convertible Listing the visible Deposit and rent are **abbreviated** ("۲.۰۰۰ میلیارد", "۶۰ میلیون"), which is another reason to read the API instead.
- The list card cannot be inserted *inside* the virtualized row safely without fighting its fixed `top` offsets, because rows are absolutely positioned at a measured height. This bears on the Info card layout (issue 06/07): an overlay or tooltip on hover, or a small badge inside the card, is safer than adding height. Not tested.

## 5. Stability signals

- API version is in the path (`/v8/…`, plus `posts-v2`). Payloads are protobuf-JSON with `@type: type.googleapis.com/widgets.*`, `post_list.*` and `action_log.*` and generated REST descriptors (`GetListWeb`), which suggests a server-driven-UI schema shared with the mobile apps. Widget types (`RENT_SLIDER`, `GROUP_INFO_ROW`, `UNEXPANDABLE_ROW`) are fairly stable enums. **Matching rows by their Persian `title` is the fragile part**: titles are display strings, so normalize them (strip ZWNJ/RLM, Persian↔Arabic yeh/kaf) and fail soft.
- DOM: `kt-*` classes (Kenar design system) look stable and are documented in the shipped CSS. Suffix-hashed classes (`post-list-eb562`, `content-dd848`, `title-box-m7IUoe`) change per build: avoid them.
- Bundle filenames are content-hashed and dated (`2026/12/…`), so do not depend on them.

## 6. Prior art (secondary evidence)

Found with `gh search code "posts-v2/web"` and `gh search code "postlist/w/search"`:
- `2ta/divar-hover-preview`, a Chrome extension. Its README says: "content script detects hover on ad cards by finding links like `/v/{token}` … service worker calls `https://api.divar.ir/v8/posts-v2/web/{token}`". This is the same architecture recommended here; last pushed 2026-06.
- `ali-ardakani/pydivar` (`pydivar/detail.py`: `BASE_URL = "https://api.divar.ir/v8/posts-v2/web/{token}"`, concurrency-limited via a semaphore with a default of 5, and retries on non-200).
- `mwahdin/real-estate-ml-pipeline` (`scraper/client.py`: `/v8/posts-v2/web/{token}` and `/v8/postlist/w/search`).
- Others using the same endpoints: `aminehsan/Crawler-divar.ir`, `arianxplore/divar-home-telegram-bot`, `e-sohaib/Apartemants`, `shoshtari/jarchi`.

## 7. Rate limits and CORS

- 26 back-to-back `GET posts-v2/web` calls: all 200, 80–210 ms each, no `Retry-After` or rate headers. The response includes `x-zrk-*` CDN headers (`x-zrk-cs: BYPASS`), so a limiter exists at the edge. Its threshold is **unknown**. Prior art caps concurrency at 5. Recommend: fetch only cards that are near the viewport, at concurrency ≤ 3–4, and cache by token (session-scoped, optionally `chrome.storage.session`).
- CORS response to `Origin: https://divar.ir`: `access-control-allow-origin: https://divar.ir`, `allow-credentials: true`, `allow-headers` echoes what was requested. A preflight for POST with `content-type` returned 204. MV3 content scripts are subject to the page origin's CORS, so a content-script `fetch` succeeds. Routing calls through the service worker with `host_permissions` avoids depending on that.

## 8. Recommended extraction approach

1. Match the content script on `https://divar.ir/*`. Detect the page kind from `location.pathname`: `/s/<city>/rent-apartment…` is a List page, and `/v/<slug>/<token>` is a Detail page. Re-detect on SPA navigation.
2. **List page:** use a `MutationObserver` on the document to find `a.kt-post-card__action[href^="/v/"]`, take the token from the last path segment, and fetch `GET /v8/posts-v2/web/<token>` (lazily, for cards near the viewport, de-duplicated, and cached). Inject the Info card per token. Re-inject when virtualization recreates the article.
   - Cheaper alternative for a first paint: parse the two `kt-post-card__description` lines (Deposit and rent text) to show a rough figure immediately, then enrich it from the detail call. This is not sufficient on its own, because the Convertible flag and terms exist only in the detail payload.
3. **Detail page:** take the token from the URL and make the same API call. Optionally read `__PRELOADED_STATE__.currentPost.post` from the MAIN world on a hard load to save one request. Not worth the complexity.
4. Parse with one pure function, `parseListing(postsV2Json) → Listing`. Check `category === "apartment-rent"`. Normalize Persian digits and strip RLM/ZWNJ. Map the sentinels (`رایگان` → 0, `توافقی`/-1 and the rest → unknown). Derive Convertible from `RENT_SLIDER` presence, falling back to the `ودیعه و اجاره` row. Store both slider endpoints so the cost model and the Convertible what-if (issue 05) can interpolate linearly.
5. Optional: intercept the SPA's own `postlist/w/search` XHR in the MAIN world to learn tokens and list texts without touching the DOM. That adds a MAIN-world script for little gain over reading the card `href`s. Not recommended for v1.

## 9. Not verified / open

- Behaviour while logged in, and whether the API ever requires auth or a device id for anonymous high-volume use (`withDeviceId: true` is set in the SPA's request config).
- The real rate-limit threshold on `api.divar.ir`.
- Non-Tehran cities and the mobile web layout (`SERVING_MODE` was `desktop`; a mobile UA may get different bundles or markup).
- Rare value shapes: floor `همکف` / `زیرهمکف` (ground / basement), year `قبل از ۱۳۷۰` ("before 1370"), rooms `بدون اتاق` (no rooms), or `توافقی` rent. None appeared in 31 sampled Listings, but the filter vocabulary suggests they exist.
- `MAP_ROW.location.type` values other than `EXACT` (for example approximate or fuzzy locations).
- Back/forward navigation behaviour (only forward `pushState` was observed).
- Whether `/v8/postlist/w/search` changes shape for map view (`map_state`) or for tabs.

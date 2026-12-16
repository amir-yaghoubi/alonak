# Resilience to Divar changes

Type: grilling
Status: resolved

## Question

How does the extension detect that Divar has changed something it depends on, and how does each part degrade? Dependencies (from the Divar listing data ticket): the detail endpoint `api.divar.ir/v8/posts-v2/web/<token>` and its `LIST_DATA` widgets matched by Persian title, the List page card anchor `a.kt-post-card__action[href^="/v/"]`, the Detail page price rows the panel attaches under, and an unknown rate limit. Decide, per dependency: what "broken" looks like (missing field, unknown shape, HTTP 429/4xx), whether the card hides, shows partial data, or shows an error, whether a broken field may still be saved to the Tracking sheet, and how the renter (or the user, as maintainer for friends) learns that an update is needed.

## Answer

Resolved 2026-12-16 by grilling. No new glossary terms: the "Divar broken state" below is an implementation state, not domain language.

### What "broken" means for one detail response

Divar omits default values, so a missing field alone does not signal a change. Fields fall into three tiers:

- **Price inputs** (the advertised split, the `RENT_SLIDER` ends, or a price sentinel) are required. If none of them parse, the response is **broken**.
- **Area, rooms, year built, floor** are expected but optional. If one is absent, it is treated as missing, not broken. A missing field is left out of the fields row, and missing area hides the per-m² line, as before.
- **Elevator, parking**: absent means ✗, as before.
- **Shape**: the response is also broken if it is non-JSON or has no `sections` or no `LIST_DATA`.

Widget titles are normalised before matching: strip ZWNJ, unify `ه/هٔ/ۀ`, `ی/ي`, `ک/ك`, and collapse whitespace. Values parse Persian and Arabic digits with `,` and `٬` separators.

### Info card when a Listing is broken

- The card shows a distinct line, `قالب دیوار تغییر کرده؛ آلونک را به‌روز کنید`, instead of the cost figures. It does not use the retryable `اطلاعات بارگذاری نشد` line. The Divar fields row still shows if it parsed.
- Save and Note are disabled. An existing Saved listing can still be unsaved.
- Price change comparison is skipped.

### Saving with partial data

Saving is allowed when only optional fields are missing. A missing field's key is **not sent**, and the script leaves that cell untouched, so a parse gap never erases a value recorded earlier. This changes the `upsert` contract: an absent key means "keep the cell", not "clear it".

### HTTP failures

| Response | Behaviour |
|---|---|
| Network error, 5xx | The existing `اطلاعات بارگذاری نشد` + retry line. |
| 429 | The whole fetch queue pauses (not per card), with exponential backoff (30 s, 60 s, … up to 5 min) that honours `Retry-After`. Cards stay in skeleton with `دیوار محدود کرده، کمی صبر` and resume on their own. |
| 404 / 410 | The card shows `آگهی دیگر در دیوار نیست`. Save is disabled; unsave is still allowed. |
| Other 4xx | Counts as broken (probably an endpoint or version change). |

### Detail-fetch cache

- Per-token, in `storage.local`, with a 30-minute lifetime on List pages.
- Detail pages always refetch.
- Broken or failed responses are never cached.

### From one broken Listing to "Divar changed"

A global **Divar broken state** is raised when either of these happens:
- 3 distinct tokens are broken within 10 minutes;
- 3 "other 4xx" responses come from the endpoint.

It is stored in `storage.local` with the dependency name, the first-seen time and a sample token. It clears on its own after the next 5 Listings parse cleanly. The DOM anchors also raise it, as described next.

### DOM anchors

- **List page**: Listings are found by `a[href^="/v/"]` alone, which also gives the token. `kt-post-card__action` is only a preferred hint. The band is placed by walking up to the nearest card-like ancestor. If a `rent-apartment` List page shows no Listing links 10 s after it settles, the broken state is raised (dependency "List page").
- **Detail page**: if the price rows are not found, the panel falls back to a coarser anchor (the top of the main column, before the description) with a small `جای‌گذاری جایگزین` marker. It also raises the broken state (dependency "Detail page"). The cost data is still correct, so the panel still shows.

### How the renter and the maintainer learn an update is needed

- A red `!` toolbar badge. The orange badge stays for a pending sync or a failed `recomputeAll`.
- A `وضعیت دیوار` section on the settings page showing the broken dependency, since when, and a sample token.
- A "copy diagnostic report" button. It copies the dependency, the extension version, the Divar `RELEASE_VERSION` and a trimmed sample response, so friends can send it to the maintainer.
- A "where to get the new version" link to a repo URL, stored in the settings.
- There is no remote telemetry and no automatic update check, because the extension is loaded unpacked.

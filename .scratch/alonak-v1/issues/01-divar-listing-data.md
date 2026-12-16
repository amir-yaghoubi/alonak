# Divar listing data: where it comes from and what is available

Type: research
Status: resolved
Blocked by: —

## Question

How can a content script on Divar `rent-apartment` List pages and Detail pages obtain each Listing's data (token, title, Deposit, Monthly rent, Convertible flag and terms, area, rooms, year built, floor, elevator, parking, district/city)?

- DOM scraping vs. Divar's own JSON API responses (e.g. `api.divar.ir` endpoints the SPA calls) vs. embedded state in the HTML.
- Which fields exist on list cards vs. only on the Detail page.
- How the SPA navigates (client-side routing, infinite scroll) so cards can be injected into newly rendered Listings.
- How Convertible / full-deposit (رهن کامل) Listings are represented.
- Stability signals: stable attributes/classes, API versioning.

Write findings to `.scratch/alonak-v1/research/divar-listing-data.md`.

## Answer

Use Divar's JSON API, not the DOM. Detail endpoint `GET https://api.divar.ir/v8/posts-v2/web/<token>` has every field (Deposit, Monthly rent, area, rooms, year, floor, elevator, parking, Convertible slider endpoints); CORS allows calls from divar.ir. List search data has only token/title/district/price text, so List page cards need one lazy, throttled (3-4 concurrent), cached detail fetch per visible Listing. Content script finds `a.kt-post-card__action[href^="/v/"]` (virtualized list, pushState navigation) and takes the token from the href. Convertible Listings expose a linear slider; per-Listing rate is its slope (observed 2.67-3.75%/month). Rate limit unknown.

Findings: [research/divar-listing-data.md](../research/divar-listing-data.md)

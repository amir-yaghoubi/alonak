# Alonak

A browser extension that augments Divar rental-apartment listings with the real, inflation-aware cost of renting them, and lets the renter save and annotate listings into their own Google Sheet.

## Language

### Divar side

**Listing**:
One Divar ad for a rental apartment, identified by its Divar token (the last path segment of its detail URL).
_Avoid_: Ad, house, property, post

**List page**:
A Divar search results page in the `rent-apartment` category, for any city and any filters.
_Avoid_: Search page, feed

**Detail page**:
The Divar page of a single Listing (`/v/<slug>/<token>`).
_Avoid_: Ad page, post page

**Deposit**:
The refundable lump sum the renter hands the landlord for the lease term (ودیعه / رهن).
_Avoid_: Mortgage, rahn, security

**Monthly rent**:
The recurring monthly payment on a Listing (اجاره).
_Avoid_: Ejare, rent price

**Convertible**:
A Listing whose Deposit and Monthly rent may be traded against each other at a rate the landlord accepts (قابل تبدیل).
_Avoid_: Flexible, negotiable

**Conversion range**:
The line of Deposit/Monthly rent splits a landlord accepts for a Convertible Listing, running between the two ends Divar advertises.
_Avoid_: Slider, range, convert limits

**Conversion rate**:
The Monthly rent change per toman of Deposit along a Listing's Conversion range, expressed in % per month (نرخ تبدیل). It is set per Listing by the landlord.
_Avoid_: Conversion ratio, slope, exchange rate

### Cost model

**Dollar rate scenario**:
The renter's three toman-per-dollar figures: now, in 6 months, in 12 months. It is the sole source of inflation in the cost model.
_Avoid_: Exchange forecast, dollar price, inflation rate

**Lease term**:
The number of months the renter expects to rent a Listing for; Real cost is computed over it.
_Avoid_: Contract length, period

**Commission**:
The renter's share of the real-estate agent fee for a lease, including VAT. By the customary rate it is the Commission share of one Equivalent monthly rent, plus VAT.
_Avoid_: Agent fee, brokerage

**Equivalent monthly rent**:
The Monthly rent plus the Deposit converted to rent at the Commission conversion rate; the base the Commission is taken from (اجارهٔ معادل).
_Avoid_: Total rent, converted rent

**Commission conversion rate**:
The Monthly rent one toman of Deposit counts as when working out the Commission: by custom 3% per month, i.e. 30,000 toman per 1,000,000 of Deposit. A Cost setting; not the landlord's Conversion rate of a Listing.
_Avoid_: Conversion rate (that is the landlord's, per Listing)

**Commission share**:
The fraction of one Equivalent monthly rent the renter pays as Commission before VAT; by custom one third. Zero for a Listing without an agent.
_Avoid_: Commission rate

**Deposit erosion**:
The purchasing power the Deposit loses over the Lease term, measured against holding the same money in dollars. It is the whole opportunity cost of the Deposit; no separate interest return is counted.
_Avoid_: Deposit loss, depreciation

**Today's toman**:
An amount expressed in the purchasing power of toman at the start of the Lease term, deflated by the Dollar rate scenario.
_Avoid_: Real toman, adjusted toman

**Real cost**:
The total the renter actually gives up over the Lease term, in Today's toman: Monthly rent payments deflated to Today's toman, plus Commission, plus Deposit erosion.
_Avoid_: Final rent, total cost, effective rent

**Real monthly cost**:
Real cost divided by the Lease term; the headline figure on every Info card.
_Avoid_: Monthly real rent, effective rent

**Cost settings**:
The renter's configurable inputs to the cost model: Dollar rate scenario, Commission conversion rate and Commission share, VAT, and any other model parameters.
_Avoid_: Config, preferences

### Renter side

**Info card**:
The panel the extension injects next to a Listing, on a List page or a Detail page, showing Real cost and derived facts.
_Avoid_: Widget, badge, overlay

**Saved listing**:
A Listing the renter has marked, recorded as one row in the Tracking sheet together with its Note and computed figures.
_Avoid_: Favorite, bookmark, fav

**Removed listing**:
A Saved listing the renter has unsaved. Its row stays in the Tracking sheet, with its Note and the renter's own columns, but it no longer counts as saved. Saving it again makes it a Saved listing once more.
_Avoid_: Deleted, archived, trashed

**Price change**:
A Saved listing whose current Divar price inputs (advertised Deposit/Monthly rent split, Conversion range, Convertible flag, price sentinel) differ from those recorded in its Tracking sheet row.
_Avoid_: Stale, outdated, price drop

**Note**:
Free text the renter attaches to a Saved listing.
_Avoid_: Comment, memo

**Tracking sheet**:
The renter's own Google Sheet the extension writes Saved listings into; it is also where Saved listings are compared.
_Avoid_: Spreadsheet, database

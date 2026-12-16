# Convertible Listings: what-if Deposit/rent split

Type: grilling
Status: resolved
Blocked by: 01, 04

## Question

How does the Info card let the renter explore a different Deposit/Monthly rent split for Convertible Listings, and how is the conversion rate chosen (Divar-provided terms, a market default in Cost settings, or user-entered)? Which split gets saved to the Tracking sheet?

## Answer

Resolved 2026-12-16 by grilling. Vocabulary added to `/CONTEXT.md`: Conversion range, Conversion rate (نرخ تبدیل).

### Key fact

Every part of Real cost (Real rent, Commission, Deposit erosion) is linear in Deposit and Monthly rent, and a Conversion range is a straight line. So Real cost is linear along the range, and **the cheapest split is always at one end**, never in between. The break-even Conversion rate is `costPerTomanOfDeposit / costPerTomanOfMonthlyRent`, where
- cost per toman of Deposit = `(1 − r0/rate(T)) + depositCommissionRate × (1 + VAT)`
- cost per toman of Monthly rent = `Σ_{k=0}^{T−1} r0/rate(k) + rentCommissionRate × (1 + VAT)`

With the default Cost settings (T = 12) these are ≈ 0.517 and ≈ 8.81, so the break-even rate is **≈ 5.9% per month**. All observed Listing rates (2.67–3.75%) are below it, so under the defaults the lowest-Deposit / highest-rent end is cheapest. When the Listing's rate is above break-even, the highest-Deposit end wins.

### Decisions

1. **Rate source**: the Conversion rate comes only from Divar's `RENT_SLIDER` endpoints (slope between the two ends). If a Listing is Convertible but has no slider data, there is no what-if: only the advertised split is shown. There is no default-rate Cost setting and no user-entered rate.
2. **No slider**: the Info card does not offer a draggable split. It shows Real cost at three points: the advertised split and both ends of the Conversion range, with the cheapest marked.
3. **Placement**: the List page card shows Real cost at the advertised split plus a small hint ("cheaper when converted: X") when an end beats it. The full three-way comparison is on the Detail page card only. Exact layout belongs to the Info card contents and prototype tickets.
4. **Break-even line**: the Detail card shows one secondary line comparing the Listing's Conversion rate with the renter's break-even rate (e.g. "this landlord: 3.0%/month, break-even for you: 5.9%").
5. **No custom splits**: the renter cannot enter a split outside the Conversion range in v1. A negotiated split can go in the Note.
6. **Tracking sheet**: the advertised split is saved as the Listing's Deposit and Monthly rent. Extra columns hold the Convertible flag, the Conversion rate, and the cheapest end's Deposit, Monthly rent and Real cost. Exact columns are left to the Tracking sheet integration ticket.

The token 1,000-toman rent stays as-is (per the Real cost model ticket). For non-convertible Listings, or a range whose ends cost the same, no "cheaper" hint shows.

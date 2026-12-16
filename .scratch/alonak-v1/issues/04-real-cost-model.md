# Real cost model: formulas and Cost settings

Type: grilling
Status: resolved
Blocked by: —

## Question

What exactly is the Real cost of a Listing, and which parameters are Cost settings?

Start from `research/reference-sheet.md` and decide: lease term (fixed 12 months or configurable), how inflation enters (dollar-rate ratio vs. an inflation rate vs. both, and how the Dollar rate scenario is interpolated across months), whether Monthly rent is expressed in today's money, how Deposit erosion is computed (including the opportunity cost of the Deposit, if any), Commission rates and VAT, and which outputs the Info card shows (real monthly, real annual, dollar views). Record the final formulas and parameter list with defaults.

## Answer

Resolved 2026-12-16 by grilling. The reference sheet's model is changed: Monthly rent is now deflated to Today's toman, the unused inflation cell is dropped, and the Lease term is configurable. Vocabulary updated in `/CONTEXT.md` (Lease term, Today's toman, Dollar rate scenario, Deposit erosion, Real cost).

### Cost settings (defaults hardcoded in the extension)

| Setting | Default | Notes |
|---|---|---|
| Lease term T | 12 months | allowed 1–36 |
| Dollar rate now | 293,000 toman | |
| Dollar rate in 6 months | 450,000 toman | |
| Dollar rate in 12 months | 600,000 toman | |
| Deposit commission rate | 0.5% of Deposit | renter share |
| Rent commission rate | 25% of one Monthly rent | renter share |
| VAT on Commission | 10% | |

- The Dollar rate scenario is the **sole** inflation source. There is no inflation-% setting and no pre-fill helper.
- Rates may fall as well as rise; no ordering rule is enforced.
- The settings page shows when the dollar figures were last edited, so stale figures are visible. Field validation is left to the settings-page ticket.

### Dollar rate for month m: piecewise geometric

- 0 ≤ m ≤ 6: `rate(m) = r0 × (r6/r0)^(m/6)`
- m > 6: `rate(m) = r6 × (r12/r6)^((m−6)/6)` (past 12 months this keeps the 6→12 monthly growth)

### Formulas (D = Deposit, R = Monthly rent; all results in Today's toman)

- Real rent = Σ_{k=0}^{T−1} `R × r0 / rate(k)`. Rent is paid at the start of each month.
- Commission = `(D × depositCommissionRate + R × rentCommissionRate) × (1 + VAT)`, paid at month 0, so it is not deflated.
- Deposit erosion = `D × (1 − r0 / rate(T))`. The Deposit is returned at month T. There is no separate opportunity-cost or interest term: erosion against the dollar is the whole opportunity cost.
- Real cost = Real rent + Commission + Deposit erosion.

### Outputs the model produces

1. Real monthly cost = Real cost / T (the headline)
2. Real cost over T
3. Breakdown: Real rent, Commission, Deposit erosion
4. Real monthly cost in today's dollars = Real monthly cost / r0

The sheet's per-month dollar rent columns (now / 6m / 12m) are dropped. Where each output appears is decided by the Info card contents ticket.

### Edge cases

- Deposit or Monthly rent is `توافقی` / `نامشخص` / `معاوضه` (sentinels −1/−3/−2): no Real cost. The card shows "—" and the reason.
- `رایگان` / `رهن کامل`: rent = 0, computed normally.
- Convertible: computed on the advertised split (`RENT_SLIDER.*.value`). The token 1,000-toman rent is used as-is. The what-if is ticket 05.
- Commission is **always** charged. Checked live on 2026-12-16: `posts-v2` has no reliable agency/personal flag (every sample's `BUSINESS_SECTION` is the same `premium-panel` lazy stub, and agency shows only in the description text). Whether the renter can switch Commission off per Listing is left to the card and settings tickets.

### Worked example (defaults, T = 12)

Deposit 700M, rent 45M: Real rent 384.0M + Commission 16.2M + Deposit erosion 358.2M = **Real cost 758.3M**, i.e. **63.2M per month** (≈ $216 per month at 293,000). The reference sheet gave 914M / 76M because it counted rent nominally.

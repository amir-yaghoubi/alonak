# Reference sheet (user's cost model, captured 2026-12-16)

Source: https://docs.google.com/spreadsheets/d/1-1fhJGstYXbC8_3ewwoh4-d75qI8qm8ZK14xTrZjYTc (public export).

## Inputs (column B)

| Cell | Meaning | Value |
|---|---|---|
| B4 | Deposit commission rate (renter share) | 0.5% of Deposit |
| B5 | Rent commission rate (renter share) | 25% of one Monthly rent |
| B6 | VAT on agent fee | 10% |
| B7 | Annual inflation | 85% (**not referenced by any formula**) |
| B8 | Dollar rate now | 293,000 toman |
| B9 | Dollar rate in 6 months | 450,000 toman |
| B10 | Dollar rate in 12 months | 600,000 toman |

## Per-listing columns (row 13, B = Deposit, C = Monthly rent)

- D Commission = `(B*B4 + C*B5) * (1 + B6)`
- E Annual rent = `C * 12`
- F Deposit erosion = `B * (1 - B8/B10)`
- G Deposit real value at end of year = `B * (B8/B10)`
- H/I/J Monthly rent in dollars at now / 6m / 12m = `C / B8`, `C / B9`, `C / B10`
- K Average dollar rent = `AVERAGE(H:J)`
- L Real annual cost = `D + E + F`
- M Real monthly cost = `L / 12`

## Summary (H4:H8)

Cheapest listing by L, min L, averages of H, I, J.

## Observations

- Monthly rent is treated as fixed in toman for the whole year; dollar columns show it getting cheaper in dollars, but L does not use them.
- Deposit erosion is driven purely by the 12-month dollar ratio; the inflation cell is unused.
- Example: Deposit 700M, rent 45M → Commission 16.2M, erosion 358M, Real annual cost 914M (76M/month).

# Comparison against Saved listings on the Info card

Type: grilling
Status: resolved

## Question

Should v1's Info card compare a Listing with the renter's Saved listings (excluding Removed listings), and if so, how? The map rules out a comparison or ranking view inside the extension (the Tracking sheet is that view), so this is only about a hint on the card. Decide: whether it is in v1 at all; what it compares (Real monthly cost, per-m², against the average, the cheapest, or a rank such as "3rd of 12"); on which card (List band, Detail panel, or both); and where the numbers come from, given the saved-state cache holds no cost figures, though since the Price changed since saved ticket it does hold each Saved listing's price inputs (split, range ends), so figures could be computed locally (or `list` extended to return Real monthly cost and per-m²); area is not cached.

## Answer

Resolved 2026-12-16 by grilling. No new vocabulary; no schema change.

### Scope

- In v1, on the **Detail panel only**. The List band gets no comparison: it is already crowded, and the Tracking sheet remains the comparison view.
- The metric is Real monthly cost only. There is no per-m² comparison, because area is not cached.

### The line

- `رتبه N از M ذخیره‌شده · X میلیون گران‌تر از ارزان‌ترین`
- When this Listing is the cheapest: `ارزان‌ترین از M ذخیره‌شده`, plus the gap to 2nd place.
- `(با تبدیل)` is appended when this Listing's figure comes from the cheapest end of its Conversion range.
- Formatting follows the Info card rules: millions with one decimal and Persian digits.
- Position: directly under Real cost over the Lease term (item 2 of the Detail panel), before the breakdown.

### Figures

- They are computed locally by the cost model from the saved-state cache's recorded price inputs and the current Cost settings. `list` is unchanged.
- Convertible Listings, on both sides of the comparison, use the cheapest end of the Conversion range.
- This Listing uses current Divar data, the same figure as the card headline.
- A Saved listing with a Price change is compared using its recorded price inputs. There are no extra fetches.
- The line recomputes live when Cost settings change, like the rest of the card, and again when the saved-state cache refreshes.

### Pool

- The pool is the Saved listings, excluding Removed listings and Saved listings with a price sentinel.
- A pending outbox entry counts with its own price inputs.
- When this Listing is itself saved, it is counted in M and compared only against the others.

### Hidden when

- there are fewer than 3 other priced Saved listings (a code constant, not a Cost setting);
- no Tracking sheet is connected;
- this Listing has a price sentinel;
- the card is in the broken state.

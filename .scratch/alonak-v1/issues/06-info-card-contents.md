# Info card contents on List pages vs. Detail pages

Type: grilling
Status: resolved
Blocked by: 01, 04, 05

## Question

Exactly which figures and Divar fields appear on the Info card in each placement: compact on List pages, full on Detail pages? Includes Real cost outputs, per-m² figures (rent/m², Deposit/m²), key Divar fields (area, rooms, year built, floor, elevator, parking), saved state, and what shows when a field is missing. Also: whether the renter can switch Commission off per Listing (Divar has no reliable agency/personal flag), and how the model's "—" plus reason shows for `توافقی`-style prices.

The Convertible display is fixed by the Convertible what-if ticket (05): the List card carries a "cheaper when converted" hint, and the Detail card has a three-point comparison plus a break-even line. This ticket places them.

## Answer

Resolved 2026-12-16 by grilling. Vocabulary added to `/CONTEXT.md`: Real monthly cost.

### List page card (compact)

1. Headline: Real monthly cost in Today's toman. No dollar figure.
2. Secondary line: Real monthly cost per m² (hidden when area is missing).
3. Convertible hint under the headline, e.g. `با تبدیل: ۵۸٫۱ میلیون`: the Real monthly cost at the cheapest end of the Conversion range. Shown only when that end is at least 1% cheaper than the advertised split.
4. Divar fields row, the ones Divar's list card lacks: area, rooms, year built, floor (`X از Y`), elevator, parking. Example: `۶۱ م² · ۱ خواب · ۱۴۰۲ · طبقه ۲ از ۴ · آسانسور ✓ پارکینگ ✗`. A missing field is left out of the row.
5. Save toggle (filled bookmark when saved), plus a small icon when the Saved listing has a Note.

### Detail page card (full)

The Detail page already shows every Divar field, so the card does not repeat any of them. In order:

1. Real monthly cost in Today's toman + Real monthly cost in today's dollars
2. Real cost over the Lease term
3. Breakdown: Real rent / Commission / Deposit erosion
4. Real monthly cost per m²
5. Convertible only: a three-point table (advertised split, low-Deposit end, high-Deposit end, cheapest marked) + the break-even line (`this landlord: 3.0%/month, break-even for you: 5.9%`)
6. Assumptions footer: Lease term, the Dollar rate scenario, and when it was last edited (`T = 12 ماه · دلار ۲۹۳ → ۴۵۰ → ۶۰۰ هزار · ویرایش X روز پیش`), with a link to Cost settings
7. Save toggle + Note preview and edit entry point

### Formatting

All computed toman figures are shortened to millions with one decimal and Persian digits (`۶۳٫۲ میلیون`), on both cards. Full toman would be false precision for an estimate.

### Commission

Always charged in v1. There is no per-Listing switch. The Detail breakdown shows Commission on its own line, so the renter can subtract it for a no-agent Listing. A per-Listing "no agent" switch can come back with the Save / Note flow.

### Missing data and loading

- A price sentinel (`توافقی` / `نامشخص` / `معاوضه`) makes the headline "—" with the reason (e.g. `اجاره توافقی`). Divar fields still show.
- Missing area hides the per-m² line. Any other missing field is left out of its row.
- While the detail fetch is pending, the card shows a skeleton line. If the fetch fails, it shows one muted line, `اطلاعات بارگذاری نشد`, with a retry.

### Left to other tickets

The Info card prototype ticket owns layout, placement in Divar's DOM, and visual design. The Save / Note fog owns what the save toggle and Note editor do.

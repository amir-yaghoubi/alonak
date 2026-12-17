# Release checklist

Run this before you share a build (spec §11). Work through it in order, top to bottom. Tick each box. When a step fails, file a new build issue under `.scratch/alonak-v1/build/` and link it next to the step. Do not share the build while a step is failing and has no issue.

Record the run (date, commit, results, any spec §13 unknowns it answered) as a comment on the release build ticket.

## 0. Before you start

- [ ] The working tree is clean, and you are on the commit you mean to ship. Note its SHA.
- [ ] `pnpm install`, then `pnpm typecheck` and `pnpm test`.
  - Expected: typecheck reports no errors and no warnings; every test passes.
- [ ] `pnpm build:script`.
  - Expected: `dist/apps-script/Code.gs` is written, and its header comment shows the schema version in `src/shared/sheetSchema.ts` (`SCHEMA_VERSION`) and today's build date.
- [ ] A test Tracking sheet exists. It is a copy of the template, with the current `Code.gs` pasted, `راه‌اندازی` run, and a web app deployment (Execute as: Me, Who has access: Anyone). Steps 4–7 need it. See `docs/setup-guide.md` and build ticket 06 (Human part).
  - [ ] Record on ticket 06 whether copying the template also copied its bound script (spec §13).

### Links to check before sharing

All three are set. Fix any that is wrong, then rebuild.

- [ ] `SETUP_GUIDE_URL` in `src/sheet/connection.ts` points at the setup guide on GitHub (`amir-yaghoubi/alonak`); confirm it opens. `SCRIPT_UPDATE_URL` is built from it, so check that the `#update-the-script` anchor exists in the published guide.
- [ ] `DEFAULT_UPDATE_URL` in `src/divar/diagnostics.ts` points at the GitHub Releases page; confirm it opens.
- [ ] The template link at the top of `docs/setup-guide.md` (and in both READMEs) opens **Make a copy**, and the template has no data rows and no secret (`راه‌اندازی` never run on it).

## 1. `pnpm check:divar`

- [ ] Run `pnpm check:divar` (it hits live Divar).
  - Expected: it checks 3 Listings from the live Tehran rent search, none parse as Broken, and it exits 0.
  - On failure: save the failing response as a fixture under `tests/fixtures/divar/` (`pnpm fixtures:capture name=token`), make it a failing test, then file the issue.

## 2. A List page and a Detail page on live Divar, light and dark themes

Load the build from step 8's zip, or `.output/chrome-mv3` after `pnpm build`.

- [ ] List page (`divar.ir/s/tehran/rent-apartment`), light theme.
  - Expected: each rental card gets a band with the headline Real monthly cost, per m², and Divar's fields. Bands fill in as you scroll the inner column. Non-rental cards get nothing.
- [ ] The same List page in Divar's dark theme, toggled through Divar's own setting (only the `data-theme` attribute was flipped in testing).
  - Expected: the band follows the theme; text is readable; no light boxes on a dark page.
- [ ] Detail page of a fixed-split rental, light and dark.
  - Expected: the panel sits under the price rows, with the Real cost figures, the assumptions footer and the settings link.
- [ ] Vazirmatn renders inside both cards (compare the digit shapes with Divar's own text).
- [ ] SPA navigation: List → Detail → another Detail, then Back and Forward.
  - Expected: exactly one panel or band set each time; never two panels, never a stale one. Record what Back/Forward did (spec §13).
- [ ] Narrow window (mobile-width layout).
  - Expected: bands still sit at the end of each card and do not overflow.
- [ ] Rate limit: scroll a long List quickly (about 30+ fetches).
  - Expected: if Divar returns 429, bands show the Rate-limited line, not Fetch failed, and the queue recovers on its own within 5 minutes without a reload. Record the threshold seen and whether you were logged in (spec §13).
- [ ] Toolbar action click opens the settings page; the card footer link opens it too.
- [ ] Divar broken state, by eye:
  - [ ] The red `!` badge shows when a dependency is reported broken (for a quick check, set `local:divarBroken` from the service worker console).
  - [ ] The Detail fallback marker looks right when the price-row anchor is missing.
  - [ ] On the settings page, the Divar status section copies the diagnostic report to the clipboard, and its update link goes to `DEFAULT_UPDATE_URL`.
  - [ ] `RELEASE_VERSION` is captured on live pages (it appears in the diagnostic report).

## 3. A Convertible Listing

- [ ] Open a Convertible Listing with a rent slider (search for `قابل تبدیل`).
  - Expected: the Detail panel shows the table with the rows آگهی / کم‌ودیعه / پرودیعه, with the cheapest row highlighted, and the break-even line. Check it in light and dark themes.
- [ ] The same Listing on a List page.
  - Expected: when converting is cheaper, the band shows the `با تبدیل: X` chip.
- [ ] A Listing with a sentinel price (negotiable, swap or unspecified Deposit or rent), if one is found live.
  - Expected: `—` and the reason (for example `ودیعه توافقی`) in place of the figures, on the band and the panel.
- [ ] Note any rare value shapes seen live (`همکف`, `قبل از ۱۳۷۰`, `بدون اتاق`, sentinel rents, Convertible without slider) and how they displayed (spec §13).

## 4. Save, Note and unsave against the test Tracking sheet

- [ ] Settings: paste the test sheet's `/exec` URL and the secret, then click `تست اتصال`.
  - Expected: `وصل است به «<sheet title>» (نسخهٔ شیت ۱.۰)` (the version is `SCHEMA_VERSION`).
  - Also check: a wrong secret gives `رمز اشتباه است.`; a deployment with the wrong access setting gives the misconfigured line (the real login-page response is not JSON).
- [ ] Save a fixed-split Listing from a List band.
  - Expected: the bookmark fills with a syncing dot, then settles. The sheet gets one row: the title is a `HYPERLINK` cell to `divar.ir/v/<token>`, booleans show ✓/✗, the cost cells are filled, `savedAt` and `updatedAt` are real date cells.
- [ ] Add a Note from the Detail panel's Save section (light and dark).
  - Expected: the Note cell updates; the band shows the `✎` line.
- [ ] Save a Listing whose title or a text field starts with `=`, if one is found.
  - Expected: the cell shows the text with a leading apostrophe, never a formula.
- [ ] Unsave it.
  - Expected: `removedAt` is set; the row stays; the filter view hides it. Re-save clears `removedAt` and restores the Note.
- [ ] Edit a Note directly in the sheet, wait 5 minutes (or reload after 5 minutes).
  - Expected: the card shows the sheet's Note (`list` refresh, `Date` cells read back correctly).
- [ ] Price change: on a Saved Listing whose price changed on Divar (or after editing its Deposit cell in the sheet, then waiting for the refresh):
  - Expected: the List band shows the amber `قیمت تغییر کرده` chip with the `ودیعه X ← Y · اجاره …` tooltip; the Detail panel shows the price-change block. Clicking the chip refreshes the row: `prevDeposit` / `prevRent` hold the old values (sentinel text stays text), `priceChangedAt` is a date cell, and the marker clears.
- [ ] Comparison line: with 3 or more other Saved listings on the sheet, open a Detail page.
  - Expected: the rank line appears under Real cost over T (`رتبه N از M ذخیره‌شده`, or the cheapest wording with the gap). With fewer than 3 others, it is hidden.

## 5. Change Cost settings; `recomputeAll` updates the rows and `_meta`

- [ ] Change one rate on the settings page (for example the dollar rate in 12 months, r12) and save.
  - Expected: about 3 s later, the cost columns of every row change, Removed rows included, and per-m² follows each row's area. Note, timestamps and your own columns are untouched.
- [ ] Open the `_meta` tab (unhide it).
  - Expected: it was created hidden; it holds the schema version, the seven Cost settings just saved and `lastRecomputeAt`.
- [ ] Failure path: break the deployment URL (or go offline), change a setting.
  - Expected: the `شیت به‌روز نشد` banner with `تلاش دوباره` on the settings page and the orange badge. Fix it, click `تلاش دوباره`: the banner and badge clear.

## 6. Offline save, then back online: the outbox drains

- [ ] Turn the network off (DevTools offline on the service worker, or the OS). Save one Listing, add a Note to another, unsave a third.
  - Expected: the cards show `در انتظار همگام‌سازی`; the toolbar badge turns orange.
- [ ] Turn the network back on.
  - Expected: within 5 minutes (the `chrome.alarms` retry), or at once on the next successful sheet call, all three reach the sheet; the pending lines and the orange badge clear.

## 7. Settings `ping`; the script version matches

- [ ] Reopen the settings page (it pings the stored connection).
  - Expected: the connected line shows the same schema version as the `Code.gs` header and `SCHEMA_VERSION`.
- [ ] Optional mismatch check: deploy a copy of the script with a different major version.
  - Expected: the mismatch line with the `دریافت اسکریپت تازه` link, and saves are blocked.

## 8. Load unpacked in a clean Chrome profile

- [ ] `pnpm zip`.
  - Expected: `.output/alonak-<version>-chrome.zip` is written (it runs `wxt zip`, which builds first).
- [ ] Make a clean profile: `google-chrome --user-data-dir="$(mktemp -d)"`.
- [ ] Unzip the zip into a new folder; in `chrome://extensions`, turn on Developer mode, click Load unpacked and pick that folder.
  - Expected: no errors on the extension card; the service worker is active; the options page opens.
- [ ] Repeat a quick pass of steps 2, 4 and 7 in this profile (fresh storage: default Cost settings, no sheet connected).
  - Expected: with no sheet, Save shows `اول شیت را وصل کنید`; after connecting, Save works.
- [ ] Tag the release (`npm version <x.y.z> -m "release: v%s"`, then `git push origin main --follow-tags`). The Release workflow publishes the zip and `Code.gs` on the GitHub Releases page.
- [ ] Share the release link with the friend, with the setup guide link.

## Not covered (out of the release run)

- Firefox.
- Real `storage.sync` across two browsers.
- A keyboard and screen-reader pass of the settings page.
- `pnpm dev` (dev server and auto-reload) in a headed browser.

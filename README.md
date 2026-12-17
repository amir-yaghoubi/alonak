# Alonak (آلونک)

[فارسی](README.fa.md)

Alonak is a Chrome extension for [Divar](https://divar.ir) rental-apartment listings. On every Listing it shows the **Real monthly cost**: what renting the apartment actually costs you once inflation, the Deposit losing value, and the agent's Commission are counted. You can also save Listings, with your own Notes, into a Google Sheet that belongs to you.

## What it does

- **List pages** (`divar.ir/s/<city>/rent-apartment`): each rental card gets a band with the Real monthly cost, the cost per m², and the main Divar fields.
- **Detail pages** (`divar.ir/v/...`): a panel under the price rows shows the full Real cost breakdown and the assumptions behind it.
- **Convertible Listings** (قابل تبدیل): a table compares the advertised split with the lowest-Deposit and highest-Deposit ends, highlights the cheapest, and shows the break-even point.
- **Tracking sheet**: save, Note and unsave Listings into your own Google Sheet. The extension notices when the price of a Saved listing changes on Divar, and ranks a Listing against the ones you already saved.
- **Offline-safe**: changes made while offline wait in a queue and reach the sheet when you are back online.

All of these figures are in *Today's toman*. The terms are defined in [CONTEXT.md](CONTEXT.md).

## Screenshots

List pages get a band under every rental card (light and dark themes). Detail pages get a panel under the price rows; for a Convertible listing it adds the deposit/rent comparison table. The settings page holds the Cost settings and the sheet connection. In the Tracking sheet, each Saved listing is one row with its cost columns (Removed listings stay, greyed out and struck through), and the Summary tab collects the cheapest listings, per-neighbourhood figures, the cost assumptions and charts.

<p align="center">
  <img src="docs/screenshots/divar-list-light.png" alt="List page with Alonak bands, light theme" width="49%">
  <img src="docs/screenshots/divar-list-dark.png" alt="List page, dark theme" width="49%">
</p>
<p align="center">
  <img src="docs/screenshots/divar-detail-light.png" alt="Detail page panel for a fixed-split listing" width="32%">
  <img src="docs/screenshots/divar-convertible-light.png" alt="Detail page panel for a Convertible listing" width="32%">
  <img src="docs/screenshots/divar-convertible-dark.png" alt="Convertible listing panel, dark theme" width="32%">
</p>
<p align="center">
  <img src="docs/screenshots/settings-light.png" alt="Settings page, light theme" width="40%">
  <img src="docs/screenshots/settings-dark.png" alt="Settings page, dark theme" width="40%">
</p>
<p align="center">
  <img src="docs/screenshots/sheet-listings.png" alt="Tracking sheet: the listings tab" width="98%">
</p>
<p align="center">
  <img src="docs/screenshots/sheet-summary.png" alt="Tracking sheet: the Summary tab" width="98%">
</p>

## Install (for users)

Alonak is not on the Chrome Web Store. You install it from a zip file:

1. Download the latest `alonak-<version>-chrome.zip` from the [Releases page](https://github.com/amir-yaghoubi/alonak/releases), or build it yourself (see [Development](#development)).
2. Unzip it into a folder you will keep. Chrome loads the extension from this folder, so do not delete it.
3. Open `chrome://extensions` and turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the unzipped folder.
5. Open a rental search on Divar, for example `https://divar.ir/s/tehran/rent-apartment`. The bands appear on the cards.

To update, unzip the new build over the same folder and click the reload icon on the extension's card in `chrome://extensions`.

### Cost settings

Click the Alonak icon in the toolbar to open the settings page. Under **تنظیمات هزینه** (Cost settings) you set:

| Setting | Meaning | Default |
|---|---|---|
| مدت اجاره (Lease term) | How many months you expect to rent | 12 |
| سناریوی نرخ دلار (Dollar rate scenario) | Toman per dollar now, in 6 months, and in 12 months. This is the only source of inflation in the model. | 293,000 / 450,000 / 600,000 |
| کمیسیون (Commission) | The customary rate: the Deposit is converted to rent (every 1M toman of Deposit counts as 30,000 toman of rent) and added to the Monthly rent; you pay a third of that, plus VAT. Set the share to 0 for a Listing without an agent. | 3% a month (30,000 per 1M), a third, 10% VAT |

Every figure on Divar updates when you save. If a sheet is connected, its cost columns are recalculated too.

## Set up the Tracking sheet

You only need this if you want to save Listings. It takes about ten minutes, once. The full guide is in Persian: [docs/setup-guide.md](docs/setup-guide.md). The short version:

1. **Copy the template sheet.** Open [this link](https://docs.google.com/spreadsheets/d/1Ul_sLVXWgpGFmM1V8h787961i8bx2dpDs-eASvuxdK4/copy) and click **Make a copy**. The Alonak script is copied with it. To check, open **Extensions > Apps Script** in your copy: there should be a `Code.gs` file starting with `// Alonak Tracking sheet script`. If it is missing, paste it in as described in [Update the script](#update-the-sheet-script).
2. **Run setup.** Reload the sheet. An **آلونک** menu appears. Click **آلونک > راه‌اندازی** (Setup).
   - The first time, Google asks for permission. Pick your account. On the "Google hasn't verified this app" screen, click **Advanced**, then **Go to … (unsafe)**, then **Allow**. The script is yours, so Google has not reviewed it. It only touches this sheet, and it sends data nowhere except back to your extension.
   - Run **راه‌اندازی** again if the first run only asked for permission. A dialog shows a **secret**. Copy it.
3. **Deploy the script as a web app.** In **Extensions > Apps Script**, click **Deploy > New deployment**. Click the gear next to **Select type** and choose **Web app**. Set exactly:
   - **Execute as: Me**
   - **Who has access: Anyone**

   Click **Deploy** and copy the **Web app URL**. It starts with `https://script.google.com/macros/s/` and ends with `/exec`.
4. **Connect the extension.** Open the Alonak settings page. Under **اتصال به شیت پیگیری** (Tracking sheet connection), paste the `/exec` URL and the secret, then click **تست اتصال** (Test connection). When it says `وصل است به «<your sheet>»`, you are done.

If the test fails:

| Message | What to do |
|---|---|
| `رمز اشتباه است.` (wrong secret) | Get the secret again from **آلونک > راه‌اندازی**. Choose "No" to see the current secret instead of making a new one. |
| `استقرار اسکریپت درست تنظیم نشده` (deployment misconfigured) | One of the two settings in step 3 is wrong, or the URL does not end in `/exec`. Check **Deploy > Manage deployments**. |
| `نسخهٔ اسکریپت شیت … با افزونه نمی‌خواند` (script version mismatch) | The sheet's script is too old. Update it (below). |
| `به اسکریپت شیت نرسیدیم` (could not reach the script) | Check your internet connection and try again. |

### Update the sheet script

When a new Alonak version needs a newer script:

1. Download `Code.gs` from the same release on the [Releases page](https://github.com/amir-yaghoubi/alonak/releases), or build it with `pnpm build:script` (output: `dist/apps-script/Code.gs`).
2. In **Extensions > Apps Script**, replace the whole content of `Code.gs` with the new file and save.
3. Click **Deploy > Manage deployments**, click the pencil (Edit), set **Version** to **New version**, and click **Deploy**. The `/exec` URL stays the same.

   Do not create a **New deployment**: it gives you a new URL, and you would have to enter it in the extension again.
4. Click **تست اتصال** in the extension's settings.
5. If the Summary tab shows `—` for some assumptions (after the Commission settings changed in sheet version 2.0), run **آلونک > قالب‌بندی شیت** once to rebuild it.

**آلونک > قالب‌بندی شیت** (Format sheet) applies the layout, colours, number formats and a Summary tab. It is safe to run again and does not change your data.

## Development

### Requirements

- Node.js 22 or newer
- pnpm 11 (`corepack enable` picks up the version pinned in `package.json`)
- Google Chrome or Chromium

### Getting started

```sh
pnpm install     # also runs `wxt prepare` and installs the pre-commit hook
pnpm dev         # starts WXT in watch mode and opens Chrome with the extension loaded
```

To load a production build by hand instead:

```sh
pnpm build       # writes .output/chrome-mv3
```

Then use **Load unpacked** in `chrome://extensions` and pick `.output/chrome-mv3`.

### Scripts

| Command | What it does |
|---|---|
| `pnpm dev` | Dev server with auto-reload (WXT) |
| `pnpm build` | Production build into `.output/chrome-mv3` |
| `pnpm zip` | Builds and writes `.output/alonak-<version>-chrome.zip` for sharing |
| `pnpm typecheck` | `wxt prepare`, `svelte-check` (warnings fail) and `tsc --noEmit` |
| `pnpm test` | Runs the Vitest suite once |
| `pnpm build:script` | Bundles `apps-script/` into one `dist/apps-script/Code.gs` to paste into the sheet's script editor |
| `pnpm check:divar [token …]` | Fetches a few live Divar Listings and fails if any no longer parse. Hits the network; not part of the pre-commit hook. |
| `pnpm fixtures:capture name=token …` | Records live Divar responses into `tests/fixtures/divar/` (contact data removed). `--html` captures the Detail page HTML, `--strip-optional` drops optional fields. |

The pre-commit hook runs `pnpm typecheck` and `pnpm test`.

### CI and releases

- **CI** ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs on every push to `main` and every pull request: typecheck, tests, `pnpm zip` and `pnpm build:script`. The zip and `Code.gs` are kept as a workflow artifact for 14 days.
- **Release** ([.github/workflows/release.yml](.github/workflows/release.yml)) runs when a `v*.*.*` tag is pushed. It checks that the tag matches `version` in `package.json`, runs the same checks, and publishes a GitHub release with `alonak-<version>-chrome.zip` and `Code.gs` attached. Tags with a suffix, such as `v0.2.0-beta.1`, become pre-releases.

To cut a release:

1. Work through [docs/release-checklist.md](docs/release-checklist.md).
2. Bump the version and tag it in one step: `npm version 0.2.0 -m "release: v%s"` (this edits `package.json`, commits and creates the tag `v0.2.0`).
3. Push the commit and the tag: `git push origin main --follow-tags`.

### Project layout

```
entrypoints/
  background.ts         service worker: Divar fetch queue, sheet writes, outbox retry, badge
  divar.content/        content script injected on divar.ir
  options/              settings page (Svelte)
src/
  cost/                 cost model: Real cost, Convertible ranges
  divar/                Divar parsing, page detection, fetch queue, broken-state diagnostics
  sheet/                Tracking sheet client, outbox, price-change detection, recompute
  settings/             Cost settings storage and defaults
  ui/                   Info card components (List band, Detail panel)
  shared/sheetSchema.ts sheet columns, `_meta` keys and SCHEMA_VERSION, shared with the script
apps-script/            Google Apps Script bound to the Tracking sheet
scripts/                build-script, check-divar, fixtures-capture
tests/                  Vitest tests and recorded Divar fixtures
public/fonts/           Vazirmatn (OFL)
```

### Docs

- [CONTEXT.md](CONTEXT.md): the domain glossary (Listing, Deposit, Real cost, Tracking sheet, …).
- [docs/setup-guide.md](docs/setup-guide.md): the user-facing sheet setup guide (Persian), including how to build the template sheet.
- [docs/release-checklist.md](docs/release-checklist.md): the manual checks to run before sharing a build.
- `docs/agents/`: conventions for coding agents (issue tracker, triage labels, domain docs).

## License

The Vazirmatn font is under the SIL Open Font License; see [public/fonts/Vazirmatn-OFL.txt](public/fonts/Vazirmatn-OFL.txt).

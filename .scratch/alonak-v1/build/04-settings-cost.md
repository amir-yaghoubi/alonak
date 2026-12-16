# Settings page: Cost settings

Status: resolved
Blocked by: 01
Spec: §3.1, §6 (`costSettings`, versioned with migrations), §7.1, §7.2, §5.3 item 8 (amber stamp in the footer), §10 (`options_ui`, the action opens the page)

## What to build

- A full-tab options page (Svelte, RTL, Persian). The toolbar action opens it, and so does the Info card footer's Cost settings link.
- The Cost settings form:
  - one `ذخیره` button, a dirty indicator and discard;
  - inline validation with the §3.1 bounds;
  - Persian, Arabic-Indic and Latin digit input, reformatted on blur;
  - the dollar hint `= ۲۹۳ هزار تومان`;
  - the Commission no-agent hint;
  - `بازگشت به پیش‌فرض` with confirmation.
- `dollarEditedAt`:
  - bumped only by an r0/r6/r12 change;
  - shown as relative time + the Jalali date;
  - amber after 30 days, on the page and in the card footer.
- `costSettings` gets a version field and a migration hook.
- Leave placeholder sections for the Tracking sheet connection (06) and the Divar status (05).

## Acceptance criteria

- Saving valid settings updates open Info cards live. An invalid field blocks save.
- Table tests cover input parsing and validation.
- Reset restores the defaults and makes the stamp amber, since the defaults are older than 30 days.

## Comments

- 2026-12-16: Done on branch `impl/04-settings-cost`.
  - Pure form logic in `src/settings/costForm.ts` (parse/validate per field with the §3.1 bounds, blur formatting, dollar hint, dirty check, `applySave` stamp rule, `resetToDefaults`) and `src/settings/stamp.ts` (relative days + Jalali date via `Intl` `fa-IR-u-ca-persian` in Asia/Tehran, amber when more than 30 days old). Both built test-first with table tests.
  - Percent fields are typed as percent (`۰٫۵`, `25%`, `۱۰٪`) and stored as fractions. The Deposit commission rate accepts at most two decimals (step 0.01); the other rates take any decimal in range. Integer fields reject decimals.
  - `costSettings` now has `COST_SETTINGS_VERSION` (1) and `COST_SETTINGS_MIGRATIONS` passed to WXT's `defineItem`; WXT keeps the version in `costSettings$`. A test checks the version meta is written and the migrations map covers 2..VERSION.
  - The page lives in `entrypoints/options/`: `App.svelte` (shell), `CostSettingsSection.svelte`, and placeholder `SheetConnectionSection.svelte` (06) and `DivarStatusSection.svelte` (05). Base styles in `style.css` (Vazirmatn via `@font-face` from the extension origin, `prefers-color-scheme` dark).
  - Reset confirmation is inline (`بله، برگردان` / `نه`), not `window.confirm`. Reset writes storage at once.
  - When the stored value changes elsewhere (another synced browser), a clean form follows it; a dirty form keeps the renter's edits.
  - The card footer stamp gets `stale` from `assumptions()` and an amber class (`--al-amber` in `theme.css`).
  - Vitest now runs `@sveltejs/vite-plugin-svelte` with the `browser` resolve condition, so Svelte components can be mounted in happy-dom tests (`tests/cost-settings-section.test.ts`: save, invalid blocks save, blur, discard, reset, amber stamp, external change).
  - Acceptance "reset makes the stamp amber": `DEFAULTS_DATE` is 2026-12-16 (today), so right after a reset the stamp reads "امروز", not amber. It turns amber on its own 30 days after `DEFAULTS_DATE`; tests cover that with a later clock. The date was not backdated, since it records when the default figures were set.
  - Checked in headless Chromium: the built `options.html` renders the form RTL with defaults, hints and the stamp.
- Unverified:
  - Clicking the toolbar action and the card footer link (both use `runtime.openOptionsPage`, unchanged from 01).
  - Live update of an open Info card on divar.ir after saving on the page (covered for the storage item and the panel's watch in tests, and by 01's headless check of a direct storage write).
  - Dark theme and Vazirmatn rendering of the page by eye; keyboard and screen-reader pass.
  - Real `storage.sync` across two browsers.

# Release checklist and first full run

Status: resolved
Note: human run pending
Blocked by: 05, 08, 09, 10
Spec: §11 (release checklist), §8.4 (script version check), §13

## What to build

- Agent: write `docs/release-checklist.md` with the eight steps of spec §11, each with its expected result. Add a `pnpm build` + zip step for sharing the unpacked build.
- Human: run the checklist end to end on live Divar and the test Tracking sheet, from a clean Chrome profile. File any failure as a new build issue. Record the results and any §13 unknown that got answered (rate limits, rare value shapes, template copy behaviour) as a comment here.

## Acceptance criteria

- Every checklist step passes, or has a filed issue.
- The first build is shared with a friend.

## Comments

- 2026-12-16: Agent part done on branch `impl/11-release-checklist`. **The Human run is still pending**; the status is resolved only for the Agent part.
  - `docs/release-checklist.md`: spec §11's eight steps, each with its expected result, in order, plus a step 0 (typecheck, tests, `pnpm build:script`, the test Tracking sheet) and a "Placeholders to fill before sharing" list (`SETUP_GUIDE_URL`, `DEFAULT_UPDATE_URL`, `TEMPLATE_COPY_LINK`).
  - The pending or unverified items from tickets 01–10 are sub-steps of the step they belong to: dark theme by Divar's own toggle, Vazirmatn, SPA Back/Forward, narrow layout, the live 429 recovery, the badge and fallback marker, clipboard, `RELEASE_VERSION`, the Convertible table, the real Apps Script round-trips (`HYPERLINK`, apostrophe guard, `Date` cells, price history, hidden `_meta`), the recompute banner, the outbox alarm, the comparison line, and the template-copy question for ticket 06. Spec §13 unknowns are marked where the run can answer them.
  - Sharing: the `zip` script (`wxt zip`) already existed; `pnpm zip` was run and wrote `.output/alonak-0.1.0-chrome.zip` (197 kB). Step 8 loads it unpacked in a clean profile.
  - Not in the run, listed at the end of the checklist: Firefox, `storage.sync` across browsers, keyboard and screen-reader pass, `pnpm dev`.
  - `pnpm typecheck` is clean and 630 tests pass.

# Spec and implementation-issue slicing

Type: grilling
Status: resolved
Blocked by: 11, 12, 13, 14

## Question

How is the destination written up: what goes in `.scratch/alonak-v1/spec.md` (structure, which ticket answers it gathers, what it leaves to implementation), and how is the build cut into implementation issues under `.scratch/alonak-v1/issues/` as vertical slices? A starting proposal from the map: a card with Real cost on Detail pages first, then List pages, then the settings page, then the Tracking sheet sync (template, script, save/Note, outbox, recompute). Decide the slices, their order and blocking, and which are AFK vs. need the human (e.g. creating the template sheet).

## Answer

Resolved 2026-12-16 by grilling.

- **Spec form**: [`spec.md`](../spec.md) is self-contained. It gathers every ticket answer with the later comment amendments folded in, cites its source tickets per section, and links `CONTEXT.md` rather than repeating the glossary. If the spec and a ticket disagree, the spec wins.
- **Where build issues live**: [`build/NN-<slug>.md`](../build/), numbered from 01, outside `issues/`, so wayfinder frontier scans never pick them up. Status uses the triage labels (`ready-for-agent` / `ready-for-human`). The tracker doc notes this exception.
- **Slices and blocking**:
  1. Detail tracer. It brings the scaffold, test setup, pre-commit hook and `fixtures:capture`.
  2. Convertible Listings and price sentinels on Detail (blocked by 1).
  3. List page band (blocked by 2).
  4. Settings page: Cost settings (blocked by 1).
  5. Divar broken state, plus `check:divar` (blocked by 3, 4).
  6. Tracking sheet connection: script, template and `ping` (blocked by 4). HITL.
  7. Save, unsave and Note (blocked by 3, 6).
  8. `recomputeAll` (blocked by 7).
  9. Price change (blocked by 7).
  10. Comparison line (blocked by 7).
  11. Release checklist and first run (blocked by 5, 8, 9, 10). HITL.
- **Ownership of the items left by the Testing strategy ticket**:
  - test setup, pre-commit hook and `fixtures:capture`: slice 1;
  - `check:divar`: slice 5;
  - `docs/release-checklist.md`: slice 11.

  The Comparison line is slice 10, after the sync slice (7).
- **Apps Script build**: TypeScript `apps-script/core.ts` (pure) + `adapter.ts` + `entry.ts`. `pnpm build:script` bundles them with esbuild into one `dist/apps-script/Code.gs` that exposes the globals by assignment. It is pasted by hand, with no `clasp`. The key ↔ header map is shared with the extension in `src/shared/sheetSchema.ts`. Schema version starts at 1.0, because the pre-release minor bumps are folded in.
- **HITL vs AFK**: only slices 6 (template sheet, deploy, authorization) and 11 (release run) need the human. `fixtures:capture` is AFK: research found live Divar reachable anonymously from the agent's network.

## Comments

- 2026-12-16: The Testing strategy ticket (13) leaves two questions to this ticket.
  - How the Apps Script core and its `SpreadsheetApp` adapter are built into the single script file that the template sheet ships.
  - Which slices own the following:
    - the test setup (`WxtVitest`, happy-dom, the fixtures directory);
    - `pnpm fixtures:capture`;
    - `pnpm check:divar`;
    - the pre-commit hook;
    - `docs/release-checklist.md`.
- 2026-12-16: The Comparison against Saved listings ticket (14) adds one Detail panel line: a rank by Real monthly cost among Saved listings. It depends on the saved-state cache and the cost model, so it belongs in or after the slice that brings the Tracking sheet sync.

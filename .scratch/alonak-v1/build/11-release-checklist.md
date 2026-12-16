# Release checklist and first full run

Status: ready-for-human
Blocked by: 05, 08, 09, 10
Spec: §11 (release checklist), §8.4 (script version check), §13

## What to build

- Agent: write `docs/release-checklist.md` with the eight steps of spec §11, each with its expected result. Add a `pnpm build` + zip step for sharing the unpacked build.
- Human: run the checklist end to end on live Divar and the test Tracking sheet, from a clean Chrome profile. File any failure as a new build issue. Record the results and any §13 unknown that got answered (rate limits, rare value shapes, template copy behaviour) as a comment here.

## Acceptance criteria

- Every checklist step passes, or has a filed issue.
- The first build is shared with a friend.

# 161. The full run records the coverage map when it is ten commits old (R-194)

- Status: **accepted (by owner, 2026-10-20, in conversation)**: Q86 of `docs/reviews/2026-10-20-decisions.md`, "measure first; if the cost is real, record when the map is ≥ 10 commits old", answered before the measurement it asked for, which is below; superseded by ADR 205 (the map and its recording retired)
- Date: 2026-10-20
- Amends: ADR 134 (`docs/process.md` step 8, which holds the mechanism ADR 042 decision 2 began: when the full run records the coverage map)

## Context

`verify:fast` chooses the end-to-end tests a change can affect from a map of the source lines each test ran; the full run recorded that map on every run, in Chromium, starting and stopping JS coverage around each test. A map is trusted for 20 commits (`MAX_MAP_AGE`); past that the chooser runs everything. R-194 suspected recording was most of why Chromium's tests cost more than WebKit's.

Measured on 2026-10-20 (the Mac, the built app, Chromium only, 261 tests, recording off and on twice, alternating): off 126 s and 127 s wall, 464 s and 472 s summed; on 179 s and 170 s wall, 675 s and 641 s summed. Recording costs about 48 s of wall time and 190 s summed per run (40%), the median test 1.7 s → 2.4 s.

## Decision

1. **The full run records the map when the map is at least `RECORD_MAP_AT` commits old** (half `MAX_MAP_AGE`, so 10, derived from it), or when there is none to age: no map yet, or one whose commit isn't an ancestor of the commit under test. Otherwise it keeps the map and says so (`verify:commit: the coverage map is N commits old: kept, not recorded`).
2. **Everything else is as before:** a docs-only run records nothing; a run whose end-to-end step failed keeps the old map; the full run still runs every test, so an older map costs `verify:fast` some precision, never safety.

## Where this lives

`RECORD_MAP_AT` in `scripts/test-impact/paths.ts`; `fullRunSteps(plan, mapAge)` in `scripts/test-impact/analysis.ts` (`analysis.test.ts`: records at 10, not at 9); `scripts/verify-commit.ts` reads the map's age (`mapAge`, `gather.ts`). `docs/process.md` step 8.

## Consequences

Most full runs (one every few units) skip recording's cost. The map `verify:fast` reads is anywhere from 0 commits old (just recorded) to about 16 (a full run at 9 doesn't record, and the next comes a few units later), older after docs-only runs or a failed end-to-end step, which record nothing; past `MAX_MAP_AGE` the chooser runs everything, as before. An older map chooses a little more than a fresher one. The fixture seed's own cost (about 0.6 s per open in Chromium, 0.15 s in WebKit, measured the same day) is B-09's.

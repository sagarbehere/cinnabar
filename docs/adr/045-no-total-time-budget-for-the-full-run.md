# 045. No total time budget for the full run; tests that get slower are reported instead

- Status: accepted (by owner, 2026-10-01, in conversation); amended by ADR 066 (WebKit's own faults are reported beside SLOWER lines); amended by ADR 122 (`verify:fast` loses its budget too: decision 3 replaced by a trend per kind of choice); superseded by ADR 134 (the process is in `docs/process.md`)
- Date: 2026-10-01
- Amends: ADR 042 mechanism E (time budgets)

## Context

ADR 042's mechanism E set time budgets like the app's performance budget: `verify:fast` under 90 s and the full run under 6 min on the Mac (×2.5 on a slow machine), with going over reported and leading to a proposed fix. On its first day the VPS's full run went over (20 min against 15) simply because the suite has 332 end-to-end runs, and `verify:fast` went over (154 s against 90) because a change touched shared ground and everything ran, as designed. The owner pointed out that the full suite will keep growing as tests are added, so a fixed total works against normal growth and its warning would soon show on every run and be ignored.

What the budget did catch that day was worth keeping: one WebKit test that took 30 s instead of its usual 2 s.

## Decision

1. **The full run has no total time budget.** Its time and the time per end-to-end test are shown as a trend in `npm run test:report`, for information.
2. **Tests that get slower are reported instead.** After a full run, any test that took more than 3× its usual time *and* more than 5 s longer is reported (`verify:commit: SLOWER: …`) and listed in `npm run test:report`. "Usual" is the median of that test's duration, in the same browser, over its last 10 runs on the same machine (the machines differ a lot), counted once it has 3.
3. **`verify:fast` keeps its budget, only when it chose some tests.** That tier sits in the loop before every commit and should stay roughly flat as the suite grows, since it runs only what a change affects; if it creeps up then, the choosing isn't doing its job. When it runs everything (shared ground, no map) or nothing (docs only), it isn't held to the budget. The budget stays 90 s on the Mac, ×2.5 on a slow machine.
4. **When the full run gets slow enough to hurt, the remedy is to speed it up, not to cap it:** more workers, sharding across machines, or CI taking over the background run (ADR 042's "Revisit if", Phase 4).

## Consequences

- No warning on every full run as the suite grows; a stalled or newly slow test still shows up, on the run where it happens.
- The report's slowdown check needs a few runs of history per test and machine before it says anything about a new test.
- The run log keeps a `budget` per run; full runs record 0 (none).

## Revisit if

Slowdowns go unnoticed because each step is under 3× (then: compare against a longer history, or a lower factor), or the full run's growth starts delaying the end of sessions (then: decision 4).

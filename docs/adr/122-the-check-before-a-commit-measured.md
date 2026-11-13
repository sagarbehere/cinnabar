# 122. The check before a commit, measured: no fixed 90 s budget, one structural check per commit, the type-aware lint in the full run, no repeats between full runs

- Status: **accepted (by owner, 2026-10-16, in conversation)**: decisions 1–4 as proposed.; superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 205 (the last pass keyed by HEAD)
- Date: 2026-10-16
- Amends: ADR 042 mechanism E and ADR 045 decision 3 (the `verify:fast` budget); ADR 054 (what the `pre-commit` hook runs); ADR 046 (where `arch:check`'s type-aware rule runs); ADR 097 (`no-floating-promises` on every test file, kept, run in the full run)

## Context

The owner asked (2026-10-16) where `verify:fast`'s 90 s budget came from, and whether it still fits. It came from ADR 042 (2026-10-01) as an example ("`verify:fast` under 90 s"), when the suite was smaller; ADR 045 dropped the full run's budget and kept this one. Nobody measured it again. Measured on the Mac this session:

**verify:fast's run times** (`~/.cache/cinnabar/test-impact/runs.jsonl`, this Mac, 30 days):

| What it chose | Runs | Median | 90th percentile |
|---|---|---|---|
| only docs | 55 | 1 s | 1 s |
| code, but no end-to-end test (`none`) | 44 | 24 s (126–133 s since 2026-10-14) | 128 s |
| some end-to-end tests | 23 | 134 s | 201 s |
| the whole suite (before ADR 121 ran it; since then checks only) | 359 | 203 s (120–137 s since ADR 121) | 263 s |

So since 2026-10-14 **the floor is about 125 s**: the checks and the unit tests, with no end-to-end test at all. The "over its time budget" line printed on every one of this session's runs; a warning that always fires says nothing.

**Where the floor goes:**
- `verify:quick`'s unit tests: 5.5 s (1348 tests). Type check: about 6 s. Lint, `spec:check`, `docs:check`: about 3 s.
- `arch:check`: 108–114 s, of which the structural ESLint pass (`eslint -c eslint.arch.config.js` over `apps packages scripts tests`) is 106 s uncached. Split by measuring each half of its config alone:
  - every rule that needs no type information (size limits, complexity, the restricted imports and globals, 560 files): **4 s**;
  - the one type-aware rule, `@typescript-eslint/no-floating-promises` (ADR 046, ADR 097; 519 files, each through its TypeScript project): **103 s**.
- The everyday lint (`eslint.config.js`) has no type-aware rule, so this is the only place promises are checked.

**ESLint's cache doesn't fix it safely.** With `--cache`: a cold run 114 s, a warm run 1 s, a warm run after changing one core file 1 s. But measured with two scratch files: when `a.ts`'s `work()` changes from returning `void` to returning a `Promise`, the unchanged `b.ts` that calls `work();` gets 0 floating-promise messages from the cached run and 1 from an uncached run. The cache keys on a file's own content, and a type-aware result depends on other files. So the cache would hide exactly the class the rule exists for.

**`arch:check` runs twice per commit.** verify:fast runs it (inside `verify:quick`), and the `pre-commit` hook runs it again on the same tree: 114.5 s and 108.8 s in this session's hook output. The hook already trusts verify:fast's pass on the exact tree for everything else (`verify-fast-passed`, ADR 054). One commit this session cost about 170 s of verify:fast plus about 115 s of hook, so **about 210 s of each commit was the same 103 s check, twice**.

**verify:fast repeats earlier units between full runs.** It chooses from the diff between the coverage map's commit and the working tree (ADR 042), because the map's line numbers belong to that commit. Under ADR 121 the map is renewed only per batch of 2–4 units, so each unit after the first re-runs the earlier units' choices. This session: R-104 and R-105 changed no file any end-to-end test loads, and each ran R-103's 39 end-to-end tests and the 97 snapshots again (180 s and 170 s against 118–121 s for runs that chose none): **about 55 s per unit, growing with the batch**.

**What the type-aware rule catches.** Its class is real: two un-awaited `fc.assert` calls made property tests pass without running (found by hand in R-09a, `docs/guidance-log.md` 2026-10-12, which led ADR 097 to check every test file), and the 2026-10-01 review added the rule against failures swallowed behind `void`. 11 old cases are baseline debt (R-121, Q67: removed now). It's worth keeping; the question is only where in the cycle.

## Decision

1. **No fixed time budget for verify:fast.** `FAST_BUDGET_SECONDS` and its "over its time budget" line go. Instead `npm run test:report` shows verify:fast's median time for each kind of choice (docs, none, some) over the last 30 days with its trend, and a line when a kind's median of the last 7 days is more than 25% above its 30-day median (a regression worth a look, as SLOWER is for a test). ADR 045's reasoning (a total budget becomes a wish that's always over) now covers this tier too.
2. **`arch:check` once per commit.** The `pre-commit` hook drops its `arch-check` step when verify:fast passed on exactly the tree being committed (the `verify-fast-passed` gate refuses the commit otherwise, so the step can only repeat a pass). It saves about 110 s per commit and catches nothing less: same tree, same check.
3. **The type-aware rule runs in the full run, not before each commit.** verify:fast's `arch:check` runs every rule but `no-floating-promises` (4 s for that pass instead of 106 s); the full run's `arch:check` runs all of them, against the same baseline. Two details for the build:
   - the baseline counts per rule and file; a run without the rule leaves that rule's counts as they are (never reads as 0, never lowers the baseline);
   - a floating promise is then found by the batch's full run, 2–4 units later instead of before the commit, and bisected by commit as ADR 121 decision 2 says. The review checklist (item 5, swallowed errors) still asks for it in every unit.
   - Not chosen: linting with types only the changed files and the files that import them (measured: 3 s for four files across three projects). It would keep the check before the commit, but needs the importers' closure and merging per-file counts with the last full run's, more tooling of the kind ADR 121 counted. Worth it only if the full run starts finding floating promises often.
4. **verify:fast doesn't repeat what it already passed.** After a pass it records the tree it passed on. The next run leaves out of its choice every file whose content is the same as in the tree of the last pass that ran its own choice (built: a pass that left the whole suite to the full run, or ran the docs checks alone, tested no app code, so it doesn't count; review F1 of 448b139), and chooses from the rest exactly as now (a file still changed since the last pass keeps its full diff from the map's commit, so the map's line numbers still apply). A test an earlier unit chose is still chosen when a later change touches what it covers. The snapshots follow the same files. A spec change chooses tests by their spec IDs only alongside app code (ADR 048 decision 8), so a spec edited after its code passed chooses none, as a spec edited alone does today. The full run is unchanged.

## Expected effect (to measure after the build)

- A commit of code that chooses no end-to-end test: from about 125 s (verify:fast) + 110 s (hook) ≈ 4 min to about 25 s + a few seconds.
- A commit that chooses some end-to-end tests: the checks' 125 s → about 25 s, plus only its own tests.
- The full run: unchanged (it already runs everything, the type-aware rule included).

## Where this lives

- Decision 1: `scripts/test-impact/paths.ts` (`FAST_BUDGET_SECONDS` removed), `scripts/verify-fast.ts`, `scripts/test-report.ts` (the per-kind medians and trend, from `fastTrends` in `scripts/test-impact/analysis.ts`); CLAUDE.md's Done checklist already asks for the test report's time and trend.
- Decision 2: `lefthook.yml` (`arch-check` step) and `scripts/commit-gate.ts`.
- Decision 3: `eslint.arch.config.js` (the type-aware blocks behind one switch), `scripts/arch/collect.ts` and `scripts/arch/check.ts` (a rule not run keeps its counts), `scripts/verify-fast.ts` (asks for the fast pass), `scripts/verify-commit.ts` (the full pass); `docs/architecture.md` §6.
- Decision 4: `scripts/test-impact/gather.ts` (the last passed tree, from the run log), `scripts/test-impact/choose.ts` (the filter), with tests in `choose.test.ts`.

## Sync impact

None.

## Consequences

- Before each commit: the checks and unit tests in about 25 s, plus the end-to-end tests the change itself can affect.
- A floating promise is caught a batch later than today; every other check runs where it does now.
- `test:report` warns on a real slowdown instead of printing an over-budget line every run.

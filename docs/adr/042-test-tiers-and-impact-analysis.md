# 042. Tests in two tiers: affected tests before a commit, everything after; tests chosen by recorded coverage

- Status: accepted (by owner, 2026-10-01, in conversation: mechanisms A–E, Chromium only before a commit, a map at most 20 commits old, everything when more than 50% is chosen); amended by ADR 045 (no total time budget for the full run; tests that get slower are reported); amended by ADR 048 (the chooser's holes, docs-only runs, retries); amended by ADR 051 (the performance budget runs alone, in the full run only); amended by ADR 054 (the commit hook checks that verify:fast passed); amended by ADR 058 (`tests/e2e/support.ts` split by job and no longer shared ground; the chooser follows what a spec loads in Node); amended by ADR 062 (removed text from code counts only if it looks like shown words, matched as whole words); amended by ADR 065 (the tiers never run at once on a machine); amended by ADR 067 (both tiers check that the browsers launch before their end-to-end steps); amended by ADR 070 (a test that failed in 0 ms never started: not an escape, not flaky); amended by ADR 121 (verify:fast leaves a whole-suite choice to the full run; the full run per batch of units); amended by ADR 122 (no fixed `verify:fast` budget, a trend per kind of choice; no repeats between full runs); superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 161 (the map recorded once 10 commits old); amended by ADR 205 (mechanism A and the chooser retired)
- Date: 2026-10-01
- Amends: the owner's rule of 2026-09-29 in CLAUDE.md (when a full `npm run verify` must pass)

## Context

`npm run verify` runs everything: type and lint checks, 328 unit tests (~3 s), 332 end-to-end runs (166 tests in Chromium and in WebKit, ~2.3 min on the Mac with 4 workers, ~11 min on the VPS) and 70 visual snapshots (~50 s). On the Mac it takes 4–5 minutes and runs before every commit; on the VPS the owner already chose, on 2026-09-29, a quick tier before each commit and the full run in the background after it. The end-to-end suite grows with every feature, and most of a commit's runs test code the commit didn't touch: a one-word label change ran all of it. The owner asked on 2026-10-01 for a smarter scheme, chose three parts of it (tiers, choosing end-to-end tests by recorded coverage, skipping what can't be affected), and asked for the scheme to watch and improve itself.

## Decision

1. **Two tiers, on both machines.**
   - **Before each commit: `npm run verify:fast`.** The checks (generated files, types, lint, dependency rules, CSS lint), all unit tests, `spec:check` and `docs:check`, then the end-to-end tests the change affects (decision 2) in Chromium only, and the visual snapshots only when the change touches `packages/ui` (components, stories, `tokens.css`).
   - **After each commit: the full run** (since ADR 121: after about every 6 units of product code, 2–4 until 2026-10-20, and before a session ends; and verify:fast leaves a whole-suite choice to it). `npm run verify:commit` runs the whole `npm run verify` (every end-to-end test in both browsers, every snapshot) on that commit in a separate checkout, in the background, as on the VPS today. A failure is reported to the owner at once and fixed next. A session still ends only when a full run has passed on its last commit.
2. **End-to-end tests are chosen by recorded coverage (test impact analysis).**
   - **Recording:** every full run records, for each end-to-end test, which source files in the repo ran while it did, using Chromium's JavaScript coverage. With the dev server each module is its own URL, so URLs map straight to files; the VPS's built app maps back through its source maps. The map is saved per machine in `.cache/test-impact/` (not committed), with the commit it was recorded on.
     - **Correction (2026-10-15, R-33):** in `~/.cache/cinnabar/test-impact/`, or `TEST_IMPACT_DIR` (`scripts/test-impact/paths.ts`).
   - **Choosing:** for a change (the diff from the map's commit to the working tree), run the tests that ran any changed file; the tests in changed test files; the tests whose files mention text the change removed or edited (tests find buttons and fields by their visible names, so a label change selects the tests that use that label); and the tests named after spec IDs whose rules changed in `docs/spec/`.
   - **Running everything instead,** when in doubt: no map yet, or one more than 20 commits old; a change to shared ground (`package.json` or the lock file, Playwright or Vite config, `tests/e2e/support.ts`, `tests/fixtures/`, the storage schema, `tokens.css`, `index.html`); or when the choice comes out above 50% of the suite, where choosing saves little.
   - `verify:fast` prints what it chose and why, so a run can be checked by eye.
3. **Skipping what can't be affected.** A change only to `docs/` (outside `docs/spec/` and `docs/generated/`) runs `docs:check` and `spec:check` only. A change only to test files runs those tests, plus the checks. The background full run skips a commit too when everything it changed since the last commit whose full run passed is in `docs/`: the code is the same, and the fast tier already ran the docs and spec checks (the owner, 2026-10-01, after two full runs for docs-only commits). The session rule then reads: the last commit that changed more than docs has passed its full run.
4. **CLAUDE.md** changes with this ADR: "`npm run verify` must pass before you say you're done" becomes the two tiers above, for both machines.
5. **Watching and improving itself:** mechanisms A to E, chosen by the owner; F is for later.
   - **A. Escapes:** every test that fails in the full run but wasn't chosen before the commit is an escape. It goes in a log with the commit and the changed files, and each escape leads to a fix in the choosing (a new rule or fallback) with a test for the chooser itself.
   - **B. A run log:** every run appends one line (date, machine, tier, what was chosen out of how many, how long, failures) to a local log. `npm run test:report` summarises it: time per tier and its trend, share chosen, escapes, slowest tests.
   - **C. Flaky tests:** a test that fails and then passes on the same commit is marked flaky in the log and listed until it's fixed; no automatic retries hide it.
   - **D. A test review at the end of each session:** the summary reports suite size and time, the slowest tests and any escapes or flaky tests, and proposes one improvement when there's a clear one (for example moving a check from end-to-end to unit tests, or replacing a fixed wait).
   - **E. Time budgets,** like the app's performance budget: for example `verify:fast` under 90 s and the full run under 6 min on the Mac. Going over one is reported, and leads to a proposed fix. (Amended by ADR 045: the full run has no total budget; tests that get slower are reported, and `verify:fast` is held to its budget only when it chose some tests.)
   - **F. Mutation sampling,** later: now and then, deliberately break a small piece of core logic and check that some test fails, to measure how much the tests actually catch.

## Consequences

- Most commits wait seconds to a minute instead of 4–5 minutes. Everything still runs on every commit, but in the background, so a missed test shows up within minutes, not never.
- A failure can now land in a commit and be found by the background run; fixing it next is part of the rule, not an exception.
- A small tool to build and keep correct: recording coverage, the chooser and its own tests. Coverage recording slows the full run somewhat.
- WebKit-only problems are found only by the full run.

## Revisit if

Escapes keep happening despite fixes to the chooser (then: always run the whole suite in Chromium before a commit), or CI (Phase 4) runs the full suite fast enough on every push to make the local full run unnecessary.

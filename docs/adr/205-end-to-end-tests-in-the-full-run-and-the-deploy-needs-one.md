# 205. End-to-end tests run in the full run only; a deploy needs a passing full run

- Status: accepted (by owner, 2026-11-13, in conversation: Q122 option (a), "retire the chooser; end-to-end, phone and snapshot tests in the full run before each deploy; the escape accounting fixed", and Q123, "the deploy refuses a commit with no passing full run unless overridden with a reason", of `docs/reviews/2026-11-13-architecture-review.md`); the details below the two answers (the coverage map retired with the chooser, the override's form and record, the docs-only commit after a pass) accepted (by owner's delegation, 2026-10-20), D157, D158
- Date: 2026-11-13
- Amends: ADR 042 (mechanism A, escapes, and decision 2, the chooser), ADR 048 (the chooser's rules and the snapshot step of `verify:fast`), ADR 058 and ADR 062 (the chooser's routes), ADR 103 (its strict comparison moves from `verify:fast` to the full run's snapshots; `npm run visual -- --update` keeps it), ADR 121 decision 1 (a whole-suite choice left to the full run: now every choice), ADR 122 (the last pass `verify:fast` builds on: by HEAD, not the map's commit), supersedes ADR 161 (the map's recording), ADR 174 decision 4 (the phone tests in `verify:fast`), ADR 202 decision 1 (now guarded), and `docs/process.md` steps 6 and 8 (ADR 134)

## Context

The 2026-11-13 review (R-445, R-446) measured the end-to-end chooser in `verify:fast`: since 2026-11-01 it chose the whole suite in 959 of 1,015 runs, which it leaves to the full run (ADR 121), so it ran no end-to-end test in 98% of runs, and the phone tests in 3 of about 1,960 since 2026-10-20. The escape count treated a whole-suite run as having chosen every test, so a full-run failure after one was never an escape: the figure `test:report` printed meant nothing for most commits. Recording the coverage map costs Chromium about 40% of its time in a full run every 10 commits, for 3 subset choices in three weeks. `docs/process.md` still said `verify:fast` runs the affected end-to-end tests.

ADR 202 decision 1 says a unit deploys once a full run passed on its last commit; nothing checked it, `process.md` step 8 said a deploy waits for a full run only for the service worker or the policy, and unit 9 shipped before its full run, with no end-to-end test run on its click, its cold launch or [UI-107].

## Decision

1. **`verify:fast` runs no end-to-end test, phone test or snapshot.** Before a commit: the checks and every unit test (`verify:quick`); only the docs and spec checks when only docs changed (with docs/spec, the unit tests and `arch:spec` too, ADR 048). After a pass of `verify:quick` on this HEAD, only the paths whose content differs from the tree it passed decide the plan (ADR 122, now keyed by HEAD; a file put back to HEAD's content still differs from what passed, `stillToTest`). End-to-end, phone and snapshot tests run in the full run, which runs about every 6 units, after a risky one, at a session's end, and before every deploy.
2. **The chooser and the coverage map are retired** (D157): `choose.ts`, the recording (`record.ts`, `coverage.ts`, the fixture's JS coverage), the code-syntax and import walkers that only the chooser used, the map's age in `test:report`. A run record's `mode` is `code` or `docs`; older records keep the chooser's modes, and the report names them as such.
3. **No escapes.** With no test chosen before a commit, a full-run failure is a failure, reported and fixed next; `test:report` and the full run keep "a commit no `verify:fast` tested" (ADR 054), flaky tests and slower tests.
4. **A deploy needs a passing full run** (ADR 202 decision 1, guarded): `npm run deploy:web` refuses a commit unless this machine's run log has a full run that passed on it, or on the last commit before it that changed more than docs (the full run's own rule, `fullRunPlanFor`: docs/spec changes count as docs, since they change no build). The owner may override it with `--without-full-run "<reason>"`; the reason goes into the Pages deployment's message (D158). The upload's arguments take the gate (`DeployGate`), so no deploy is made without one.
5. **The Mac app** is built from the commit the web app deployed (`docs/runbooks.md`), so the same gate covers it.
6. **ADR 103's strict comparison moves to the full run** (D159): its snapshot step compares strictly the stories that render a component changed since the last passing full run (or in the commit, with none), so a stale picture inside the default tolerance still fails before a deploy; `npm run visual -- --update` compares strictly the stories changed against what is pushed and since that same base (`strictBase`), so it rewrites every picture the full run fails that way.

## Consequences

- `verify:fast` is quicker and says plainly what it ran; a UI change's end-to-end tests run only in the next full run, so a unit that changes behaviour only end-to-end tests cover gets its full run at once (step 8's "risky" already says so).
- The full run is about 40% faster in Chromium on the runs that recorded the map.
- B-45 (the chooser's phone tests) is moot and closes.
- A deploy under load waits for its full run or says why not, in writing.

## Sync impact

None: tooling and process only.

## Amendment (accepted (by owner, 2026-11-25, in conversation: "Option 1", Q145 of the 2026-11-25 review, R-555)): a run that skipped steps doesn't count for a deploy

Off an Apple-Silicon Mac with Xcode (the VPS, CI, a contributor's machine) the full run skips the visual snapshots, the performance budgets and the Objective-C selector check, and passed all the same; the deploy gate took it as "the full run passed".

1. **The run's record says what it skipped**, per step, for a platform it can't run on.
2. **A deploy (`deploy:web`, `testflight`) counts only a full run that skipped nothing**; otherwise it asks for `--without-full-run "<reason>"`, as for a commit with no passing run, and the deployment's message keeps the reason.

*As built* (2026-11-25): one owner of what a machine can't run (`scripts/lib/machine-reach.ts`: the budgets off an Apple-Silicon Mac, the snapshots off macOS or on CI, the Objective-C selectors without Xcode's iOS SDK), asked by the steps and tests that skip and by the full run, whose record keeps `skipped` and whose report prints a `SKIPPED on this machine` line for each; `deployGate` (`deploy:web`, `testflight`) counts only a run with none (`passedFullRuns(runs, { whole: true })`), the commit gate and the full run's plan any pass.

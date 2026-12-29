# How work is done

This file is the process as it is today (ADR 134 decision 6). It supersedes the process ADRs listed at the end. A change to the process edits this file, with the owner's yes and a measured failure it fixes; ADRs are for product and architecture decisions.

## A session

- **Start:** `git pull`; read `CLAUDE.md`, `docs/progress.md`, `docs/architecture.md`, `docs/lessons.md`; then the spec files and ADRs for the task. `npm run test:report` shows the tests' health.
- **End:** a full run has passed on the session's last commit that changed more than `docs/` (or only a pin-point fix its own tests prove came after it: step 8); everything is pushed; `docs/progress.md` says where things stand (under its budget: rewrite it, don't append).
- **Two machines**, the Mac (`~/experiments/cinnabar`; the macOS app, signed with `APPLE_SIGNING_IDENTITY='Cinnabar Local Signing'` so the Keychain stops asking after each build, ADR 154; the visual snapshots) and the VPS (`~/cinnabar`; `E2E_WORKERS=2`, `E2E_SLOW_MACHINE=1`), both on `main`. Pull first, push at the end of each unit.

## A unit of work

One finding, one feature, or one fix with its guard. Commit as often as the work suggests; push at the end of the unit, after its review.

1. **Spec first** for a behaviour change (`docs/spec/*`, with its `[AREA-NN]` ID), in the same commit as the code. A code change with no spec change says `no-spec-change: <reason>` in its message (the `commit-msg` hook checks it).
2. **An ADR first** for a decision: `proposed` and shown to the owner; `accepted (by owner, <date>, in conversation)` only when the conversation settled every point. For a feature people use, its design and its critique walk each main journey step by step on each device (making one, finding it, changing it, finishing it), counting the taps or keys against the nearest action that exists (a reminder against a task); one noticeably worse than its neighbour is a finding before the ADR is accepted (the owner, 2026-12-20).
3. **Owner first:** find the concept in `docs/owners.md` and in the code; extend its owner or build it before using it.
4. **The sweep**, for a unit that fixes a bug class, builds or changes an owner, or changes a contract (lessons 1–3). Its commit message carries:
   ```
   Sweep: <the class, in a few words>
   - searched: <each command run, every form of the idea>   before: <n>   after: <n>
   - guard: <the check that now fails on a new instance, or "judgement: <the reviewer item>">
   ```
   A contract change moves every layer and caller in the same unit, or changes the type so old callers don't compile.
5. **Tests** name the spec IDs they cover (`it('[DROP-04] …')`), at the layer that owns the rule; a bug fix's test fails with the fix reverted (lesson 9).
6. **Before each commit:** `npm run verify:fast`. The `pre-commit` hook refuses a tree it hasn't passed on. It runs the checks (types, generated files, lint, formatting, `arch:check`, spec and docs checks) and every unit test (`verify:quick`); when only docs changed, the docs and spec checks (with docs/spec, the unit tests and `arch:spec` too). It leaves out files whose content its last pass on this HEAD already tested, and says what it ran and why. **No end-to-end test, phone test or snapshot runs before a commit:** they run in the full run (ADR 205). An updated snapshot needs a `visual-change: <what and why>` line in the commit message.
7. **Review**, then push (below).
8. **After about every 6 units that changed product code** (at once after a risky one: start-up, sync, the queue, behaviour only end-to-end tests cover), and before the session ends: `npm run verify:commit` in the background (the full `npm run verify` in `~/cinnabar-verify`): the only place end-to-end, phone and snapshot tests run (ADR 205). Its end-to-end tests run against the built app (`E2E_BUILT`, `tests/e2e/support/server.ts`): about 30% faster than the dev server, and under the web build's exact policy (the owner, 2026-10-19: 8 workers starved WebKit). **A deploy needs a passing full run** on its commit, or on the last commit before it that changed more than docs and a release's version bump (the owner, 2026-12-01: a commit that only moves the app's version in its one place and its copies, each changed line its old line with the new version, `scripts/lib/version-bump.ts`; the full run skips it too): `npm run deploy:web` refuses otherwise, unless the owner overrides it with `--without-full-run "<reason>"`, which the deployment's message keeps (ADR 202, ADR 205). A failure or a FLAKY line is reported at once and fixed next. A speed budget or limit sits at about twice what is measured, so a busy machine passes it and only gross slowness fails it (ADR 186's amendment); the full run stretches the test frameworks' default timeouts 5 times (vitest's test and hook, Playwright's test and expect, the replica tests'), as a timeout only catches a hang, and a budget missed while the 1-minute load is above half the cores runs again by itself once the machine is quiet (up to 10 minutes; `perf:sweep` too), or is reported UNMEASURED, to be measured again before a deploy or a session's end, never rerun by hand (ADR 217; the settings, and the variables that tune them for one run, in `scripts/lib/load-limits.ts`); one missed by a few percent is a calibration to report in a line and settle with the owner, never a bisection (the owner, 2026-11-14). Docs-only commits skip it, and so does a release's version bump, and so does a pin-point fix its own tests prove: a lone FLAKY's test fixed and rerun alone (`--retries=0`, a few times), the next regular full run covering the rest. Before starting one, ask what it can still catch (the owner, 2026-10-31). It starts only with at least 35% of the machine's memory free, records free memory and the largest processes every 30 s beside its log, and stops its own steps (a `memory` failure) if free memory falls below 10% (ADR 252: the load doesn't measure memory). The full run first checks that Playwright's browsers launch (a failure is a `browsers` step); a test that failed in 0 ms never started and isn't flaky; the full run names Vitest or Playwright processes already running when it started. There is no total time budget: tests that got slower are reported (SLOWER), with WebKit's own faults beside them and the traces of SLOWER WebKit tests kept. It runs in stages (the owner, 2026-10-31; `fullRunSteps`): verify:quick's checks side by side (ESLint's type-aware pass on the cores but four, and no more threads than free memory holds, ADR 267); then the end-to-end tests, with Evolu's tests, the shell's Rust tests (`test:rust`, a Mac's only; the owner, 2026-11-26) and then the snapshots beside them; then the performance budgets, alone, last (ADR 051). Each step's output joins the log when its stage ends. The snapshot run is parallel.

## Review before a push

Every unit that changes product code (`isCode`, `scripts/lib/paths.ts`: the source, and what ships from outside it) is reviewed before it is pushed; the `pre-push` hook refuses the push unless a review is recorded for exactly the unpushed diff (remote to `HEAD`), or for a commit in it after which no commit changes product code. How to run it, and the reviewer's checklist: `docs/reviews/commit-review.md`.

- **Model:** a fresh-context subagent on `sonnet`; on `opus` when the commits it reads have a `Sweep:` block.
- **A first pass reads the whole unpushed range. A follow-up pass** (only after a blocker or should-fix was fixed in code) reads the previous findings and the commits since the last pass, not the ones already reviewed; it is on `opus` only when those new commits have a `Sweep:` block. **Every pass reruns the sweep across the repo.**
- **A finding is fixed in the unit, or deferred.** A should-fix fixed after the review by a commit that changes no product code says so in that commit's message: `review-fixed: <F-id>`; a blocker always gets a new pass. A finding is otherwise deferred to `docs/backlog.md` with a `review-deferred: <F-id> — B-nn: <reason>` line in a commit message of the range. Disagreeing is allowed the same way (`review-deferred: F2 — not a problem because …`).
- **Record every pass:** `npm run -s review:record -- <result.json>`; it refuses a result whose `head` isn't `HEAD`, so start the reviewer after the commit. The author never edits a result.
- **Merges between the machines** carry reviewed work; a conflict resolution is part of the next push's diff, so the next review sees it.

## The checks

| Check | What it holds | Where |
|---|---|---|
| Generated files | the generated parser and docs match their sources | `npm run gen:check` |
| Types | every package, app, script and test (`tsc`, TS 7) | `npm run typecheck` |
| ESLint | size limits (400 lines per `.ts`, 500 per `.vue`, 60 per function, 4 parameters, complexity 15, depth 4), `no-floating-promises` (full run), `method-signature-style: property` (a method's parameters are checked both ways, ADR 138), no empty `catch`, no `console` in product code, no `document`/`window` in app state | `eslint.arch.config.js` |
| stylelint | colours, fonts, radii, sizes, shadows and layers only from `packages/ui/tokens.css` | `stylelint.arch.config.js` |
| Formatting | Prettier's layout for the code and hand-written JSON, rustfmt's for the Rust where cargo is installed (skipped, and said, elsewhere: `scripts/lib/format-rust.ts`) (`npm run format` writes it, ADR 215) | `npm run format:check` |
| dependency-cruiser | the layer imports | `.dependency-cruiser.arch.mjs` |
| Ownership signatures | a concept's pattern only in its owner | `scripts/arch/*signatures.ts` |
| jscpd, knip | duplicated lines; unused files and exports | `scripts/arch/collect.ts`, `knip.jsonc` |
| spec:check | every spec ID of an earlier phase has a test; spec and code change together | `scripts/spec-check.ts` |
| docs:check | generated docs current; ADR back-links; named paths and the owner map's entry points exist (Q84), and every product module (`apps/app/src`, `packages/*/src`, but tests and stories) is named by a row, its few exceptions reasoned in `UNNAMED_MODULES` (`scripts/docs-check/owners.ts`); the reading set within its total budget, and each reference document named by it | `scripts/docs-links.ts` |

`arch:check` compares counts per rule and file with `scripts/arch/baseline.json`. A count may only fall: after a fix, `npm run arch:ratchet` and commit the lower baseline. A new file meets every rule. Raising a count needs an ADR the owner accepted that names the rule (`npm run arch:check -- --raise <rule> --adr <NNN>`). A size limit is met by splitting code, never by compressing it. verify:fast's `arch:check` leaves out the type-aware `no-floating-promises` (the full run checks it), keeping the baseline's counts for it. When a count falls, the ratchet names each spec ID that is no longer tested only end to end: read those tests against their rules. A merge conflict in the baseline: take either side, then `npm run arch:ratchet` (if the other side recorded a raise in `scripts/arch/raises.json`, take its side). A rule that gives a worse result in one case gets a reasoned local exception (`docs/architecture.md` §7); three exceptions to one rule mean the rule should change.

## Hooks and guards

- `pre-commit`: types, lint, stylelint and formatting on staged files, `spec:check`, `docs:check`, and the `verify:fast` pass (`scripts/commit-gate.ts`). `commit-msg`: spec and code together. `pre-push`: the review (`scripts/review/check.ts`). Never `--no-verify`.
- The agent's `PreToolUse` hook (`scripts/review/guard.mjs`): no skipped or removed git hooks here, no hand edit of the baseline, no test tool started beside a full run, no `\b` in a `grep -E`. Its `Stop` hook runs `spec:check` and `docs:check`.
- Every test file is type-checked (a `.ts` file under `tests/` that no project includes fails `scripts/lib/paths.test.ts`), and a test name's straight apostrophe is named before the type checker runs.
- The full run holds a lock; `verify:fast`, another full run and every npm script that starts a test tool wait for it (`scripts/test-impact/tier-lock.ts`). Don't load the machine during one.

## Reviews of the code as a whole

The whole-repo review (`docs/reviews/prompt.md`, the strongest model, five read-only reviewers) at every phase exit; a scoped one of the commits since the last, after the full run, about every 6 units (`verify:commit` says when). Findings by severity (ADR 170).

## Runbooks

How to run, deploy and debug what lives outside the repo's tests: the sync relay on the VPS, the web app on Cloudflare Pages, the chaos tests. In `docs/runbooks.md`, opened when touching them.

## Videos

A video is made by `docs/video.md`'s process; its script, before recording, and its render, before the owner watches it, are each reviewed by a fresh-context expert following `docs/reviews/video-review.md` (the owner, 2026-11-29).

## Test health

`npm run test:report`: verify:fast's median time per kind of run (flagged when the last week is over 1.25× it), the full run's time and trend, tests that got slower, flaky tests, the slowest tests, review cost. The performance budgets, Node’s and the browser’s (`perf:browser`, ADR 178), run alone in the full run (ADR 051). `npm run perf:sweep` (ADR 186: every palette command at 10,000 tasks, Chromium 4× slower, both arrangements; a main-thread task over the sweep's limit fails, ADR 186 decision 4 as amended) runs alone, not in the full run: with each scoped review (its line says so), before a deploy to a device, and after a risky unit. WebKit traces are kept for tests that got slower.

## What this replaces

This file supersedes the process ADRs 042, 045, 046, 047, 048, 054, 058, 062, 065, 066, 067, 070, 078, 079, 085, 092, 097, 103, 110, 114, 115, 118, 121, 122 and 133 (ADR 134). Their mechanisms stand as described here and in the code they name; their history is in `docs/adr/`.

# 048. What the test tiers run: the chooser's holes, docs-only runs, and retries

- Status: accepted (by owner, 2026-10-02, in conversation: decisions 1–6, with decision 4 narrowed to what the dependency rules let a story import; decisions 7–9 are Q23 and Q35 of `docs/reviews/2026-10-01-decisions.md`, accepted 2026-10-01); amended by ADR 058 (decision 4: end-to-end helpers are a kind of their own, chosen by import); amended by ADR 067 (a `browsers` step before the end-to-end steps); amended by ADR 103 (the stories that render a changed component are compared strictly in the snapshot step).; superseded by ADR 134 (the process is in `docs/process.md`); amended by ADR 205 (the chooser's rules and verify:fast's snapshot step retired)
- Date: 2026-10-02
- Amends: ADR 042 decision 2 (how changed lines choose tests; when snapshots run), decision 3 (what a docs-only change runs in each tier) and mechanism C (retries)

## Context

The architecture review of 2026-10-01 found that the chooser of ADR 042 misses whole classes of change (R-38):
- A line with no generated code of its own picks nothing in a `.ts` file. Most lines of a multi-line SQL string are like that: the recorded map for `packages/storage/src/tasks-view.ts` has only the lines with `${…}`. So a change to `created_at` or `open_child_count` in `tasks_v` ran no end-to-end test.
- A pure insertion is judged by the two old lines around it, so inserting after a `}` or a blank line picks nothing.
- Code the app runs outside `src/` (`tests/perf/dataset.ts`, imported by `apps/app/src/dev.ts`) isn't seen as app code. Any path no rule knows (a new helper in `tests/e2e/`, `apps/app/public/*`) is dropped without a word.
- Snapshots run only for `packages/ui/` changes, but stories render text from core. And the full run reports a snapshot failure as "verify (see the log)", so a snapshot escape is never recorded.
- The map is written even when the run failed, so coverage stops at the failure. Files whose source map can't be loaded are dropped silently.
- Test ids are `sha1(file:line)`, so two tests made in one loop would overwrite each other's coverage.

The decisions on the review (Q23, Q35) also changed two parts of ADR 042: what a docs-only change runs, and retries.

## Decision

**Choosing tests from a change (amends ADR 042 decision 2).**

1. **A changed line without coverage counts for the code around it.** A changed line the map has no coverage for (a line of a multi-line string, a closing brace, an argument on its own line) is looked up in the old file's syntax tree (TypeScript compiler API). It counts for the smallest statement or expression around it that has covered lines: the tests that ran any of those lines are chosen. If nothing around it short of the whole file has coverage, the tests that ran the file are chosen. Only a line inside a type (an interface, a type alias, a type annotation) is skipped, because only the compiler can prove that it can't change what runs. Blank lines and comments are still skipped.
2. **A pure insertion counts for the code it lands in:** the smallest statement or block containing both lines around it, judged as in 1.
3. **Code the app runs is whatever the map has seen run.** Any file in the map's `mappable` list is app code, wherever it lives.
4. **Every path has a known kind, or everything runs.** One path classifier (`scripts/lib/paths.ts`) sorts each path into: docs, spec, end-to-end test, end-to-end support (shared), app code, story, unit test, tooling, or shared ground. A path it doesn't know runs everything, and the reason names the path.
5. **Snapshots run for any change a story can see.** That is any non-test change under `packages/ui/`, `packages/core/src/` or `packages/filter/src/`: by the dependency rules (`ui-allowed-deps`, `packages-never-import-apps`), the only code a story can import. A test checks that the list still matches `ui-allowed-deps`. This is simpler than following each story's imports, at the cost of a few unneeded snapshot runs on the Mac.

**The full run's records.**

6. The full run runs its steps one by one: the checks and unit tests, then end-to-end, then the snapshots. It names each failed step (`verify:quick`, `e2e`, `visual`). The snapshots still run when end-to-end failed, so their result is known. A snapshot failure on a commit whose fast run didn't run the snapshots is a **snapshot escape**: it is reported as an ESCAPE and logged.
   - **The coverage map is replaced only by a run whose end-to-end step passed.** The run writes a pending map, and `verify:commit` promotes it once end-to-end has passed. Otherwise it discards it and keeps the old map.
   - **Each test's coverage file is named after its id and its title**, so tests that share a line keep separate coverage.
   - **A file whose source map can't be loaded** is listed in the map (`unreadable`) and printed by the run, not dropped. A change to such a file runs everything, following CLAUDE.md rule 4 (no swallowed errors) and decision 4 (when in doubt, run everything).

**Docs-only changes (Q23; amends ADR 042 decisions 2 and 3).**

7. **A change only under `docs/`** never runs end-to-end tests or snapshots, in either tier.
   - **Fast tier:** `docs:check` and `spec:check`, plus the unit tests (`npm test`) when anything under `docs/spec/` changed. (`tests/integration/docs-examples.test.ts` reads `docs/spec/filters.md`.) **Amended (R-101, 2026-10-16):** with `docs/spec/` changed, both tiers also run `npm run arch:spec`, the one structural count a spec file can move (spec IDs only end-to-end tests cover, per file), against the baseline (`docsSteps` in `scripts/test-impact/choose.ts`, `fullRunSteps('unit')`).
   - **Full run**, when everything since a commit whose full run passed is under `docs/`: if `docs/spec/` is in that range, it runs `npm test`, `spec:check` and `docs:check` in its checkout and logs a full record with `mode: 'docs'`. Otherwise it skips, as today.
8. **Choosing end-to-end tests by spec ID** (the tests named after a changed `[AREA-NN]`) applies only when the change also touches app code. There it is a second route to tests whose code lines the map misses.

**Retries (Q35; amends ADR 042 mechanism C).**

9. **One retry everywhere, and a test that needed it fails the run.** Both Playwright configs get `retries: 1` and `failOnFlakyTests: true`, with no `CI` condition. A retry here sorts failures into kinds and never turns a run green:
   - the run log records a failed-then-passed test as `flaky`;
   - `verify:commit` prints `FLAKY:` and lists the step as `e2e (flaky)`;
   - a flaky result is never counted as an escape;
   - `flakyTests` counts it directly.

## Where this lives

- `scripts/lib/paths.ts`: the path classifier, which owns "what kind of path is this" (`docs/architecture.md` §1, script helpers).
- `scripts/test-impact/`: `choose.ts` (decisions 1–5, 8), `syntax.ts` (the syntax-tree lookup for decisions 1 and 2), `record.ts` (the pending map, coverage file names, unreadable maps), `analysis.ts` and `runlog.ts` (escapes, flaky tests).
- `scripts/verify-commit.ts` and `scripts/verify-fast.ts` (the steps).
- `playwright.config.ts` and `playwright.visual.config.ts` (retries).

This is all tooling. No product layer is touched.

## Sync impact

None.

## Consequences

- More commits run some end-to-end tests: changes to SQL strings, closing braces and insertions now pick the tests that ran the code around them. Unknown paths run everything until the classifier learns them.
- The snapshots run on the Mac for core and filter changes too, about 50 s more on those commits.
- A spec-only commit costs the unit tests (a few seconds) in both tiers, and never end-to-end tests.
- A flaky test costs one more attempt, and is named as flaky on its first run instead of looking like a failure (or an escape).
- The chooser needs the TypeScript compiler API (`typescript`, already a devDependency).

## Revisit if

The syntax-tree rule chooses so much that most commits run everything (then: measure, and narrow what counts as "around"), or CI takes over the full run (ADR 042's own "Revisit if").

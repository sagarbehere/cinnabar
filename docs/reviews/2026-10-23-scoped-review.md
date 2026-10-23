# Scoped review, 2026-10-23 (ADR 170)

Reviewed up to: `2add560`

This review follows [prompt.md](prompt.md), section "Scoped review". It covers c4910aa..2add560, 39 commits:
- the fixes of the second scoped review's R-230–R-240;
- the two iPhone bugs (the drag behind the long-press menu; a press outside the row editor, `press-outside.ts`);
- Phase 5's spec pass and guards (ADR 172–175, the phone Playwright project, the touch-path and 44 px checks, the size rule);
- ADR 176;
- ADR 177 (the queue's watchdog removed, "Working…" [UI-92]);
- ADR 178 (Evolu's indexes, `INDEXES`, `perf:browser`);
- ADR 179 (`tasks_v` walked up for known tasks, property columns as scalar subqueries, one `groupBy`, the outline narrowed to shown rows);
- the named status regions for tests.

Ids continue from [2026-10-22-scoped-review-2.md](2026-10-22-scoped-review-2.md)'s last one, R-240.

**How it was done.** One reviewer read the range's diff. For each concept the range touched, it searched the whole repo in every form: the queue and its timers, the words for a slow job and where they show, storage faults, every reader of `tasks_v` and every caller of `withTasksView`, the projection's two trees, the property-value SQL, the grouping idiom (product code, scripts, tests), the index list and its two adapters, the performance budgets and their machine check, the Playwright projects, the status regions and their landmarks, "sorted by hand?", the import's tree entry, and a press outside an edit. Two tests ran on their own: `runner.test.ts` and `group-by.test.ts`. A one-off Playwright probe checked R-241 in Chromium and WebKit.

**Found fully fixed:** R-230–R-240, all of them. Nothing still says `isManualSort`, `manualSort` or `StuckJobError`. `QUEUE_WATCHDOG_MS` is gone. Every reader of `tasks_v` for given ids goes through `withTasksViewOf` or `tasksViewFor`, and the two whole-projection reads left (`view-counts.ts:16`, `queryOutlineMarked`) are over every task. `INDEXES` is the only index list. No finding is structural.

## Findings

#### R-241 Naming the value note's status region replaced the field's accessible description with "Value note"
- **Status:** fixed (the commit that names R-241)
- **Severity:** debt (a screen-reader regression, in a commit that says "behaviour unchanged").
- **Evidence:**
  - `packages/ui/src/components/PropertyEditor.vue:83`: an invalid field is described by the note (`:aria-describedby="invalid ? noteId : undefined"`).
  - `PropertyEditor.vue:89` (e83bc11, review F2 of aeb4132): the note is now `role="status" aria-label="Value note"`. The accessible-name rules use an element's `aria-label` ahead of its text when that element is the target of `aria-describedby`. So the field's description is now "Value note", not `notAValueNote(type)`'s sentence ("Not a duration…").
  - Confirmed with Playwright's `toHaveAccessibleDescription('Value note')` on the same markup, in both Chromium and WebKit.
  - e83bc11's message says "accessible names for two existing status regions; behaviour unchanged." No test named the note by its name: the label was added only so that "no `role="status"` … is left without a name".
- **Canonical:** a status region that also describes a field keeps its text as its name. Drop `aria-label` from the note; it isn't a landmark a test needs, and the field's description finds it. If a test ever needs the region, find it through the field (`toHaveAccessibleDescription`), or use `aria-labelledby` pointing at a hidden label, which a description ignores. The toast's, the drag hint's, the rule check's and the update banner's names are fine: nothing describes a field by them.
- **Steps:** remove the attribute. Add an end-to-end assertion to the property editor's invalid-value test: the field's accessible description is the note's words.
- **Spec/ADR:** none.
- **Guard:** that `toHaveAccessibleDescription` test, which fails with the label back. A signature for `aria-label` on an element whose `id` an `aria-describedby` names isn't worth building for one case.

#### R-242 [UI-37]'s budget times `queryOutline`, which no product code calls; the app re-queries a filter through `displayOutline`
- **Status:** deferred: B-55
- **Severity:** debt (a budget that guards a path the app doesn't take, and the range changed both paths).
- **Evidence:**
  - `tests/perf/measure.ts:58` times each typed prefix with `queryOutline(ctx, schema, { filter })`, and `tests/perf/budget.test.ts:26` holds it under 50 ms ([UI-37]).
  - `queryOutline` (`packages/core/src/query.ts:368`) has no caller in `packages/` or `apps/`. `packages/core/src/index.ts` doesn't export it, and at c4910aa its only caller was `measure.ts` too.
  - The app re-queries a typed filter through `displayOutline`: the view editor's preview (`apps/app/src/state/editor.ts:60`) and the quick filter's list (`apps/app/src/state/loading.ts:67`, `shownFilter(v)`). Both read through `queryOutlineMarked`.
  - The range moved the two paths apart. `queryOutline` got `tasksViewFor` (3f52bce). `queryOutlineMarked` became a `MATERIALIZED` CTE that selects matches, kept tasks and ancestors (2f45236), the query whose plan ADR 179 decision 4 tuned (113 → 58 ms native). A regression in that query can't fail [UI-37]. Meanwhile the range maintained a function only the benchmark uses.
- **Canonical:** the budget times what a keystroke costs the app: `displayOutline(ctx, schema, filter, 'context')` for each prefix, as `openView` already does for [UI-36]. Delete `queryOutline`.
- **Steps:** change `measure.ts`'s loop. Delete `queryOutline` and its decode helper if nothing else uses it. Rerun `test:perf` and record the new number.
- **Spec/ADR:** none ([UI-37] says "typing into the filter box re-queries"; this makes the test measure that).
- **Guard:** knip, once `queryOutline` is gone, catches a reintroduced read with no product caller. The reviewer item: a budget measures a function the app calls.

#### R-243 `quadratic-group`'s sweep stopped at product code: three copies in the test tooling, one in a test, and a grouping by hand beside `groupBy`
- **Status:** fixed (the commit that names R-243)
- **Severity:** minor.
- **Evidence:**
  - The copying form ADR 179 decision 1 removed from product code is still in the tooling. `scripts/test-impact/analysis.ts:246` (`byMode.set(…, [...(byMode.get(…) ?? []), r])`, over every fast run in the log) and `:270` (`byStep`, over every run × step). `:118` (`history`, cut to 10 by `.slice(-10)`) is bounded and so harmless. Lesson 15 asks the tooling to follow the same owners. The signature's scope is `PRODUCT` (`scripts/arch/signatures.ts:333`), so it can't see these.
  - `tests/integration/fixture.test.ts:126` (`byParent`): the same form in a test.
  - `packages/core/src/display.ts:93-99` (`childrenOf`) groups the shown rows by parent by hand, with `groupBy`'s own push-or-set body, three lines below the import of `groupBy` (`display.ts:8`). It is linear, but it is a second way to do the job ADR 179 gave one owner.
- **Canonical:** `groupBy` (`packages/core/src/group-by.ts`), which imports nothing, so scripts and tests can use it. `childrenOf` becomes `groupBy(shown.values(), (row) => (row.parent_id !== null && shown.has(row.parent_id) ? row.parent_id : null))`.
- **Steps:** replace the four copies and `childrenOf`. Widen `quadratic-group`'s scope to `scripts/**` and `tests/**` (`includeTests`), with its test's `caught` line taken from `analysis.ts`.
- **Spec/ADR:** none.
- **Guard:** the widened signature.

#### R-244 `groupBy`'s unit test asserts wall time in `npm test`, against ADR 051
- **Status:** fixed (the commit that names R-244)
- **Severity:** minor.
- **Evidence:** `packages/core/src/group-by.test.ts:12-17` asserts `performance.now() - start < 200` for 100,000 items, tagged [UI-36], in the ordinary unit run. ADR 051 runs budgets alone and enforces them only on an M-series Mac, because "measured beside other tests, it measures the load" (`tests/perf/budget.test.ts:5-7`). The margin is wide, so it is unlikely to flake. But it is a timed budget outside the budget's run, on every machine (the VPS included), and the [UI-36] tag counts it as that rule's test.
- **Canonical:** the property the test wants is "one pass, no copies", and a count shows that without a clock. Assert that `valueOf` is called once per item and that each group is the same array throughout (grow a group, keep its reference, check it again). Or move the timed case to `tests/perf/`. Drop the [UI-36] tag; the test isn't [UI-36]'s budget.
- **Steps:** rewrite the second case.
- **Spec/ADR:** none.
- **Guard:** the reviewer (a timed assertion outside `tests/perf/`). `quadratic-group` already guards the form itself.

#### R-245 The range's test tooling writes three of its facts by hand: the machine the budgets hold on, [UI-36]'s 150 ms, and which Playwright projects are WebKit
- **Status:** deferred: B-56
- **Severity:** minor.
- **Evidence:**
  - The test for "an M-series Mac", word for word, three times: `tests/perf/budget.test.ts:8`, `tests/perf/scan.test.ts:11`, `tests/perf/browser.spec.ts:16` (the range's).
  - [UI-36]'s 150 ms twice: `tests/perf/budget.test.ts:22` and `tests/perf/browser.spec.ts:21` (`BUDGET.today`).
  - `playwright.perf.config.ts:10-11` repeats `PERF_BROWSER_GLOB` (`scripts/lib/paths.ts:44`) as `testDir` + `testMatch` instead of using it.
  - `scripts/test-impact/phone.ts:5`: `WEBKIT_PROJECTS = ['webkit', 'phone']` by hand, though `playwright.config.ts:48-52` already says which projects run in WebKit (`devices['iPhone 15'].defaultBrowserType`). `playwright.perf.config.ts:18` picks projects by literal names. A fourth project, or a renamed one, would be missed silently (lesson 4: lists a check reads are derived).
- **Canonical:** one module in `tests/perf/`, say `budgets.ts`, holding `onAppleSilicon` and `OPEN_VIEW_MS = 150` (the [UI-36] figure), used by all three tests. `WEBKIT_PROJECTS` derived from the config's projects (`p.use.defaultBrowserType === 'webkit'`, or `browserName`). The perf config chooses the desktop projects by the same reading, not by name.
- **Steps:** extract the module, derive the list, and adjust `phone.test.ts`.
- **Spec/ADR:** none.
- **Guard:** jscpd won't see one-liners. The derivation is the guard for the project list. For the rest, the reviewer.

#### R-246 Two live `task_prop` rows for one task and property are read in an unspecified order since ADR 179's scalar subquery
- **Status:** fixed in part (the commit that names R-246: the lowest id read, in both readers); the refusal or repair is B-57
- **Severity:** minor (only a hand-made or foreign file can create the state).
- **Evidence:**
  - `packages/core/src/tasks-view.ts:34-35` (`storedPropValue`): `(SELECT v.value FROM task_prop v WHERE … AND json_valid(v.value))`, with no `ORDER BY`. With two qualifying rows, SQLite returns whichever its plan meets first. ADR 179 decision 3 says the result is "one of them".
  - `packages/core/src/stored-values.ts:26` lists both rows for that task (`storedValues`, the type change's and the usage counts' reader). So the projection and the value list disagree about how many values the task has.
  - The import lets the state in. `import-checks.ts:57-62` checks each `task_prop` row's value. `listedTwice` (`:123-127`) checks only a repeated row id, not a second row for the same (`task_id`, `property_id`). A merge import keeps a file's ids (ADR 179 decision 3).
  - §4 rule 3: an invariant only the writer keeps (`taskPropId`, one row per task and property) needs a reader that tolerates the broken state deterministically, and a repair where it matters ("lowest id wins"). Before ADR 179 the join listed the task twice. That was worse, but the new read still depends on the plan.
- **Canonical:** the reader decides deterministically. `storedPropValue` reads `… ORDER BY v.id LIMIT 1`; the `task_prop_task` index serves it. `storedValues` keeps the same row per task. Then either the import refuses a second live row for one task and property ("A value on “…”: it is listed twice"), or `maintenance` repairs it (lowest id wins, the other deleted, signed `repair`). Which one is the owner's call (below).
- **Steps:** the `ORDER BY`, plus a test in `tasks-view.test.ts` on both adapters (two live rows via `writtenElsewhere`, the lower id's value read). Then the refusal or the repair, with its `stored-readers.test.ts` entry.
- **Spec/ADR:** a line in [DATA-15] (which value counts), and in [EXP-09] or the repairs list, depending on the answer.
- **Guard:** the two-row test. A refusal or a repair test.

#### R-247 Records the range left behind: B-51 describes work 2f45236 did, B-54 asks a question ADR 122 answers, and ADR 055 still promises the watchdog
- **Status:** fixed (the commit that names R-247)
- **Severity:** minor.
- **Evidence:**
  - `docs/backlog.md:30` (B-51): "the outline still reads every task (10,000 rows from the worker, each decoded) … Next: return only the matches, their ancestors and what the layout needs". 2f45236 did exactly that (ADR 179 decision 4) and didn't touch the entry. Its numbers (94–171 ms, "Anytime 152 in Chromium, 171 in WebKit") are the ones from before that commit. What is left is ADR 179's last consequence: about 2,800 matches laid out and drawn, and the drawing not yet measured.
  - `docs/backlog.md:31` (B-54) asks why verify:fast's `arch:check` didn't count a floating promise ("a cache, or the file's lint project"). That is ADR 122's design. verify:fast runs `verify:quick` with `ARCH_FAST: '1'` (`scripts/verify-fast.ts:45`), which leaves out the type-aware blocks (`eslint.arch.config.js:10-11`). `no-floating-promises` is the one rule only those blocks hold (`FULL_RUN_ONLY`, `scripts/arch/collect.ts:21-24`; `arch.test.ts:42`). So lesson 10's guard ("`no-floating-promises` at zero") holds only at the full run, and the entry should say so: either accept the gap, or propose a cheaper per-file type-aware lint of the staged files (rule 11: the owner's yes).
  - `docs/adr/055-pinned-targets.md:47`: "a hung write is released after 10 s (ADR 053)". ADR 177 amends ADRs 052, 053 and 175, but not 055, so its Status doesn't send a reader on. ADR 052's body (`:38`, "The queue's watchdog stays for a hang the adapter can't see") is covered by its Status line.
- **Canonical:** B-51 rewritten to what is left (the layout and drawing of many matches, with their numbers after 2f45236). B-54 rewritten to the cause and the choice. ADR 055's Status gets "consequence 2 amended by ADR 177 (no job is released; a slow one shows "Working…")".
- **Steps:** three doc edits, in one docs commit.
- **Spec/ADR:** the ADR 055 Status line.
- **Guard:** for an `Amends:` that misses an ADR quoting the amended rule, none worth building. For B-51, the reviewer item that a commit doing a backlog entry's "Next" edits the entry.

## Open questions for the owner

- R-246: when a file holds two live values for one task and property, should the import refuse it (naming the task, like a row listed twice), or should a repair keep the lowest id's? The reader is made deterministic either way.
- R-247 (B-54): verify:fast leaves `no-floating-promises` to the full run (ADR 122, about 100 s saved per commit). Should that stay so, with lesson 10 saying its guard holds at the full run, or should it be checked cheaply per commit for the staged files only? The latter needs measuring first (rule 11).

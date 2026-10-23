# Scoped review, 2026-10-23, the second (ADR 170)

Reviewed up to: `415393b`

This review follows [prompt.md](prompt.md), section "Scoped review". It covers 2add560..415393b, 28 commits:
- the fixes of the first 2026-10-23 scoped review (R-241, R-243, R-244, R-246 in part, R-247);
- B-57: an import refuses a value, tag or option a task would hold twice ([EXP-09]), with six rounds of review fixes;
- ADR 180 (measured, not built);
- ADR 181 (the list first: the start's counts and repairs in the jobs after it; `startJob`, `changes.start`, `showList`/`countViews`);
- ADR 182 ("Importing N tasks…", `Command.working`, `WorkingDialog`, [EXP-10]);
- B-52's size bound (`changeBytesAtMost`, `changeOverLimit`);
- ADR 183 (a refresh reloads only the rows in view; `rowsInView`, `tasksInView`), and the browser benchmark's scroll and completion;
- the e2e opener waiting for the queue (B-58).

Ids continue from [2026-10-23-scoped-review.md](2026-10-23-scoped-review.md)'s last one, R-247.

**How it was done.** One reviewer, read-only, read the range's diff. For each concept the range touched, it searched the whole repo in every form: every writer and reader of `task_prop`, `task_tag` and `task_option` and the id formulas in `ids.ts`; every caller of `startAccount`, `seedNewAccount` and `maintenance`; every reader of `state.rows` (what a dropped row could break); the busy words and where they show; the modal dialogs' placement and `--dialog-w`; every user of `changeBytes`; the `quadratic-group` idiom in every scope; the benchmark's measurements and the DOM id format. No test was run.

**Found fully fixed:** R-241 (the field's description is the note's words, with an e2e assertion), R-243 (no copying group-by is left; `childrenOf` uses `groupBy`), R-244 (the unit test counts calls), R-247. R-246's remaining part (B-57) was done as a refusal; R-248 below is the part of its class the refusal doesn't reach. Every `state.rows` reader checked (the pane, the row editor, the entry row, the drag, `showTask`) reads a row that is in view or selected, so ADR 183's dropping of other rows breaks none. The size bound is held to the encoder by a property test over every `SqlValue` form. No finding is structural.

## Findings

#### R-248 The import accepts a task's value, tag or option under an id that isn't its formula's, and the app's next write then makes the second row B-57 refuses
- **Status:** fixed (refuse, D55)
- **Severity:** debt (half of R-246's class; only a hand-made or foreign file reaches it, but then edits seem lost, a tag can't be removed, and the account's own export can't be restored).
- **Evidence:**
  - One row per (task, property), (task, tag) and (task, property, option) is kept only by the writer, through the id formulas: `packages/core/src/ids.ts:10-17` (`taskPropId`, `taskTagId`, `taskOptionId`). Every app write addresses the formula's id: `packages/core/src/tasks.ts:147` and `:158` (a tag added and removed), `:210` and `:234` (a value), `packages/core/src/task-options.ts:63-64` (an option added and removed), `operations/properties.ts:207`.
  - The import keeps the file's ids (empty and merge mode) and checks no held row's id against its formula: `packages/core/src/operations/import-checks.ts:57-63` (the row checks for `task_tag`, `task_prop`, `task_option`) and `heldTwice` (`:165`) look only at a second row for one pair.
  - So a file with one `task_prop` row under another id passes. The app's next edit of that value upserts the formula's id, a second live row; `storedPropValue` (`tasks-view.ts:35`) reads the lower id, which is the file's stale row about half the time, so the edit doesn't show. Removing such a tag (`tasks.ts:158`) or option (`task-options.ts:64`, which reads the live options by value through `liveOptions`) writes a deleted row under the formula's id and leaves the file's row live: the tag or option can't be removed.
  - Then the account's export holds both live rows, and importing it into an empty account is refused by the range's own check ("… is listed twice in the file", `heldTwice`).
  - Lesson 6 (a rule only the writer checks) and lesson 1 (the class fixed only where named): B-57 refused the symptom, two rows for a pair, not the cause, a row whose id isn't the pair's.
  - The same check would make most of the range's B-57 machinery unnecessary: with every held row on its formula's id, two rows for one pair in a file share an id, which `listedTwice` already refuses, and a merge's row for a pair the account holds is the same row, laid over by id. `heldAfter` (`operations/import.ts:105`, three reads per merge), `HeldRows` and `heldTwice`'s merge branch (six review rounds: 0824cff to ff79051) exist only for pairs under two ids.
- **Canonical:** the import asks each held row the formula: a `task_prop`, `task_tag` or `task_option` row whose id isn't `taskPropId`/`taskTagId`/`taskOptionId` of its own columns is a problem ("A value on “…”: its id isn't the one this app gives it"), or the import writes it under the formula's id (the owner's choice, below). `importProblems` takes the id function from `ctx.storage.idFromString` through `ids.ts`, so `id-formula` stays satisfied. Then `heldTwice`'s merge branch, `heldAfter` and `HeldRows` go; the in-file case is `listedTwice`'s. A pair the account already holds twice (from an import before 2026-10-23) stays as [DATA-15] reads it.
- **Steps:** decide refuse or rewrite; add the check to `CHECKS` (or the rewrite to `importTable`); remove `heldAfter`, `HeldRows` and the merge branch, keeping their tests' cases as tests of the new rule; a test that imports one value under another id, edits it in the app and reads the edit back (both adapters), and one that removes such a tag.
- **Spec/ADR:** [EXP-09] (the rule replaces "held twice … under two ids"), and [DATA-15]'s exception sentence if the rewrite is chosen.
- **Guard:** the edit-after-import test; a test built from `ids.ts`'s formulas that every table with one has its import check (so a fourth formula can't be missed).

#### R-249 `startAccount` is a second spelling of the start that only tests call, and §1 still names it the owner of opening an account
- **Status:** fixed
- **Severity:** minor.
- **Evidence:**
  - The app's start is now `startJob` (`apps/app/src/store.ts:261`): `seedNewAccount`, then the counts and (`changes.start`, `apps/app/src/changes.ts`) the repairs as later jobs (ADR 181).
  - `startAccount` (`packages/core/src/maintenance.ts:106`) still runs seed-then-repair in one call. Its doc comment (`:101`) says "What a device does when it opens an account". `packages/core/src/index.ts` no longer exports it; its callers are tests only: `maintenance.test.ts`, `commands/commands.test.ts:731`, and six sync tests, `tests/sync/builtins.test.ts:28` among them ("the app's start on the phone"). ADR 181's "stays for tests and tools" names tools, but `scripts/` has no caller.
  - `docs/architecture.md:50` (§1, "Repairs; opening an account") lists `startAccount` as an owner.
  - It is R-242's pattern (a function kept in product code that only a test calls). Here sync tests also claim to model a start that the app no longer runs (rule 5: a claim of the real flow).
- **Canonical:** `seedNewAccount` and `maintenance` are the core halves, and `startJob` is the one start. Move `startAccount` to core's test support (`@cinnabar/core/testing`) under a name that says what it is (seed, then one repair pass), and drop the doc comment's claim. Where a test means the app's start (`builtins.test.ts:28`), say "a start's seeding and repairs". §1's row names `seedNewAccount`, `maintenance` and `store.ts`'s `startJob`.
- **Steps:** move it, update the imports, edit §1's row and ADR 083's Status ("for tests").
- **Spec/ADR:** ADR 083's Status line; §1.
- **Guard:** knip's production mode would see a product export used only by tests, if it is set to (a suspicion: not checked). Otherwise the reviewer.

#### R-250 What the busy words show, and where, is decided in `App.vue`'s template, and [EXP-10]'s clauses about it have no test
- **Status:** fixed
- **Severity:** minor.
- **Evidence:**
  - `apps/app/src/App.vue:450`: the dialog's `long` is `store.state.busy === 'long' ? BUSY_TEXT.long : undefined`. `:455`: the toast's busy words are hidden while `store.state.working` is set. These are two decisions about one value, made in a component (rule 2: a value decided in core, with unit tests).
  - [EXP-10] and [UI-92] specify them: "While it shows, [UI-92]'s 'Working…' doesn't; after 30 seconds the dialog adds [UI-92]'s 'Still working…' words", and Undo and Redo of an import show "Working…", not the dialog (ADR 182 decision 5). The tests check only `state.working`'s text (`apps/app/src/state/commands.test.ts:133`) and the dialog's words in the page (`tests/e2e/settings.spec.ts:278`). No test covers the toast's words hidden, the 30 s words in the dialog, or an Undo of an import leaving `state.working` null.
- **Canonical:** one core function beside `BUSY_TEXT` (`packages/core/src/busy.ts`), such as `busyShown(busy, working)`, returning the toast's words and the dialog's (text, note, the long words), unit-tested over the four cases. `App.vue` binds its result. A store test runs an import, then `history.undo`, and checks `state.working` stays null.
- **Steps:** add the function and its test; bind it in `App.vue`; add the undo case to `commands.test.ts`.
- **Spec/ADR:** none.
- **Guard:** the unit test, named [EXP-10] [UI-92].

#### R-251 `quadratic-group` was narrowed for product code too, to keep two test lines out
- **Status:** fixed
- **Severity:** minor.
- **Evidence:**
  - `scripts/arch/signatures.ts:333`: R-243's fix widened the scope to scripts and tests, and narrowed the pattern from any `[...(m.get(` to `.set(<no comma>, [...m.get(`. d13bdcf's message gives the reason: copying a set to sort it in `scripts/test-impact/coverage.test.ts:28-29` is no group.
  - The narrowed pattern also applies to `PRODUCT`. It now misses forms the old one caught: the copy built on one line and set on the next (`const next = [...(m.get(k) ?? []), x]; m.set(k, next)`), and a key with a comma (`m.set(keyOf(a, b), [...(m.get(…`, which `[^,]+` stops at). Lesson 8 (a guard built for one form) and rule 7 (a rule that gives a worse result in one case gets a local exception, not a weaker rule).
- **Canonical:** keep the broad pattern everywhere. Give `coverage.test.ts`'s two lines a reasoned `arch-exception(quadratic-group)` (a set copied to sort, not a group), or narrow only the `TESTS_TS` scope if a second false positive turns up.
- **Steps:** restore the pattern; add the exceptions; add the two-line form and the comma key to the signature's caught cases in `signatures.test.ts`.
- **Spec/ADR:** none.
- **Guard:** the signature's own test cases.

#### R-252 The browser benchmark's new measurements skip their budget when the probe fails, and read a row's task id from the DOM by hand
- **Status:** fixed
- **Severity:** minor.
- **Evidence:**
  - `tests/perf/browser.spec.ts:134`: `if (completeListMs !== null) expect.soft(…)`. `completeListMs` is null whenever the page's probe didn't record (the outline's identity never seen to change, or no `pointerdown`), so a broken probe passes silently. Likewise `startMs` (`:124`, `firstRowAt ?? null`) is read only after the rows are visible, where it can't legitimately be missing, yet a missing value skips the start's budget. The WebKit case that keeps no data is already decided by `keepsNothing`.
  - `:94`: `el.id.slice('task-'.length, 'task-'.length + 22)` repeats `domIdOfKey`'s format (`packages/ui/src/logic/rows.ts:45`) and assumes every id is 22 characters (Evolu's). A grouped row (`task-<id>-in-<group>`) works only because of that length. If a row never matches, the `while (unloaded())` loop waits until the test's timeout instead of failing with a reason.
  - `tests/e2e/settings.spec.ts:283` writes the `workingDialog` landmark's role and name again as a CSS selector (`[role=status][aria-label=Working]`); a renamed landmark leaves it seeing nothing, and its `expect(shown.some(…))` then fails without saying why.
- **Canonical:** a probe that must have recorded is asserted to have (`expect(completeListMs, 'the probe saw the list laid out').not.toBeNull()`); only `keepsNothing` skips the start. The task of a DOM id is read by an inverse beside `domIdOfKey` (`taskOfDomId`, exported from `rows.ts`, tested with it), and the wait has a bound that fails with the ids still unloaded. The page script takes the landmark's name from `landmarks.ts` (passed into `evaluate`).
- **Steps:** three test edits and the small helper.
- **Spec/ADR:** none.
- **Guard:** the helper's unit test beside `domIdOfKey`'s. For the null skips, the reviewer item that a budget's measurement is asserted to exist.

## Open questions for the owner

- R-248: a task's value, tag or option row in a file under an id that isn't the one this app gives it: should the import refuse the file (naming the task, as for a row listed twice), or write the row under the right id? Refusing is simpler and matches [EXP-09]'s other checks. Rewriting accepts any other client's export. Either way, B-57's merge comparison can go.

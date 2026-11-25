# Scoped review: 22586ea9..2d68d88e

Reviewed up to: `2d68d88`

- **The sweep** (ADR 186 decision 4): `npm run perf:sweep` passed on 2d68d88. It failed once with the Mac's 1-minute load at 7.1, then passed when rerun on a quiet machine. No command went over the sweep's limit.
- **The ceiling lines it logged are older than this range, and the backlog already holds them.** In the built app at 10,000 tasks it logged palette commands over the dev ceilings (`JOB_CEILINGS`, 75 queries and 90 rows, `apps/app/src/job-ceilings.ts`): `task.delete` at 206 queries, `task.toggleComplete` at 106–108 and `task.somedayYes` at 79–81. It also logged the Trash's set-up's `task.delete` at 206.
  - Each is a step that writes every task. B-101 (f53bf88) excuses those by name, and the sweep files their lines under "excused" (`tests/perf/sweep.spec.ts:301-310`, `WRITES_EVERY_TASK`).
  - The 2026-11-19 sweep logged the same numbers (`toggleComplete` 108, `delete` 206). The 2026-11-23 third report listed the same three commands.
  - The range changes nothing on their paths. In core it touches only `task.dropOnGroup`'s words and the repeat toast. The kept values are now read from memory, which can only lower a job's queries.
  - B-173's line (`task.setProperty {queries:27}`, the phone) is a different command, and its entry still holds it.
  - So none of these is a finding.
  - One aside: the sweep's comment gives the excused figures as "101 and 202 queries" (`sweep.spec.ts:48`). That is a little below what is logged now, and it doesn't name `somedayYes`. It is history, not a regression.
- **The arch baseline** went from 3874 to 3867 (−7).

**What the range touches.**
- ADR 212 decision 15: a fold is the copy's. This covers `foldKeyOf`, `isFolded`/`FoldChange`, and `folding.ts`'s `openParent`, `openParentIn` and `foldOfRow`.
- ADR 212 decision 16: one tinted row per selected task. This covers `state.chosen`, `tintedKeys`, `rowMarks` and `newParentKey`.
- ADR 212 decision 17: a grouping gone shows the tasks ungrouped. This covers `goneGroupingText`, `listNeedsRepair` and the notice in `chrome.ts`.
- R-542: the shell's `unreached` step.
- R-536: `watch-rows.ts`.
- R-537 and R-538: the trace's shapes in `adapter.ts`, `trace-lines.ts`, `TRACE_CONTEXTS`, `TRACE_RING_SIZE`, and the trace's waits in `timing.ts`.
- R-539: `choiceGroupName`.
- R-540: `oneWindow` given with every open, and `AppOptions.trace`.
- R-541: `VIEW_ICON_PICKER`.
- R-534 and R-543: `seconds`, `secondsText` and `counted`.
- R-544: `change-words.ts`, and the repeat toast and picker line.
- R-532: `keptInside`.
- R-533: `CodeSentence`.
- R-535: `CONTAINS_WORD`.
- d26dd1b: a trace part's failure followed to its causes.

**Earlier findings.** Each was checked in the code:
- **R-532–R-535** (2026-11-23, third report): closed.
- **R-536–R-538, R-540–R-544** (2026-11-24, first report): closed.
  - R-542: both of the call's failure paths reach `not_ready`. They write `unreached`, which is in `WAKE_STEPS` and [UI-113].
  - R-540: the store names no Evolu module.
- **R-539**: half fixed. R-547 covers the rest.

**Backlog check.**
- B-172 and B-177 were closed by b000058, which names them.
- B-162 and B-163 were closed by the commits that built them, e3f3f23 (decision 15) and 55aecc3 (decision 17). Neither commit message names its entry, which the backlog's own rule asks for. Only ADR 212's text ties decision 17 to B-163.
- B-198 and B-199 were added. B-180 was reworded.

## Findings

#### R-545 A failure's causes are followed in one place only: the trace parts' `reasonOf`. The wake's "failed" line and the window's reasons still drop them
- **Severity:** debt. One concept, "an error in words", now has two rules. d26dd1b fixed the instance that build 2217 showed, and left the others that the same error would reach.
- **Evidence:**
  - **The new rule.** `packages/storage/src/evolu/trace-parts.ts:38-54`'s `reasonOf` follows `cause` three deep, and reads a typed result error by its `type`: "Error: SqliteWasmCompileError ← SqliteWasmCompileError ← RangeError: …".
  - **The old rule.** The app's `reasonOf` (`apps/app/src/errors.ts:40`) is `error.message` alone. It words:
    - the wake's own failure line: `apps/app/src/state/wakes.ts:141`, `shell.log('failed', reasonOf(error))`, shown as "The wake failed: <reason>";
    - the window's reason when the database can't open: `apps/app/src/App.vue:244`, `cannot-open`;
    - an erase's end: `apps/app/src/storage.ts:155`.
  - **Why it matters.** The trace's parts load the same wasm that Evolu's own database worker loads (d26dd1b's message). If that worker's open, or a wake's read, fails with the same typed error, those lines read "SqliteWasmCompileError" with no cause: the gap d26dd1b closed for the trace.
  - **What else follows causes.** No other code in `packages/` or `apps/` reads `.cause` (`git grep "'cause' in\|\.cause\b"`).
  - **What B-199 holds.** B-199 has the name clash and the cap's tests. It doesn't have the second rule.
- **Canonical:** one function that words a failure with its causes. It belongs in storage, which both the parts' worker and the app can import (core may not be imported by storage's worker code). For example, `failureWords` beside the adapter's errors: B-199's name.
  - The trace's parts call it.
  - The app's `reasonOf` calls it for every log line and every shown reason.
  - Whether a shown reason (the window, [UI-73]) keeps every cause or only the first is a wording choice to make once, in that function, not per caller.
- **Steps:**
  1. Move the function to storage and export it.
  2. Have the app's `reasonOf` read it.
  3. Close B-199 in the same unit, since it touches the same function.
  4. Add a test: a wake whose job rejects with an error carrying a typed cause logs the cause.
- **Spec or ADR:** none. [UI-113] already says a failure line gives its reason.
- **Guard:** the one function and its test. A reviewer item covers the rest: no second error-to-text function in `apps/` or `packages/`.
- **Status:** fixed (88b6648 and the review's fix after it: `failureWords`, B-199 with it)

#### R-546 The fold key is decided in ui and stored by core, and core's comments describe the key as first built, not as it is now
- **Severity:** minor. A stored value's format is decided outside core, and the comments and names no longer describe the code.
- **Evidence:**
  - **Who decides the key.**
    - The fold's exceptions are kept on this device ([DATA-13], `packages/core/src/folds.ts`'s `ViewFold.except`).
    - Since decision 15, which string goes in that set is decided by ui's `foldKeyOf` (`packages/ui/src/logic/rows.ts:108`): a dimmed copy's key is `id@group` (ui's `rowKey`, `:101`), and a task's own row is its id.
    - The app writes it through `folding.ts`'s `foldOfRow` and `openParentIn` (`apps/app/src/state/folding.ts:143-163`).
    - Architecture §2 puts "anything that decides a stored value" in core.
  - **The stale comment.** `folds.ts:86-88` says the lookup is "by the row's key (ui's `rowKey`: the task's id, or in a view with group headings its id and group, so each copy of a task drawn in several groups folds alone …)". That was e3f3f23's first version. 2e962fb changed it so only a dimmed copy folds by its group, and a task's own row folds by its id wherever it is drawn (ADR 212's "Decision 15 as built").
  - **The names.** The parameter is still called `rowKey` (`:90`, `:98`) though it is a fold key, not ui's row key: two meanings of one name across layers.
  - **The other comments.** `folds.ts:1` and `:18` still say the set holds "the tasks that differ from it".
- **Canonical:** core's `folds.ts` owns the fold key. A `foldKey(item: { id; dimmed }, group?)` there, beside `isFolded`, makes `id@group` for a dimmed copy and the id otherwise. ui's `rows.ts` calls it when it builds a row's `fold`. The parameter is named `foldKey`, and the comments say what decision 15 as built says.
- **Steps:**
  1. Move `foldKeyOf` to core and export it.
  2. Have `rows.ts` read it.
  3. Rename the parameters and rewrite the three comments.
  4. Keep `rows.test.ts`'s and `folds.test.ts`'s cases as they are.
- **Spec or ADR:** none. ADR 212's note already says what is built.
- **Guard:** the one function. The reviewer reads the comments.
- **Status:** fixed (the batch of R-546–R-549, with B-198)

#### R-547 R-539 is half fixed: the "No value" group is still named by hand in the view editor's group order and in its select's label
- **Severity:** minor (R-539's class).
- **Evidence:**
  - **The part fixed.** `NO_VALUE_GROUP` (`packages/core/src/grouping.ts:118`) and `choiceGroupName` (`:124`) now name the group for the list's heading (`packages/ui/src/logic/rows.ts:251-253`) and for "Already in …" (`packages/core/src/commands/tasks.ts:338`). R-539's canonical said "the "No value" word written once".
  - **The literals left.** `groupOrderChoices` writes `'No value first'` and `'No value last'` (`packages/ui/src/logic/editor.ts:121-122`). `ViewLayout.vue:47` labels the same choice `aria-label="No value"`. Both name that group.
- **Canonical:** build both from `NO_VALUE_GROUP` (`` `${NO_VALUE_GROUP} first` ``, and the label read from it), so a rename of the group's word reaches the place it is ordered.
- **Steps:** import the constant in `editor.ts`, and pass the label to `ViewLayout` (or read it there).
- **Spec or ADR:** none.
- **Guard:** none beyond the constant.
- **Status:** fixed (the batch of R-546–R-549, with B-198)

#### R-548 A right-click, or a finger's held row let go, on an untinted copy of a selected task moves the cursor there but not the tint, and B-149's "changes no mark" no longer holds
- **Severity:** minor. One path goes around decision 16's rule ("the tint is the row you are on").
- **Evidence:**
  - **The menu's select.** `contextSelectNow` (`apps/app/src/state/selection.ts:124-130`) handles a row whose task is already selected by setting `state.activeId = key` alone. It doesn't record the row in `state.chosen`, which `selectIn` does for a click, a tap, the arrows and a ⇧ range (`:61-84`).
  - **The tint.** `tintedKeys` (`packages/ui/src/logic/list-cursor.ts:11-33`) prefers `chosen` over the cursor (`:28`). So when a task drawn in two groups is selected on its P1 copy, a right-click on its P2 copy puts the cursor and the menu on P2 while P1 stays tinted.
  - **What the spec says.** [UI-54] (`docs/spec/ui.md:63`) says the tint goes to "the copy it was chosen on (clicked, tapped, reached by the arrows …)".
  - **The phone.** `rowMenuReady` (`:139-143`) waits for the paint only when `contextSelectNow` reports a change, under the comment "A row already in the selection changes no mark". Since decision 16 that isn't so: the held copy isn't marked. iOS's back-swipe picture under the menu (B-149's purpose) then marks the other copy.
  - **The tests.** `selection.test.ts:114-153` covers the ⌘-click, the toggle, ⇧ and *Select all*, but not a context menu on an untinted copy.
- **Canonical:** a row taken by its menu is chosen like any other row. `contextSelectNow` records `chosen` for the row's task when it moves the cursor onto a selected task's copy, and reports a change when the tinted row moved, so the phone waits for the paint.
- **Steps:** set `state.chosen` in that branch, return whether `tintedKeys` changed for that task, and add the store test.
- **Spec or ADR:** none. [UI-54] already says it.
- **Guard:** the store test, which fails with the branch reverted.
- **Status:** fixed (the batch of R-546–R-549, with B-198)

#### R-549 Three owners the range made have no place in `docs/owners.md`
- **Severity:** minor (CLAUDE.md rule 1: "a concept with no owner gets a row").
- **Evidence:** `git grep` finds none of these in `docs/owners.md`:
  - **Keeping a floating thing inside the window.** `keptInside` (`packages/ui/src/logic/kept-inside.ts`) is R-532's one rule, read by the drag's ghost and the completion list, with the `--overlay-edge` token.
  - **Which row of a selected task is tinted, and which is lit as a drop's new parent.** These are `tintedKeys` (`list-cursor.ts:11`), `rowMarks` (`row-marks.ts:11`), `newParentKey` (`drag.ts:60`) and the store's `chosen`. Row 105 ("What a selection holds") names only the summary.
  - **The fold key.** `foldKeyOf` (R-546). Row 67 names `folds.ts` but not who decides the key.
  - The range did add rows or mentions for its other owners: `watchRows`, `trace-lines.ts`, `choiceGroupName`, `listNeedsRepair` and `change-words.ts`.
- **Canonical:**
  - A row for keeping a floating thing inside the window: `keptInside` and the token.
  - Row 105, or the list's row, gains the tint's owners.
  - Row 67 names the fold key's owner (core, after R-546).
- **Steps:** edit the three rows.
- **Spec or ADR:** none.
- **Guard:** a reviewer item, as now.
- **Status:** fixed (the batch of R-546–R-549, with B-198)

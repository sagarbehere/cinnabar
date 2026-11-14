# Scoped review, 2026-11-11 (ADR 170)

Reviewed up to: `06041bd`

**The sweep** (`perf:sweep`, ADR 186 decision 4), run by the author alone on 06041bd, the range's last product commit, twice:
- **First run**, at load about 5–7 when it started:
  - Desktop and phone both went over on *Move to…* (`task.moveTo`) on a task: 218 ms and 270 ms.
  - The steps that write every task went over their ceilings as excused (B-101): `task.toggleComplete` and `task.delete` with every task selected.
- **Rerun alone**, at load about 4–5:
  - *Move to…* passed in both.
  - Desktop and phone both went over on *Priority* (`task.setPriority`) on a task: 348 ms and 350 ms.

**Priority is a finding (R-416).** This is the third sweep it has gone over in, after 337 ms (`2026-11-09-scoped-review-3.md`) and 376 ms (`2026-11-10-scoped-review-2.md`). Here it went over on both arrangements, at moderate load, so it is no longer one stray long task. The owner's note was to profile it after a third time. The author profiled it (see R-416's last evidence): its opening made no main-thread task over 50 ms.

**Move to… is not a finding.** It went over once, under load, and passed in the rerun. Neither command's timed path is touched by the range:
- The sweep runs each command as the palette's Enter, so it times the opening of the picker, not a pick.
- *Priority* opens the property-value picker: `openPicker('property-value')` → `propertyValueState` → `loadEvery` → `summaryFor ?? selectionSummary` (`apps/app/src/state/pickers.ts:310-313`). In that path the range only moved `selectionSummary`'s private `decodedTasks` into `query.ts` as `decodedTasksOf`, without changing it. `propertyForP` and the `P` binding are not in the range. `setPropertyValueTx`'s split into `propertyWrite` and `ownValueTx` runs on a pick, not on opening the picker. For a non-date property it reads no more than before.
- *Move to…* opens the move picker, which reads `moveToTargets` (`commands/tasks.ts:38`): `descendantsOfAll`, `openTaskTitles`, `loadViews` and `isDropTarget` (`into-view.ts:30`). None of them is in the range.
- The range's changes to `ordering.ts` (`siblingsOfEach`, `blocksPositionKeys`), `indent-moves.ts`, `cycles.ts` and `tasks.ts` are on the write's path (`moveTasksTx` → `blockPositionKeys` → `siblingsOf`), which the sweep doesn't time. On that path one parent costs what it did before:
  - The top level makes no `IN` query: `inChunks([])` reads nothing.
  - The "elsewhere" read happens only when something is elsewhere, as before.
  - The grouping is the same single pass over the rows.

**The browser budget missed under load** (a completion to the list laid out again: Chromium 356.5 ms against 350 in the full run, 335 ms alone). Nothing in the range explains it:
- A plain completion's added work is one `hintOf` lookup per task (`refuseOtherPlan`), `seriesState` over the stored row in place of `completionPlan`'s inline reading (the same reads), and `undoable`'s filter of `set.completions` by the selection. None of these is measurable at one task.
- The large dataset is unchanged by default: `largeExport`'s `repeating` option is used only by the new 1,000-completions test.

That miss stays the author's note.

Range: `c81e543..06041bd`. The product commits:
- a65993d, a1c8477: R-412, R-413 and R-415, with their review fixes.
- ed0eca9, a44ef22: unit 7c-2, a drop that completes a recurring task ([DROP-13], D135).
- 7df49eb, fef6b19, f4a89a4, 074af97, 7a5391f, ab9935b, 2cf1c5e: unit 7d (decision 28's two-replica outcomes, the recurring chaos test, 1,000 completions, every parent's siblings read together).
- c6b4b95, 2e94608, 3eb19bd, d23c0fd: the engine's ten-year horizon.
- f9dbd3c, ad05f40, 3c6b2b7: FLAKY fixes (B-73).
- ac2b45f, fc14e6f: ADR 204 unit 8a-1 (`firstOccurrence`, `repeatPlan`, `setRepeat`).
- 61c89dc: unit 8a-2 (`seriesState`, `skippable`, one outcome shape: B-132, R-414).
- 06041bd: unit 8a-3 (the `series` event and its toast, B-133; the undo stack's handle).

The concepts reviewed, each searched across the repo:
- **A parent's siblings and a block's keys:**
  - `siblingsOf`, `siblingsOfEach`, `blockPositionKeys`, `blocksPositionKeys`, `keysAmong`, `rekeyTwins`.
  - Their callers: `moveTasksTx`, `storedAbove`, `repairCycles`, `newPlaces`, `operations/tasks.ts:142`.
  - Every other read of `order_key` by parent.
- **A completion's plan and outcome:**
  - `seriesState`, `subjectOfView`, `subjectOfStored`, `completionPlan`, `CompletionPlan`, `Completion`, `Skipped`, `SeriesMove`, `skippable`, `plannedTx`, `repeatingCompletionsTx`, `refuseOtherPlan`.
  - Every reader of an outcome (`outcome === …`, `.ended`).
- **A drop's completion hint:** `CompletionHint`, `CopyEdits`, `tx.complete`/`hintOf`, `completeTaskTx`, `setStatusesTx`, `copyEditsTx`, `propertyWrite`, `ownValueTx`, `validatePatch`, `checkedTag`/`addTagTx`, `copyRow`'s edits, `editedOut`/`editedRows`.
- **Setting a repeat:**
  - `repeatPlan`, `anchorGroup`/`anchorOf`, `searchFrom`, `firstOccurrence`, `tenYearsAfter`, `nextOccurrence`'s horizon, `parseRepeat`'s day function.
  - `setRepeat`/`setValues`, `storedRecurrence` against every other writer of `recurrence`, `shiftedDates`/`anchorToday` (moved to `date-group.ts`).
- **Decoding tasks by id:** `decodedTasksOf` and every other `withTasksViewOf` reader.
- **The series toast:** the `series` event, `undoable`, `seriesToast`/`seriesSuffix`, `toastFor`'s order, and the Complete command's label.
- **The undo handle:** `push`'s return, `has`, `takeBack`.
- **The export's tables** (R-412) and the caller list's forms (R-413).

Read first:
- The backlog. B-127–B-130, B-134 (the indent's queries per new parent) and B-73/B-84 are open and not repeated here. B-131 was closed by 7df49eb/fef6b19, and its test exists (`tests/sync/recurring-races.test.ts`).
- R-412–R-415. All hold:
  - `EXPORTED` is built from `TASK_ROW_TABLES`.
  - The "a task row built done" form lists `done-copy.ts`.
  - ADR 200 names 7c-1, 7c-2 and `removeRepeat`.
  - R-414 (deferred to B-132) was built in 61c89dc as it asked: `Completion` and `Skipped` share `SeriesMove`, `ended` is the same word in both, and `skippable` is exported for `skipOccurrence` and unit 8b's `when`. Its status line can say so.
- ADR 204 (decisions 1–8, 20, 22, 25 and the build order), [DATA-53], [DATA-58], [DATA-61], [DROP-13], [UI-104], and the commit reviews of the range's units.

Checked and sound, not findings:
- **`siblingsOfEach`** returns what `siblingsOf` returned for each parent:
  - The step's own writes are laid over.
  - Rows written elsewhere are read in chunks.
  - A parent is grouped by `typeof parent_id === 'string'`, which agrees with `textOrNull`, the reading `moveTasksTx` uses.
- **`blocksPositionKeys`** reads every parent once, before any of its blocks writes. A re-key of twins under one parent can't change another parent's siblings.
- **`completionPlan`** now goes through `seriesState` on the stored row. `series-state.test.ts` holds the `tasks_v` reading equal to it.
- **Every reader of a completion's outcome** handles `inert` and `ended`: `writeCompletionsTx` writes both done, and `seriesSuffix` words both. No other reader exists in product code.
- **`storedRecurrence`** is the one product writer of a whole `recurrence`. The others write null (`NO_REPEAT`, `copyRow`) or a file's row as recorded (the import's `upsertKnown`).
- **Tests:** these passed when run for this review (10 files, 88 tests): `series-state`, `repeat-plan`, `set-repeat`, `series-toast`, `ordering`, `drop-repeating`, `repeat-engine` and `completion-callers`.

#### R-416 *Priority* on a task has gone over the sweep's 200 ms in three sweeps, now on both arrangements; its picker's opening has not been profiled
- **Severity:** minor (ADR 186 decision 4: a command over is a finding; under the owner's "massively inefficient" bar at about 90 ms unslowed, so not debt until the profile says otherwise).
- **Evidence:**
  - This sweep, rerun alone at load 4–5: desktop 348 ms and phone 350 ms.
  - Earlier sweeps: 376 ms on the phone at load 3–5 (`2026-11-10-scoped-review-2.md`), and 337 ms at load 9 (`2026-11-09-scoped-review-3.md`).
  - No other command on a task has gone over in more than one sweep.
  - The command opens the property-value picker (`commands/property-values.ts:16-17`). Opening it runs `loadEvery` (`apps/app/src/state/pickers.ts:310-313`). For one selected task, that is either the summary held for the selection (`summaryFor`) or `selectionSummary` over one id. Both are small, so the long task is likely not core's read. That is a suspicion until the profile shows the stack. The other candidates are the picker's first draw, and whatever `lingers: true` or a refresh triggered by the opening runs over the 10,000-row list.
  - Nothing in this range touches the path (see the sweep's notes above).
  - **Profiled by the author (2026-11-11, after this report):** the sweep's set-up (the built app, 10,000 tasks, Chromium 4× slower, the desktop arrangement), with a CPU profile and Chromium's `longtask` entries around the step, as the sweep times it (`runToIdle` on the palette's Enter, then the drawing's wait). Opened alone three times: the queue idle in 12–41 ms, **no main-thread task over 50 ms**. Then the sweep's own sequence replayed (the 17 commands the palette offers before it on a task, each with its undo and redo, as `sweepOne` runs them), twice: idle in 47–48 ms, again **no task over 50 ms**. And in this sweep's first run, *Priority* isn't among the desktop's 15 longest (the shortest listed: 267 ms), while *Move to…* went over there instead. So the long task the sweep charged it with isn't in its path: one stray task, landing on a different command each run (the 2026-11-10 report's reading), though twice on *Priority*. The scratch test is kept outside the repo.
- **Canonical approach:** record the longest task's stack for this one command (in progress, `tests/perf/profile-priority.spec.ts`).
  - If it names a read or a recomputation over the list that opening a picker needn't do, remove it.
  - If it is the picker's own draw at 4 times slower and no worse, give *Priority* a named limit in `OWN_LONGEST_TASK_MS`, with the measured times and the reason, as `data.export` has (the owner, 2026-11-08). That needs the owner's yes, since it is a guard's limit.
- **Guard:** the sweep itself, with *Priority*'s limit named if it gets one.
- **Status:** done (103rd session): profiled, and the long task is not in its path (above). The owner answered yes (2026-11-14): the sweep keeps the profile of any step over its limit (ADR 186's amendment), so the next stray names its own stack.

#### R-417 "Completed “X” and N subtasks" is worded twice: in the Complete command's label and in the series toast, each splitting the step's completions into asked and others itself
- **Severity:** minor (priority 1: the same wording and the same count in two places; lesson 1).
- **Evidence:**
  - `packages/core/src/commands/tasks.ts:177-185`, the label: `asked = set.completions.filter((c) => selected.has(c.id))`, `subtasks = set.completions.length - asked.length`, then `named('Completed', title)` + ` and ${plural(subtasks, 'subtask', 'subtasks')}`, or `Completed ${plural(n, 'task', 'tasks')}`.
  - `packages/core/src/commands/undoable.ts:16-19` splits the step the same way for the `series` event (`asked`, `others`).
  - `packages/core/src/commands/toasts.ts:82-91` (`seriesToast`) words both again: `Completed ${quotedTitle(title)}` + ` and ${plural(e.others, 'subtask', 'subtasks')}`, or `Completed ${plural(n, 'task', 'tasks')}`.
  - ADR 204 decision 20 says the toast's subtask count is "the label's count", so the two are meant to be one. Today they agree only because they are written alike. A change to one (for example, a subtask completed elsewhere in the step counted differently) leaves a recurring task's toast and a plain task's toast worded differently.
  - The two also take the title from different sources. The label uses `liveTaskStates`, read in the step's command. The toast uses `ToastWords.titleOf`, the app's titles, which falls back to "a task".
- **Canonical approach:**
  - One function in `commands/task-words.ts`, `completedText(askedCount, others, title?)`, for "Completed “X” and N subtasks" / "Completed N tasks". The label calls it. `seriesToast` calls it and adds `seriesSuffix` (and " · N repeat").
  - The split into asked and others is made once, in `undoable`. Either the label function receives it, or the event carries the label's text and `seriesToast` appends to it.
- **Guard:** a test in `series-toast.test.ts` that, for the same step, a series toast starts with the step's undo label. One function makes this hold by construction; the test keeps it from being split again.
- **Status:** fixed (2026-11-11, "fix: the scoped review's R-417–R-421", one unit with its review).

#### R-418 A drop's completion is recorded outside `setStatusesTx`, which says "every completion goes through it": `completeTaskTx`'s hint branch copies its done branch
- **Severity:** minor (priority 1 and priority 4: a second copy of one rule, and a comment that no longer describes the code).
- **Evidence:**
  - `packages/core/src/tasks.ts:155-165`, `setStatusesTx`: "Every completion and reopening goes through it: [DATA-58] a completion is recorded for the step's end (`tx.complete`…)". Its done branch: for each live row read ahead, skip one already done, else `tx.complete(id)`.
  - `packages/core/src/tasks.ts:443-446`, `completeTaskTx` (ed0eca9): without a hint it calls `setStatusesTx`. With one, it repeats that branch by hand: `for (const row of await liveRowsAheadTx(…)) if (statusOf(row.status) !== 'done') tx.complete(id, hint)`.
  - `packages/core/src/into-view.ts:217` records a third completion directly (`tx.complete(p.row.id, { copy })`).
  - `docs/owners.md`'s completing row still says "recorded in `tasks.ts` (`setStatusesTx`)". The caller list (`completion-callers.test.ts`, "a completion recorded") lists both files, so the gap is seen, but the owner's statement is not true.
  - If a rule is added to recording a completion (as B-85 added reading ahead), it has to go in two places in `tasks.ts` and in one in `into-view.ts`.
- **Canonical approach:**
  - `setStatusesTx(tx, ctx, ids, status, hint?: (id) => CompletionHint | undefined)` stays the one recorder. `completeTaskTx` always delegates to it. `applyViewToTasksTx`'s repeating drops call it with their copy hints. `tx.complete` then has one caller.
  - The "a completion recorded" form narrows to `tasks.ts` alone.
- **Guard:** the narrowed form in `completion-callers.test.ts`.
- **Status:** fixed (2026-11-11, "fix: the scoped review's R-417–R-421", one unit with its review).

#### R-419 `repeatStored`, the tests' way to give a task a repeat, builds `recurrence`'s JSON by hand beside its new writer `storedRecurrence`, under a comment that is no longer true; two new tests hand-write the same JSON again
- **Severity:** minor (priority 6: test helpers building the same data differently; priority 4: a stale comment).
- **Evidence:**
  - `packages/core/src/testing.ts:234-238`: "Gives task `id` a repeat, as one arrives from another device (nothing in core sets one before unit 8)". It builds `JSON.stringify({ v: 1, rule, from, anchor })` itself.
  - `packages/core/src/recurrence.ts`, `storedRecurrence` (ac2b45f): "the one writer of the whole value". `setRepeat` now sets one in core.
  - Two tests in the range write the same JSON again instead of calling `repeatStored`: `packages/core/src/operations/set-repeat.test.ts:54` (through `writtenElsewhere`) and `packages/core/src/repeat-plan.test.ts:22`.
  - A change to the stored form (a `v: 2`, a new field) would have to find three hand-built copies in tests, and the tests would keep writing the old form without failing.
- **Canonical approach:**
  - `repeatStored` builds through `storedRecurrence({ rule: readRule(rule), from, anchor })` when the rule reads, and keeps the raw text only for a test that needs an unreadable one. That case is better written by `writtenElsewhere` directly, as `stored-readers.test.ts` does.
  - Its comment says what it is now: a repeat as another device's write leaves it.
  - The two tests call `repeatStored`, or take the subject's `recurrence` from `storedRecurrence`.
- **Guard:** none beyond the helper. A signature against `JSON.stringify({ v: 1` outside `recurrence.ts` would be process for three lines, so this is a reviewer's item.
- **Status:** fixed (2026-11-11, "fix: the scoped review's R-417–R-421", one unit with its review).

#### R-420 Tasks decoded by id from `tasks_v` are read three ways; 8a-1 made `decodedTasksOf` the shared reader, and `applyViewToTasksTx` and `passedDownAll` still spell it by hand
- **Severity:** minor (priority 1).
- **Evidence:**
  - `packages/core/src/query.ts:257-263`, `decodedTasksOf` (ac2b45f, moved out of `selection-summary.ts`): "decoded as every reader decodes them". It reads per `IN_CHUNK` and adds `WHERE id IN (…)`.
  - `packages/core/src/into-view.ts:190-192` (`applyViewToTasksTx`): `withTasksViewOf(ctx, schema, taskIds)`, then `SELECT * FROM tasks_v`, then `decodeTaskRow` on each, by hand, unchunked, with no `IN`.
  - `packages/core/src/into-view.ts:336-340` (`passedDownAll`): the same, chunked, with no `IN`.
  - Which spelling is right is a question of its own. `withTasksViewOf` already limits `tasks_v` to the ids, through one JSON parameter (`tasks-view.ts:308`, `:323`: `AND t.id IN (wanted)`). So `decodedTasksOf`'s `IN (…)` and its chunks repeat what the view does, and `into-view.ts:190`'s single query is already correct. That is a suspicion from reading, not measured.
- **Canonical approach:**
  - `decodedTasksOf` is the one reader.
  - It drops the redundant `IN (…)` and chunking if `tasks-view.ts` confirms the scoping. It keeps chunking only if one JSON parameter of 10,000 ids is measured slower.
  - `applyViewToTasksTx` and `passedDownAll` call it.
- **Guard:** the owner row (`docs/owners.md`, the queries' row) naming `decodedTasksOf`. A signature on `withTasksViewOf(` outside `query.ts` would catch a fourth copy.
- **Status:** fixed (2026-11-11, "fix: the scoped review's R-417–R-421", one unit with its review).

#### R-421 ADR 204 decision 25 names `UndoStack.remove(handle)`, which was built as `takeBack`; the owners' rows don't name the range's new owners of siblings and undo handles
- **Severity:** minor (priority 5).
- **Evidence:**
  - `docs/adr/204-the-repeat-ui.md:69`, decision 25: "removes that entry (`UndoStack.remove(handle)`, which moves the history's version…)".
  - The code is `takeBack(core, handle)` (`packages/core/src/commands/undo.ts:98`), and it also reverts the step.
  - Decision 22's as-built note (`:66`) names `takeBack`. Decision 25, where 8e will read what to call, does not.
  - `docs/owners.md:27` (order keys) lists `siblingsOf` but not `siblingsOfEach` or `blocksPositionKeys` (7a5391f). Those are the grouped reads that a new caller over many parents should use (B-134 names `blocksPositionKeys` as the way to go).
  - `docs/owners.md:53` (transactions and undo) doesn't name the undo stack's handle (`push`'s return, `has`, `takeBack`).
- **Canonical approach:**
  - An as-built line on decision 25: `takeBack(handle)` reverts and removes the step.
  - The two owner rows name the new functions.
- **Guard:** the reviewer's item for spec and ADR agreement. No check reads an ADR's prose against the code.
- **Status:** fixed (2026-11-11, "fix: the scoped review's R-417–R-421", one unit with its review).

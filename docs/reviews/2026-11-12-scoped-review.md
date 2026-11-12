# Scoped review, 2026-11-12 (ADR 170)

Reviewed up to: `ea7c3735`

**The sweep** (`perf:sweep`, ADR 186 decision 4), run by the author alone on ea7c3735 after the full run (which passed but for the Help snapshot 8d changed on purpose, re-recorded in ea7c373), twice:
- **First run**, the load falling from 9 to 3: the desktop went over on *Edit in the row* (`task.rename`), 202 ms; the phone on *Repeat…* (`task.setRepeat`), 411 ms. The steps that write every task over their ceilings as excused (B-101).
- **Second run**, the load 3: the phone passed; the desktop went over on *Edit in the row*, 204 ms, *Repeat…*, 402 ms, and *Change theme…* (`settings.setTheme`), 336 ms. *Change theme…* touches nothing in this range and passed in the first run: R-416's stray long task again. *Repeat…* over 400 ms in both runs, once in each arrangement, is R-437; *Edit in the row* just over in both runs on the desktop is R-438.

Range: `b2de7e70..ea7c3735`. The product commits:
- 48f3804: unit 8d-1 (a repeat typed in quick entry: the parser's split, the repeat piece, `/repeat`, `createTask`'s repeat, D143).
- 1cc6883: review F1–F4 (the row edit's repeat).
- 50d7fc9: the summary line's preview, Enter's refusal, Help's rows.
- b43e118, f3cfa32: review F1–F6, F1–F2 (one writer of a row edit, a steady summary, `entryTaskInput`, two-replica cases; Tab re-plans).
- ea7c373: Help's Date row.

The concepts reviewed, each searched across the repo:
- **The plan a typed repeat follows, and its subject:** `subjectOfPlanned`, `subjectOfView`, `subjectOfStored`, `repeatSubjectsOf`, `anchorGroup`/`anchorOf`, `rowRepeat`, `newTaskRepeat`, `typedRepeatColumns`, `repeatColumns` (and the removed `setValues`), every `ownColumn(c)` laid over a row; `tasks_v`'s carried groups (`tasks-view.ts` `carriedFields`), the catalogue's `inherit` defaults.
- **What a new task inherits:** `passedDown`/`passedDownAll`, `inheritedGroups`, `inheritedUnderOf`, `inheritedFieldNames`, every `decodedTasksOf(ctx, schema, [parentId])`.
- **Whether a task's repeat is live, and a done task's row edit:** `hasRepeat`, `stillRepeats`, `NO_REPEAT`, every `readRecurrence(` outside `recurrence.ts`, every `status === 'done'` and `statusOf(…) === 'done'` beside a repeat, `noRepeat` (`quick-scan.ts`, `completion.ts`, `rowOwn`, `EntryField.vue`), `repeat_done: null`/`recurrence: null` literals.
- **A row edit's own values and their diff:** `ownValues`' `repeat`, `changedOwnValues`, `holdsOwn`, `previewRepeat`, `rowEditParts`, every `ownValues(` caller (`loading.ts`, `panes.ts`, `selection-summary.ts`, `into-view.ts`, `dev.ts`).
- **The writers' hooks for a repeat's columns:** `createTaskTx`'s `repeatColumns`, `updateTasksTx`'s `moreColumns`, `makeNewTaskTx`, `editTaskInRow`; `NewTaskInput`, `quickTaskFields`' return type, `NEW_TASK_FIELDS` against [AGENT-10].
- **The summary line's preview:** `previewNewTaskRepeat`, `previewRowEditRepeat`, `previewDates`, `datesOf`, `ownGroupOf`, `shownDate`; the app's `entryRepeatPreview`, `EntryField`'s `repeatAsk`/`asked` against the view editor's `previewRun`; `repeatRefused`, `refused` in `TaskList.vue` and `TaskRow.vue` ('no title').
- **The entry row's input:** `entryTaskInput`, `quickTaskFields` callers, `task.new`/`task.newBelow`/`task.newSubtask`'s inputs, the entry row's `submit` dispatch.
- **Quick entry's split and the repeat piece:** `quick-scan.ts`, `quick-end-pieces.ts`, `quick-repeat.ts`, `REPEAT_FIELD`, `REPEAT_WORDS`, `PIECE_WORDS`, `fieldsFor`, `parseRepeat(` callers, the `'repeats'` literal; `/repeat`'s completion (`suggestionsOn`, `repeatSuggestions`).
- **"Repeats every Mon" and the note:** `repeatsText`, every `Repeats ` literal, `toastFor`'s order, `series-words.ts`; Help's rows (`creating-help.ts`) against [UI-71] and its test.

Read first:
- The backlog: B-126–B-130, B-134, B-136 are open and not repeated here; R-434 below is a new instance beside B-128, not B-128 itself.
- R-422–R-429: R-422–R-425, R-427–R-429 hold (`repeatSubjectsOf` is the picker's, the builder's and `setRepeat`'s one read; `dayParts` the one reading of a day; the panes ask `offersNow`; no hand-written `recurrence` in the range's tests or stories). R-426's class is back once (R-432).
- ADR 204 (decisions 1, 9, 13, 19, 20 and the as-built notes), D140–D143, [CMD-37], [CMD-38], [CMD-43], [CMD-44], [CMD-60], [UI-68], [UI-70], [UI-71], [AGENT-10].

#### R-430 A row edit's repeat is planned over a hand-laid `tasks_v` row, so an own date the edit removes reads as no date where `tasks_v` will read the inherited one: the anchor and the date differ from what *Repeat…* gives after the same edit
- **Severity:** debt
- **Evidence:** `packages/core/src/typed-repeat.ts:84-86`, `rowRepeat` builds its subject with `subjectOfView` over the task's `tasks_v` row with the edit's groups written into both the own and the effective columns (`edited[ownColumn(c)] = edited[c] = v`, commented "as tasks_v will read them"). A removed date tint gives `due_date: null` (`rowEditParts`, `typed-tasks.ts:66-70`; `editedGroups`, `date-group.ts:88-97`), so the effective due is null too. `tasks_v` reads an own date else the one carried down (`tasks-view.ts:111-120`), and the due date and the deadline inherit by default (`packages/filter/src/fields.ts:123-124`). `repeatPlan`'s anchor is the first own date, else the first effective one, else `do` with none (`repeat-plan.ts:56-70`). So: a subtask with its own due Fri 20 Nov under a parent due Mon 30 Nov; its row edit removes the due tint and types `every week`. After the edit `tasks_v` shows due Mon 30 Nov (inherited), and *Repeat…* `every week` would anchor on it (due, Mondays, written as its own). `rowRepeat` sees no due at all and anchors on `do` with no date: weekly on today's weekday, a do date of today written. The summary line says the same wrong thing, since `previewRowEditRepeat` calls `rowRepeat` (`typed-tasks.ts:80-90`). ADR 204 decision 1 names the constructor for this case, "from planned values … a row edit's typed dates, decision 19", which is `subjectOfPlanned` (`series-state.ts:60-71`), used only for a new task (`typed-repeat.ts:57`). [CMD-60]: "set as [DATA-53] sets one over the task's dates after the edit". No test covers a removed own date that the task then inherits (`operations/set-repeat.test.ts:194-260`).
- **Canonical:** `subjectOfPlanned` for the row edit too, as decision 1 says: `typed` and `planned` the task's own groups after the edit (its stored row with the edit's groups), `inherited` the groups its parent passes down (R-431's one reader, the same one a new task uses). `rowRepeat` then has one way to build a subject, with the new task's.
- **Steps:** have `rowRepeat` take the inherited groups (read once by the caller, beside `getTask`, in `editTaskInRow` and `previewRowEditRepeat`), build the subject with `subjectOfPlanned`, and drop the hand-laid row. A test: the case above, its anchor, date and rule equal to a plain row edit removing the due followed by `setRepeat` `every week`; and the same with no parent (nothing inherited).
- **Spec or ADR:** none: the code meets [CMD-60] and decision 1.
- **Guard:** the test above, built from the real flow (row edit vs edit then *Repeat…*), in `set-repeat.test.ts`.
- **Status:** fixed in 1cd923e (with R-431)

#### R-431 What a new task inherits is read twice: `passedDown` reads its parent's dates, then `inheritedGroups` reads the same parent again for the groups' other columns
- **Severity:** minor
- **Evidence:** `packages/core/src/into-view.ts:341` passes `passedDown(ctx, schema, values.parentId)` (`into-view.ts:349-363`: the parent's `tasks_v` row, each inherited field's value, nothing in a loop or past `MAX_DEPTH`) to `newTaskRepeat`, whose `inheritedGroups` (`typed-repeat.ts:30-38`) reads the parent's `tasks_v` row a second time (`decodedTasksOf(ctx, schema, [parentId])`) to take each passed date's whole group (time, zone, instant), gating on `passed[f] !== undefined`. The owners' row "Own and inherited values; what a child of a task inherits" (`docs/owners.md:45`) names `own-values.ts` and `inherited-under.ts`; `inheritedUnderOf` already carries an inherited date's instant beside its date (`inherited-under.ts:46-55`, `:78-80`). Two readers of what a parent passes down, one carrying the group whole and one not.
- **Canonical:** `passedDownAll` returns each inherited date's group whole (its date, time, zone and instant, as `tasks_v` carries it and `inheritedUnderOf` passes the instant), and `newTaskRepeat` takes that record; one read of the parent. R-430's fix reads the same record.
- **Steps:** add the group columns to `passedDownAll`'s record for each inherited date field; delete `inheritedGroups`; check `applyChangesToRowTx`'s callers ignore the extra columns (they read by field name).
- **Spec or ADR:** none.
- **Guard:** the owners' row names `passedDown` as the one reader of what a new task inherits; the existing test of a subtask's inherited anchor (`set-repeat.test.ts:175`) covers the move.
- **Status:** fixed in 1cd923e

#### R-432 R-426's class is back: `ownValues` spells "still repeats" a sixth way, and the UI decides by status that a done task's row edit reads no repeat
- **Severity:** minor
- **Evidence:** `packages/core/src/own-values.ts:36-37`: `statusOf(task.status) === 'done' ? null : readRecurrence(task.recurrence)`, then "not `'unreadable'`": exactly `stillRepeats` (`recurrence.ts:33-36`, D140: open, and a repeat that reads), which R-426's fix made the owner, in the same range before 8d. Beside it, `packages/ui/src/logic/quick-entry.ts:235` decides `noRepeat: task.status === 'done'` (the raw status, not `statusOf`), which `quick-scan.ts:46`, `completion.ts:40` and `EntryField.vue:68`, `:212` read. "A done task takes no repeat" is now decided in `repeatPlan`'s refusal, `repeatSelected.anyDone` (`commands/repeat-selected.ts:42`), `ownValues` and `rowOwn`; the last two answer one question for one row edit (no tint, no repeat read) in two layers. `recurrence-null-check` (`scripts/arch/date-signatures.ts:20-24`) doesn't see it: the copy reads through `readRecurrence`, not a null check.
- **Canonical:** `ownValues` takes its repeat from `stillRepeats`; whether a row edit reads a repeat comes from core with it (`OwnValues` or a core `readsRepeat(task)`, the status read through `statusOf`), and `rowOwn` passes it on rather than deciding it.
- **Steps:** use `stillRepeats` in `ownValues`; move `noRepeat`'s rule to core beside it; `rowOwn` reads it.
- **Spec or ADR:** none.
- **Guard:** widen `recurrence-null-check`'s owner list to say `stillRepeats` for "repeats and is open", and add a signature case for `readRecurrence(` beside a `'done'` status check outside `recurrence.ts`; a test in `set-repeat.test.ts:217`'s case that the row edit's `noRepeat` and the own tint come from one core answer.
- **Status:** fixed in the minor batch after 1cd923e (the next commit)

#### R-433 The two writers take a repeat's columns through two hooks of different names and shapes, and `repeatColumns` names three different things
- **Severity:** minor
- **Evidence:** `packages/core/src/tasks.ts:197-198, 216`: `createTaskTx`'s `TaskInsert.repeatColumns?: (groups) => Row`; `tasks.ts:238-246`: `updateTasksTx`'s `TaskUpdatePatch.moreColumns?: (row, groups) => Row`, the same idea (columns a typed repeat adds after the groups are worked out, in the same write, ADR 157). `repeatColumns` is also `repeat-plan.ts`'s function `(row, plan, clock)` (`repeat-plan.ts:350`, imported by `typed-repeat.ts:13`) and a local closure in `into-view.ts:332`. The input type with a repeat is spelled twice: `NewTaskInput = NewTask & { repeat?: NewRepeat }` (`into-view.ts:322`) and `quickTaskFields`' return `Omit<NewTask, 'title'> & { repeat?: NewRepeat }` (`quick-entry.ts:141`).
- **Canonical:** one hook, `moreColumns(row, groups)` with `row` null for an insert (as `editedGroups(edits, own | null)` takes the stored row or none), on both writers; `repeatColumns` only the plan's function; `quickTaskFields` returns `Omit<NewTaskInput, 'title'>`.
- **Steps:** rename and reshape `TaskInsert`'s hook; rename the closure in `makeNewTaskTx`; type `quickTaskFields` by `NewTaskInput`.
- **Spec or ADR:** none.
- **Guard:** the types (one `MoreColumns` type both writers take).
- **Status:** fixed in the minor batch after 1cd923e (the next commit)

#### R-434 The summary line's dates are read from the write's groups by hand, not as `tasks_v` reads a group
- **Severity:** minor
- **Evidence:** `packages/core/src/typed-repeat.ts:99-105`, `previewDates`: any string in a date column is the date, any string in its time column the time. `ownGroupOf` (`date-group.ts:41-50`) is how a group reads as `tasks_v` reads it: a fixed time only with a zone and an instant that fits. A row edit's preview lays the stored row under the write's columns (`typed-tasks.ts:89`), so a stored fixed time whose instant is missing (the repair's case, which an edit keeps, `keptGroupOf`) shows on the summary line while the row, after the write, shows none until the repair. A third reading beside the two B-128 names; B-128 is about those two, not this one.
- **Canonical:** `previewDates` reads each field through `ownGroupOf`.
- **Steps:** replace the hand reading; a case with a missing instant in `set-repeat.test.ts:249`'s preview test.
- **Spec or ADR:** none.
- **Guard:** the test; B-128's one reader, when it lands, covers this caller too.
- **Status:** fixed in the minor batch after 1cd923e (the next commit)

#### R-435 The entry row's input is mapped from its place twice, for Enter's command and for the preview; and the row editor's `'no title'` now also means a refused repeat
- **Severity:** minor
- **Evidence:** `apps/app/src/state/entry.ts:132-134` maps the entry row's place to a command and its arguments (`task.newBelow` pinned on the task above, `task.newSubtask` on `e.parent`, else `task.new`), and `task.newBelow` reads the parent when it runs (`commands/tasks.ts:90-93`, `sibling?.parent_id`, which another device may have changed, [CMD-22]). The preview maps the same place again (`entry.ts:190-197`, `entryRepeatPreview`: `parentId` from `state.entry.parent`, `below` from the place), so under sync the line can plan for a parent the write won't use. `entryTaskInput` (`typed-tasks.ts:44`) shares only the last step. In the row, `TaskRow.vue:85-94` returns `'no title'` for a refused repeat too (`field.value?.refused ? 'no title'`), and its comment still says "the summary line says 'Needs a title'"; `TaskList.vue:259-261` says "null when nothing is left for the title" above a line that now also returns null for a refusal.
- **Canonical:** one function from the entry state to the command and its input, which `submit` runs and the preview plans (the preview reading the parent as the command does); the row editor's sentinel named for what it is ("nothing to save").
- **Steps:** extract the mapping from `submit`; the previewer calls it; rename `'no title'` and fix the two comments.
- **Spec or ADR:** none.
- **Guard:** reviewer item (the mapping's one caller each); a store test that the preview's input equals the input `submit` sends for each place.
- **Status:** the row editor's sentinel and comments fixed in the minor batch after 1cd923e (the next commit); the place mapped twice deferred to B-138 (a moment's difference under sync, the write right)

#### R-436 `createTask`'s list of fields it accepts, which [AGENT-10] says the agent's `create_task` shares, now takes `repeat`, which ADR 204 keeps from the agent until Phase 8
- **Severity:** minor
- **Evidence:** `packages/core/src/operations/tasks.ts:37`: `NEW_TASK_FIELDS` gains `'repeat'`, and `createTask` refuses any other field "[AGENT-10] as an update refuses one" (`:63`). `docs/spec/agent-api.md:25` maps `create_task` to `createTask`; [AGENT-10] (`:40`) lists the fields it takes, no repeat; ADR 204 decision 9: "The agent's `create_task` doesn't take a repeat until Phase 8 specifies it ([AGENT-10], W-10)". No agent code exists yet, so nothing is wrong today; when the tool is wired to `createTask` it takes a repeat no spec describes.
- **Canonical:** the agent's tool gets its own accepted list (`NEW_TASK_FIELDS` without `repeat`) or [AGENT-10] says the repeat is accepted; one of the two, written down now.
- **Steps:** a note in [AGENT-10] (or the backlog) that the tool's list must leave `repeat` out until Phase 8, or split the list now.
- **Spec or ADR:** a line in [AGENT-10] either way.
- **Guard:** a test of the agent tool's refusal list when the tool is built (Phase 8).
- **Status:** fixed in the minor batch after 1cd923e (the next commit)


#### R-437 *Repeat…* opened from the palette had a main-thread task of about 400 ms at 10,000 tasks (Chromium 4× slower), over the sweep's 200 ms
- **Severity:** minor (the owner, 2026-11-12: at the sweep's 4× slowdown this is about 100 ms in use, not something a person would notice; no engineering to get under the number)
- **Evidence:** `perf:sweep` on ea7c3735: 411 ms (phone, first run) and 402 ms (desktop, second run), the limit 200 ms (`tests/perf/sweep.spec.ts:279`); in each run the other arrangement passed, and both passed at b2de7e70. Over in one arrangement per run, not every time: most likely R-416's stray long task (as *Change theme…* at 336 ms the same run), not the picker's own work. Nothing in this range changes the picker's path.
- **Canonical:** a short look (about 15 minutes) for work that grows with the list, the one thing worth fixing: does opening the picker for one task read, scan or compute over every task (`repeatSubjectsOf`, the rows, `skipHint`, the palette's `available`)? If so, fix that; if not, close it as the stray task, with a named limit for `task.setRepeat` in `OWN_LONGEST_TASK_MS`, its reason the two measurements.
- **Steps:** read the path; then the fix or the limit.
- **Spec or ADR:** none.
- **Guard:** `perf:sweep`.
- **Status:** done: the picker reads only the tasks it acts on (`repeatSubjectsOf` → `decodedTasksOf`, `tasks_v` built for those ids; `repeatSelected`, `skipHint`, the suggestions over the selection; the palette's `available` over the commands), nothing over every task: the stray task. A named limit, 500 ms, for `task.setRepeat` in `OWN_LONGEST_TASK_MS`

#### R-438 *Edit in the row* is just over the sweep's limit on the desktop in both runs (202 ms, 204 ms)
- **Severity:** minor
- **Evidence:** `perf:sweep` on ea7c3735, the desktop: 202 ms, then 204 ms (limit 200). This range adds to the row editor's opening `ownValues`' repeat (`readRecurrence`, `formatRepeat`), the repeat tint and `EntryField`'s `repeatAsk` computed (a `JSON.stringify` of the typed values); none looks costly, and the step passed on the phone both times.
- **Canonical:** the owner's speed bar (2026-11-08, again 2026-11-12): a guard missed by a little gets a named limit, not engineering; about 50 ms in use.
- **Steps:** a named limit for `task.rename` in `OWN_LONGEST_TASK_MS`, its reason the two measurements.
- **Spec or ADR:** none.
- **Guard:** `perf:sweep`.
- **Status:** done: a named limit, 250 ms, for `task.rename` in `OWN_LONGEST_TASK_MS`

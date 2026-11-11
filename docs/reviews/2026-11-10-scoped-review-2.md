# Scoped review, 2026-11-10, the second (ADR 170)

Reviewed up to: `c81e543`

**The sweep** (`perf:sweep`, ADR 186 decision 4), on 1514a39, the range's last product commit (c81e543 after it changes only tests). It was run twice:
- **First run**, with the load average about 10–12 from another project's processes at its start:
  - Desktop went over on *Filter syntax* (`help.filterSyntax`) on a task, 514 ms.
  - Phone went over on *Tags* (`task.setTags`) on a task, 293 ms, and *Show tag…* (`tag.show`) on a task, 275 ms.
- **Rerun alone**, at load about 3–5:
  - Desktop passed whole.
  - Phone went over on *Priority* (`task.setPriority`) on a task only, 376 ms. The three commands over in the first run passed.

**Not a finding.** Each run's commands over are different, and each passed in the other run. The phone's first run doesn't list *Priority* among its 15 longest tasks (the shortest listed was 275 ms), so that run measured it under 275 ms. That pattern is one stray long task landing on a different command each run, not a slow path. Nothing in the range touches *Priority*'s path:
- The range's product code is the completion writer, the copy, the subtasks and skip/remove.
- Its other changes on that path are shared and cost next to nothing: `taskPropId`'s context narrowed to `Pick<…, 'storage'>`, tasks_v's `repeat_done` bound (`BETWEEN 0 AND 2^53-1` for `>= 0`), and ui's `formatDayDate` reading `dateParts` three times instead of twice.
- 376 ms is at Chromium 4 times slower, about 95 ms at full speed. That is far below the owner's bar of "massively inefficient" (R-342's status).

One thing to watch: *Priority* on a task has now gone over twice in recent sweeps, at 337 ms under load 9 (`2026-11-09-scoped-review-3.md`) and at 376 ms here at load 3–5. If it goes over a third time, record a profile of that one command (its longest task's stack) before deciding anything.

Range: `696ced9..c81e543`. The product commits:
- affbc2e, 751f0eb: the previous report's R-408–R-411, with their review fixes.
- 7775d32, d6fa5a3: unit 7a-2, the done copy ([DATA-57], [DATA-18], [EXP-09]; D132).
- 0705eba, 0a69165: unit 7b, a series' subtasks ([DATA-56]; D133).
- 1514a39, c81e543: unit 7c-1, skip and remove ([DATA-61]), undo and reopening specified ([DATA-60]); D134.

The concepts reviewed, each searched across the repo:
- **A done copy's identity:** `doneCopyKey`, `doneCopyId`, `copyIdOf`, `FORMULAS.task`/`ROW_FORMULAS`/`formulaIdOf`, the import's id check and `NAMED_ROW.task`, `isCopy` (series-subtasks), tasks_v's `repeat_of`/`copy_of` readers, filter's `REPEAT_COLUMNS`, and `COLUMN_GROUPS`' copy group.
- **What a copy holds:**
  - The row: `copyRow`, `writableValues` (and the `importedValues` it replaced), `BOOKKEEPING`, `revivedCreation`, `leftAlone`/`isLive`/`creationUndone`/`lifecycleOf`.
  - Its own rows: `writeOwnRowsTx`, `TASK_ROW_TABLES`/`ofTask`, and every other list of a task's own tables.
  - Its place: `newPlaces`, `blockPositionKeys`/`siblingsOf`.
- **A series' subtree:** `seriesTreesTx`, `treeRowsTx`, `walkDown`, `inTreeOrder`, the parent-loop fallback, and `writeCompletionsTx`'s resets, `refuseRewrite` and its `copied` outcome.
- **The outcome of moving a series on:** `Completion`, `CompletionPlan`, `Skipped`, and the Complete command's label.
- **Skip and remove:** `skipOccurrence`, `removeRepeat`, `NO_REPEAT`, `completionPlan`'s second caller, and every other write of `recurrence`/`repeat_done` (`createTaskTx`, `copyRow`).
- **The caller list:** `completion-callers.test.ts`'s forms (N1's widened status form) against every status write.
- **The previous fixes:** `dateParts`, `isoDate`, `dayMonthText`, `shortDateText`, `isoDayOf`, `weekdayCode`, `placeInWeek`, `repeatProblems`, the stored-readers entries for `recurrence` and `repeat_done`, and the two new signatures.

Read first:
- The backlog. B-127 and B-128 (R-406, R-407) are still open as deferred. B-129–B-131 hold N2, the clock-change anchor and decision 28's undo-first order, so none of them is repeated here.
- R-408–R-411. All are fixed, and the fixes hold:
  - No product file outside filter's `dates.ts` reads or builds a date's parts by hand.
  - No product file outside `repeat-rule.ts` indexes `WEEKDAYS` (both checked by grep across `packages` and `apps`).
  - tasks_v's count has the same bounds as `repeatDoneOf`.
  - The import refuses an unreadable repeat or count (`repeatProblems`).
  - N1's form is widened.
- The commit reviews of 7775d32, 0705eba and 1514a39. What they closed is not repeated here.

Checked and sound, not findings:
- **The walk** (`seriesTreesTx`) does what [DATA-56] and D133 say:
  - A candidate under no task that moves forward, or under a copy, moves forward.
  - Below one, a task that is done or completed in the step is reset and copied under its nearest copied ancestor's copy, even below an open subtask.
  - A copy and all below it are left alone.
  - A recurring subtask completed with its series is `copied`, not moved forward.
  - A candidate in a parent loop moves forward alone.
- **A copy's id** has one key function (`doneCopyKey`), used both by the writer (`doneCopyId`) and by the import's check (`FORMULAS.task`), so the two can't part.
- **The copy's row** takes every column but the storage's own, the id and `updated_by`. `tables.test.ts` holds `TASK_ROW_TABLES` to the schema's `task_id` tables.
- **Skip** reuses `completionPlan`, so it can't count or date differently from a completion. It refuses before any write.
- **Remove** writes the rule and the count together, as `COLUMN_GROUPS` and decision 52 require.
- **Tests:** the done-copy, series-subtasks, repeats, recurring, tables and ids unit tests and `completion-callers.test.ts` passed when run for this review (8 files, 79 tests).

#### R-412 `export.ts` lists a task's own tables by hand, beside the catalogue fact `TASK_ROW_TABLES` that d6fa5a3 made for exactly that list
- **Severity:** minor (priority 1; lesson 1; CLAUDE.md rule 4).
- **Evidence:**
  - The owner: `packages/core/src/tables.ts:12` (`ofTask`), `:34` (`TASK_ROW_TABLES`). `tables.test.ts` holds it to the tables whose schema has `task_id`. Review F3 of 7775d32 (d6fa5a3) made it "a fact of the table catalogue … replacing a hand-written list".
  - The copy: `packages/core/src/export.ts:18-23` (`EXPORTED`) writes the same three tables by hand, each with the same clause (`WHERE task_id NOT IN (SELECT id FROM task WHERE ${taskIs('gone')})`), so that [EXP-05] leaves out the rows of a task deleted forever.
  - A fourth table of a task's rows would get its place in the copy from the catalogue, but the export would still carry its rows for purged tasks. Nothing would fail: [EXP-05] would just stop being true for it.
  - The fix of the copy's list was applied where the review named it. The sweep didn't reach the export.
- **Canonical approach:** `TASK_ROW_TABLES` is the one list. `EXPORTED` becomes `{ task: …, ...Object.fromEntries(TASK_ROW_TABLES.map((t) => [t, OF_A_TASK_NOT_GONE])) }`, the clause named once.
- **Guard:** the catalogue test already pins `TASK_ROW_TABLES`. Deriving `EXPORTED` from it is the guard (CLAUDE.md rule 4: lists a guard checks are derived from the catalogue). Optionally, an export test that a purged task's rows of every `TASK_ROW_TABLES` table stay out, looping over the list.
- **Status:** fixed: `EXPORTED` built from `TASK_ROW_TABLES`.

#### R-413 The caller list's "status column written" form doesn't see the done copy's status write, and its comment doesn't name it among the writes it can't see
- **Severity:** minor (priority 6; lesson 8).
- **Evidence:**
  - D131 and decision 26: `tests/integration/completion-callers.test.ts` lists "every write of a task's status", so that a new one is seen in review. Its form (`:30-33`, widened for N1 in affbc2e) matches a `.update|insert|upsert|upsertKnown(` call with `status` in its own text. It lists `completions.ts`, `repairs/statuses.ts` and `tasks.ts`.
  - `packages/core/src/done-copy.ts:59` writes `tx.upsert('task', c.id, copyRow(…))`, and `copyRow` (`:84`) puts `status: 'done', completed_at: …` in the row. The call's text names no `status`, so the form doesn't find the file, and the test passes without it.
  - That write isn't only a new row's:
    - Over a live copy (E-18, an anchor moved back onto a completed date) it rewrites an existing row's status.
    - Over a copy reopened from the Logbook ([DATA-60]) it turns `open` back into `done`.
  - The comment at `:26-29` names what the form can't see: a new task's insert, import's `upsertKnown`, undo's revert and reapply. It doesn't name this one.
  - Lesson 8's case: a search built for one form (the column named inside the call) meets a second (the row built by a helper).
- **Canonical approach:** add `packages/core/src/done-copy.ts` to the form's files, through a second alternative that sees a task row built with `status` as a key (`/\bstatus:\s*'done'/` in product code, or the form widened to object literals that hold `status` beside `completed_at`). If no regex can tell it, name `copyRow` in the comment's list of writes the form can't see.
- **Guard:** the test's own "the forms see a call" case, extended with `copyRow`'s line as a case to catch.
- **Status:** fixed: a second form, "a task row built done" (`status: 'done', completed_at`), lists `done-copy.ts`, with its own let-through cases.

#### R-414 A series moved on has two outcome types that name the same things differently: `Completion` and `Skipped`
- **Severity:** minor (priority 4: names that disagree across layers; priority 1).
- **Evidence:**
  - `packages/core/src/tx.ts:27-30`, `Completion`: `{ outcome: 'advanced'; next; skipped }`, and a series that ended is `{ outcome: 'done'; ended?: true }`.
  - `packages/core/src/operations/repeats.ts:13`, `Skipped`: the same move is `{ outcome: 'skipped'; next; skipped }` (its outcome and its count share one word), and the end is its own outcome, `{ outcome: 'ended' }`.
  - Unit 8's toasts word both "next Wed 11 Nov (2 skipped)" (decision 23) and the series' end (decision 31's "That was the last one", [DATA-54]'s ended completion). With two shapes, unit 8 needs two readers or a mapping between them.
  - The skip's question "can this task be skipped" is written inline at `repeats.ts:25`: `statusOf(row.status) === 'done' || (plan.outcome === 'done' && !plan.ended)`. D134's reason for refusing is that the command's `when` keeps such tasks out. Unit 8's `when` therefore needs the same predicate, and today it can only copy it.
- **Canonical approach:**
  - One shape for "the series moved to `next`, `skipped` passed over" and one for "the series ended". `Skipped` is `Extract<Completion, { outcome: 'advanced' }> | { id; outcome: 'ended' }`, or `Completion`'s `ended` is lifted into its own outcome so both agree.
  - The skip predicate is exported from core (`skippable(row, clock)`, built on `completionPlan`), for the operation and unit 8's `when`.
  - This can wait for unit 8, which gives both their first reader, but it should be done there, not after.
- **Guard:** the type. A toast helper typed on the shared variant can't take a shape that drifts.
- **Status:** fixed in 61c89dc (B-132: `SeriesMove`, `ended` in both outcomes, the exported `skippable`; confirmed by the 2026-11-11 scoped review).

#### R-415 ADR 200 still names `setRepeat(ids, rule | null)` as the operation and unit 7(c) as one unit; D134's split and `removeRepeat` are recorded only in decision 31's note and the delegated decisions
- **Severity:** minor (priority 5).
- **Evidence:**
  - D134 (`docs/reviews/2026-10-20-delegated-decisions.md`, end) picks `removeRepeat(ids)` now, `setRepeat` with unit 8, and splits 7c into 7c-1 and 7c-2 (drops, decision 27).
  - `docs/adr/200-times-recurrence-and-notifications.md` still says otherwise in four places:
    - `:78`, decision 37: "Operations: `setRepeat(ids, rule | null)`, `skipOccurrence(ids)`".
    - `:190`, the build order's unit 7: "(c) undo, skip, remove, drops", one unit.
    - `:48`, decision 26's as-built note: the drop's toast waits "until unit 7c (decision 27)", which is now 7c-2.
    - `:204`, Consequences: "The agent (Phase 8) gets `setRepeat`, `skipOccurrence`".
  - Decision 31's as-built note (`:68`) names `removeRepeat(ids)` but not the split.
  - "7c-2" appears in no doc but D134. R-411 found the same gap for the import checks: the build order is where a unit's scope is read, and progress.md's "Next" still says "unit 7c" as a whole.
- **Canonical approach:**
  - An as-built line on decision 37: `removeRepeat(ids)`, and `setRepeat(ids, rule)` with unit 8, the agent's operations to match.
  - The build order's 7(c) split as D134 says: 7c-1 (undo, skip, remove) and 7c-2 (drops, decision 27, with the [S, P] drop).
  - Decision 26's note pointed at 7c-2.
- **Guard:** the reviewer's item for spec and ADR agreement. No check can read an ADR's prose against a delegated decision.
- **Status:** fixed: decisions 26, 37, the build order and Consequences name 7c-1, 7c-2 and `removeRepeat`.

## Open question

- **A reopened copy is still history to the advance.**
  - [DATA-60] says reopening a done copy "makes it an ordinary open task: it keeps `repeat_of`".
  - [DATA-56] and D133 say "a done copy, and everything below one, is never reset, reopened or copied". The code tells a copy by `repeat_of` alone (`series-subtasks.ts:27`, `isCopy`), whatever its status.
  - So a reopened copy that the person moves under a live series is not reset or copied when the series next moves on, done or not, and nothing below it is either. An "ordinary" subtask would be.
  - The intended behaviour isn't stated. Is a reopened copy still history (then [DATA-60]'s "ordinary" needs that exception), or does reopening make it a plain subtask to the walk (then `isCopy` asks for `status = done` too, which changes what D133 protects)?
  - The case needs a person to reopen a copy and then indent it under its series, so it can wait for unit 8, where *Reopen* on a copy and its toast are built.

**Answered** (by the author, from ADR 200 decision 24: "rows with `repeat_of` are never reset, copied or reopened by an advance"): the code is right; [DATA-60] now says a reopened copy keeps `repeat_of`, so it and everything below it is history a series' move forward never resets or copies.

# Scoped review, 2026-11-11 (2) (ADR 170)

Reviewed up to: `b2de7e70`

**The sweep** (`perf:sweep`, ADR 186 decision 4), run by the author alone on b2de7e70, three times:
- **First run**, the load falling from 14 to 3: every timing passed in both arrangements; the steps that write every task over their ceilings as excused (B-101). It failed on coverage alone: *Skip this one* and *Open its series* were never offered, since the large dataset holds no repeating task and no done occurrence. The sweep gains two contexts, *a repeating task* (a repeat set through `task.setRepeat`, removed after) and *a done occurrence* (a task without subtasks written as another's done copy, as a synced step leaves one, and put back after), each with a tear-down so the contexts at scale run as before (`tests/perf/sweep.spec.ts`, `tests/e2e/support/perf.ts`).
- **Second run:** the new set-up's own query found no top-level task without subtasks (the dataset has none); it now takes any two tasks without subtasks.
- **Third run**, the load rising to 5–7: every command reached in both arrangements. The desktop passed. The phone went over once, *Set due date* (`task.setDueDate`) on a task, 353 ms: it passed in the first run, the range doesn't touch the date picker it opens, and it went over in one arrangement under load, so it is no finding, R-416's stray long task again (the owner's question there stands).

Range: `06041bd..b2de7e70`. The product commits:
- 41947ab, d5b44a0, df45dfb: the previous report (R-416–R-421) and its fixes.
- 0ae67ff, 7b4e05d, 2e35721: unit 8b-1 (the three repeat commands, `repeatSelected`, their toasts, the picker).
- 11bf749, 06020fe, e0e88230, efddb69: unit 8b-2 (the builder, D138; B-135, a picker's late re-highlight).
- e3a3704: unit 8c-1 (the `repeats` field, [FILT-24], its ↻ chip, D139).
- e826c15, 8c66458: unit 8c-2 (the panes' Repeat rows, the menus, *Open its series*).
- 5edf8a2, df0c5b1, 044bfde: unit 8c-3 (the toasts of reopening an occurrence and deleting a series).
- b2de7e7: the chip chooser's lists.

The concepts reviewed, each searched across the repo:
- **A repeat's subjects and the plan a preview shares with the write:** `subjectOfView`, `decodedTasksOf`, `repeatPlan`, `parseRepeatFor`, `anchorDateOf`, `defaultAnchorOf`, `datesMove`, `phraseForAll`; `setRepeat`, `repeatPreview`, `controlsFor`, `builderStart`; every `decodedTasksOf(…).map(subjectOfView)`.
- **What a day gives a repeat:** `suggestionsOn`, `controlsOn`, every `Math.ceil(date / 7)` and `nth === 5`.
- **The builder:** `RepeatControls`, `repeatOfControls`, `phraseOfControls`, `repeatWarnings`, `anchorChoices`, `RepeatBuilder.vue`, `state/repeat-builder.ts`, `builderBack`, the overlay order, `REPEAT_BUILDER_KEYS`; `REPEAT_MAX`, `nthText`, `dayName`.
- **Whether a task repeats:** the `repeats` column, `readRecurrence`, every `recurrence === null`/`!== null`, `seriesState`'s kinds; `repeatSelected`, `removeRepeat`, `deleteTasks`, `reopenedSeries`, `occurrenceSeries`, `isDoneOccurrence`.
- **The read-only field:** `YesNoField`/`FlagField`, `YES_NO_FIELDS`/`FLAG_FIELDS`, every `type === 'boolean'` over the catalogue, `isFlagField`, `decodeTaskRow`, the inversion's refusal, Settings' list.
- **A repeat as shown:** `repeatShown`, `repeatText`, `repeatRow`, `bulkRepeatRow`, `currentRepeat`, `selectionSummary`'s `repeat` and `anyDone`, `repeatLabel`, the chip in `format.ts`.
- **Whether *Repeat…* is offered:** `task.setRepeat`'s `when`, `RepeatRow.picks`, the menus' and the picker's `offeredOf(commandsOn)`.
- **The series toast:** `SeriesStep`, `undoableSeries`, `recorded`, `movesASeries`, `series-words.ts`, `completedBy`/`completedText`, `toastFor`.
- **Opening a task as the palette does:** `openTask`, `openTaskNow`, `loadRows`.
- **The stored repeat in tests:** `repeatStored`, `recurrenceText`, every hand-written `recurrence` JSON.

Read first:
- The backlog. B-136 (a drop's reopening) and B-127–B-130, B-134 are open and not repeated here.
- R-416–R-421:
  - R-417–R-421 hold. `completedText` is the label's and the toast's one wording. `tx.complete` has one caller (`tasks.ts:167`). `withTasksViewOf` is private to `query.ts`. Decision 25 names `takeBack`. The owners' rows name the new functions.
  - R-419's class is back in the range's new UI test and stories (R-427).
  - R-416 stays the author's (the sweep).
- ADR 204 (decisions 10–18, 20 and their as-built notes), D137–D139, and [CMD-58], [UI-51], [UI-84], [UI-102]–[UI-104], [FILT-24], [INV-22], [PROP-13], [DATA-16].

Checked and sound, not findings:
- **`FlagField` from `settable`:**
  - Every list a flag is set through reads `FLAG_FIELDS` or `isFlagField`: quick entry, `rule-changes.ts`, `own-values.ts`, `inherited-*`, `tasks-view.ts`, `setFlag`, and the panes.
  - `YES_NO_FIELDS` is read only by the decoder.
  - The inversion refuses `repeats` by `settable` (`invert.ts:117`).
- **`completeTaskTx`** goes through `statusesTx`, so a drop's completion is recorded where every other is (R-418).
- **`undoableSeries`** records a step as `undoable` does (`recorded`). An empty step emits no event. The set command's "already" notice is its own, as D137 says.
- **The reopen and delete operations' callers:** each has one caller, the command, so the contract change moved every caller.
- **`isDoneOccurrence`:** `tasks_v` exposes `copy_of` (`tasks-view.ts:245`), so a subtask's copy is told apart from the series' own occurrence on view rows and stored rows alike.
- **A done series' Repeat row:**
  - It says "Ended" for kind `last`, which is right.
  - An ended completion writes done without counting (`completions.ts`), so `seriesState` reads the stored count as on its last.
- **B-135's re-highlight:** Reka's `highlightFirstItem` runs `changeHighlight` on its next tick, which always emits `highlight`. So the frame's count is ours plus the person's.

#### R-422 The builder's *Repeats* row shows the tasks' own date as chosen while the phrase names a date it doesn't offer, and that choice can't be undone from the row
- **Severity:** minor (priority 5: the control says one thing, the write does another; priority 2: the choice that is on is decided in the component).
- **Evidence:**
  - `packages/core/src/repeat-builder.ts:182` (`anchorChoices`) offers *due date* or *deadline* only when every task has that date (ADR 204 decision 14).
  - `controlsFor` and `builderStart` set `controls.anchor` from the phrase (`repeat-builder.ts:67`, `:77`). A phrase may name a date the task lacks: Q6 gives that date the first occurrence.
  - `packages/ui/src/components/RepeatBuilder.vue:47`, `anchorOn`: when the named date isn't offered, the tasks' own choice is drawn as on. The comment's reason ("it is the one they follow anyway: from due on a task that follows its due date") holds only when the named date is the default.
  - Case: one task with a do date and no deadline, "every mon from deadline" typed (in the picker, then *Custom…*, or in the phrase line):
    - The row shows *do date* on.
    - The phrase line and the write say "from deadline", and the preview says "Deadline set to …".
    - Pressing *do date* changes nothing: it is already on, and the single toggle group's empty value is ignored (`v && set(…)`). So the person can't go back to the do date from the row, only by editing the phrase.
  - No test covers a named anchor that isn't offered (`repeat-builder.test.ts:101-103`).
- **Canonical approach:**
  - Core's `anchorChoices(subjects, named)` says which choice is on and always includes the date the controls name. The component draws what it is given and decides nothing.
  - Whether a named date the tasks lack is offered with words of its own, or the builder drops it to the default when it opens, is the owner's choice. That is an open question on decision 14 against Q6. The recommended answer is to offer it, so the row shows what will be written.
- **Guard:** a test in `repeat-builder.test.ts`: for every `controls.anchor` over subjects with and without each date, exactly one choice is on, and it is the anchor `phraseOfControls` writes.
- **Status:** fixed in 5acfa74 (D142; review F1 of it, 44a215c)

#### R-423 What a day gives a repeat is worked out twice, in the picker's suggestions and the builder's start, and the two already disagree on a month's last day
- **Severity:** minor (priority 1).
- **Evidence:**
  - `packages/core/src/repeat-choices.ts:39-53` (`suggestionsOn`) works out the weekday code, `nth = Math.ceil(date / 7)` with the 5th read as last, and the month day with a month's last day read as `-1` ("Every month on the last day", [UI-102]).
  - `packages/core/src/repeat-builder.ts:45-52` (`controlsOn`) works out the same weekday code and the same `nth` with the 5th read as last, but `monthDays: [date]`, with no last-day reading.
  - On a task due Mon 30 Nov:
    - The picker suggests *Every month on the last day*.
    - *Custom…*, switched to *month*, gives "every month on the 30th" and its own warning, "Months without a 30th are skipped." with *Use the last day instead*.
- **Canonical approach:** one function in core, the parts a day gives a repeat (`{ weekday, monthDay, nth, month, day }`, with the last day and the last weekday read as the suggestions read them). `suggestionsOn` and `controlsOn` both build from it. Whether the builder should start on the last day is the spec's to say ([UI-102] states it only for the suggestions). The recommendation is that it should, so *Custom…* opens on the rule the picker suggested.
- **Guard:** a test that for days across a month (the 1st, the 29th to the 31st, a 5th weekday, the last day of February), the builder's monthly controls from `controlsOn` write the picker's monthly suggestions.
- **Status:** fixed in 5acfa74 (D141)

#### R-424 The repeat picker and builder read their tasks in `tasks_v`'s order, not the selection's, so the preview can name a different "first refused" task than the write; the read is spelled three times
- **Severity:** minor (priority 5: [UI-102] says the line shows "a phrase the write would refuse … its words"; priority 1).
- **Evidence:**
  - `packages/core/src/query.ts:262`, `decodedTasksOf`, has no `ORDER BY`, and `tasks_v`'s `forIds` scan follows the table, not the order asked.
  - `packages/core/src/operations/repeats.ts:49-53`, `setRepeat`: "in the order asked (the first refused is named, review F3 of ac2b45f)". It maps the decoded rows back onto `liveRowsAheadTx`'s order.
  - `packages/core/src/repeat-choices.ts:106`, `repeatPreview`: `plans.find((p) => !p.ok)` over the subjects as read. With two tasks refused (two done tasks selected through a stale `when`, or two with an end before the first date), the line can name the other one.
  - D138's "the controls of several tasks are those of the first's day" (`controlsFor`, `builderStart`) takes the first in the same unordered read.
  - The same read appears three times, `(await decodedTasksOf(…)).map(subjectOfView)`:
    - `apps/app/src/state/repeat-picker.ts:29`
    - `apps/app/src/state/repeat-builder.ts:80`
    - `packages/core/src/testing.ts:243`
  - `setRepeat` reads it a fourth way.
- **Canonical approach:**
  - One reader in core, `repeatSubjectsOf(ctx, schema, ids)`, that returns the subjects in the order asked, skipping a task gone.
  - `setRepeat` builds its plans from it.
  - The picker's load, the builder's refresh and `repeatTestCore` call it.
- **Guard:** a test with two refused tasks selected in the order (b, a): `repeatPreview`'s line and `setRepeat`'s refusal name the same task.
- **Status:** fixed in 5acfa74 (review F2 of it, 44a215c)

#### R-425 Whether the panes' Repeat row opens the picker is decided a second and third time beside *Repeat…*'s `when`, from a different reading of the selection
- **Severity:** minor (priority 1 and 3: ADR 204 Q5's rule in three places; the menus and the picker use the registry instead).
- **Evidence:**
  - `packages/core/src/commands/repeats.ts:19`: *Repeat…* is offered unless `repeatSelected.anyDone`, read from the rows the list has loaded (unknown while one isn't).
  - `packages/core/src/repeat-shown.ts:75-82`, `repeatRow`, sets `picks: false` on a done task.
  - `repeat-shown.ts:59`, `bulkRepeatRow`, sets `picks: !anyDone`. It is fed by `selectionSummary`'s new `anyDone` (`selection-summary.ts:25`, `:64`; `apps/app/src/state/panes.ts:42`), read from storage.
  - The two can disagree: while a selected done task isn't loaded, the command is offered (D137) but the bulk row shows text with no picker.
  - The canonical way exists: the row menu (`apps/app/src/state/menus.ts:59-61`) and the picker's *Skip*/*Remove* rows (`repeat-picker.ts:46-51`) offer a command where `offeredOf(commandsOn(target))` says so (B-36).
- **Canonical approach:**
  - The panes ask the registry whether `task.setRepeat` is offered for the pane's target, and pass that into `repeatRow`/`bulkRepeatRow`.
  - `RepeatRow.picks` stops being decided from `status`, and `selectionSummary.anyDone` goes.
  - The done task's text ("Ended", "Done · repeats again if reopened") stays `repeatRow`'s, as it words a state.
- **Guard:** a store test that for a done task, a done task in a selection of several, and an open one, the pane row's `picks` equals whether the palette offers *Repeat…*.
- **Status:** fixed in 31c16d8

#### R-426 "This task repeats" is spelled five ways, and the deletion and reopening toasts disagree on a repeat that can't be read
- **Severity:** minor (priority 1; priority 5 for the disagreement).
- **Evidence:**
  - `packages/core/src/tasks-view.ts:312`: `t.recurrence IS NOT NULL AS repeats` (the field, [FILT-24]: yes for one that can't be read).
  - `packages/core/src/commands/repeat-selected.ts:40`, `packages/core/src/operations/repeats.ts:110` (`removeRepeat`) and `packages/core/src/operations/tasks.ts:175` (`deleteTasks`): `row.recurrence !== null && row.recurrence !== undefined`, written out three times.
  - `packages/core/src/repeat-shown.ts:22`, `:32`, `:63` and `packages/core/src/series-state.ts:59`: `readRecurrence(…) === null`.
  - `packages/core/src/reopened-series.ts:31`: `repeat !== null && repeat !== 'unreadable'`, and open.
  - The disagreement:
    - Deleting an open task whose repeat can't be read counts it (`deleteTasks`), so the toast says "· it no longer repeats".
    - Reopening an occurrence of a series whose repeat can't be read doesn't count it (`reopenedSeries`), so the toast says nothing of the series, though its `repeats` is yes.
    - A completion treats that series as a plain task (`completionPlan`: `unreadable` → done). [UI-104] says "an open task that repeats" for one and "still repeats" for the other.
- **Canonical approach:**
  - One predicate in `recurrence.ts` beside `readRecurrence`, `hasRepeat(stored)` (a value is set, read or not), for `repeatSelected`, `removeRepeat` and `deleteTasks`.
  - One rule for "a series that still repeats" read by both toasts. The open question for the owner: does a repeat that can't be read count for the two toasts? The recommended answer is no for both, as a completion treats it, which changes `deleteTasks`'s count.
- **Guard:** a signature on `recurrence === null`, `recurrence !== null` and `recurrence === undefined` outside `recurrence.ts` (one form in product code today, listed by `git grep`), and a [UI-104] test of both toasts on an unreadable repeat.
- **Status:** fixed in 31c16d8 (D140)

#### R-427 R-419's class is back: the range's new UI test and stories build `recurrence`'s JSON by hand, the same string twice in one file
- **Severity:** minor (priority 6). R-419 closed it in core's tests, and its guard was a reviewer's item, which didn't hold across four reviewed units.
- **Evidence:**
  - `packages/ui/src/logic/format.test.ts:105`: `JSON.stringify({ v: 1, rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE', from: 'schedule', anchor: 'do' })`.
  - `packages/ui/src/stories/sample.ts:26` and `:34` hold the same text, `'{"v":1,"rule":"FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE","from":"schedule","anchor":"do"}'`, twice.
  - The owner of the shape, `recurrenceText`/`storedRecurrence` (`packages/core/src/recurrence.ts:41-44`), isn't exported from core's index. `testing.ts` imports node modules, so a story can't reach `repeatStored`.
  - The deliberate copies are `recurring.test.ts:31-37` and `stored-readers.test.ts:126`, the reader's tests, which write raw and unreadable forms on purpose.
- **Canonical approach:** export `recurrenceText` (pure) from core's index. The UI test and the stories build their value through it, once in `sample.ts`.
- **Guard:** with five copies after a reviewer's item, a signature against a hand-written stored repeat, both forms (lesson 8): the string `"v":1,"rule"` and the object `v: 1, rule`. It applies outside `recurrence.ts`, and the reader's two tests are exempt with their reason.
- **Status:** fixed in b1982e2 (signature `hand-written-recurrence`; its tests, 27dc94c)

#### R-428 The builder rewrites the phrase owner's words and the rule's limit: 999 twice, an ordinal suffix, a weekday's short name, the ordinal labels
- **Severity:** minor (priority 4: repeated literals; priority 1).
- **Evidence:**
  - `packages/ui/src/components/RepeatBuilder.vue:77` and `:141`: `max="999"` (*Every* and *Times*). The limit is `REPEAT_MAX` (`packages/core/src/repeat-rule.ts:27`), which `repeatOfControls`'s refusals quote (`repeat-builder.ts:92-93`).
  - `packages/core/src/repeat-builder.ts:137`: `` `${short}${short === 31 ? 'st' : 'th'}` ``, right only for 29 to 31. The phrase's own ordinal is `nthText` (`packages/core/src/repeat-phrase.ts:180`).
  - `repeat-builder.ts:127`: `dayName` is a copy of `repeat-phrase.ts:186`.
  - `RepeatBuilder.vue:42`: `NTHS`'s labels "1st"…"5th" spell `nthText` again.
- **Canonical approach:**
  - `nthText` and `dayName` exported from `repeat-phrase.ts`, the warning and the builder's labels built through them.
  - `REPEAT_MAX` exported from core's index and bound to both inputs' `max`.
- **Guard:** the reviewer's item. The repeated-literal checks don't see a number in a template attribute.
- **Status:** fixed in b1982e2

#### R-429 The owners' row names `commands/repeats.ts` for `repeatSelected`, which lives in `commands/repeat-selected.ts`
- **Severity:** minor (priority 5: an owner's statement a reader would follow to the wrong file).
- **Evidence:**
  - `docs/owners.md:25`: "its commands and what the selection holds for them ([CMD-58]) `commands/repeats.ts` (`repeatSelected`)".
  - `repeatSelected` is `packages/core/src/commands/repeat-selected.ts:29`.
- **Canonical approach:** the row names both files: the commands in `commands/repeats.ts`, and `repeatSelected` in `commands/repeat-selected.ts`.
- **Guard:** none beyond the reviewer. No check reads the owners' prose against the code.
- **Status:** fixed in 78790e3

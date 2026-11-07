Reviewed: ADR 200 (proposed, third revision) and `docs/design/phase-6-ui-options.html` at commit `7d32c785`, against round 2 (`2026-11-07-phase-6-design-critique-2.md`, D-01–D-22), round 1's half-resolved items, ADR 035, 157, 199, the spec and the code.

# Phase 6 design critique, round 3

Severity: **blocker** (wrong or unsafe as written) · **must-decide** (a missing decision that would come up mid-build) · **should-fix** · **note**. Decision numbers are ADR 200's.

## Unresolved from round 2

Resolved in full: D-02, D-06, D-08, D-09, D-10, D-13, D-14, D-15, D-16, D-17, D-18, D-19, D-20, D-21. Round 1's half-resolved items are resolved too: C-02 (except the part in D-03 below), C-04, C-05, C-06 (the caller-list test is back), C-11, C-14 (the phase is now in [DATA-55]), C-15, C-17, C-21, C-23, C-26, C-28, C-29, C-30, C-32 and C-35.

What remains:

- **D-01, nearly.** Decision 26 adopts the recorded completion and the step-end writer, and decision 27 sends a drop's dates to the copy. But:
  - D-01 asked for a `Tx` test for each of its three cases (Complete all on a recurring parent with a checklist; a drop of [S, P] onto the Logbook; a drop that sets a date and completes). Unit 6a doesn't name them.
  - As written, the writer can't hand its result to the operation that asked for it (E-01).
- **D-03, half.** Only the copy row is written with `upsert` and `revivedCreation('task')`. Its tag, value and option rows, and the subtask copies, keep the old across-device gap (E-09).
- **D-04, half.** The choice is made (Q-K, option a), but it can't be built as the drop is ordered today. It also misses subtasks dropped with their recurring parent (E-03).
- **D-05, half.**
  - Decision 29 says a click on the held row's checkbox "reverts that step (`revert`), as for a plain task". A plain task's checkbox doesn't revert: it runs `task.toggleComplete` again. On a held recurring task, whose stored status is `open`, that would complete it again (E-04).
  - The HTML still says "X again while it lingers undoes it too" (`phase-6-ui-options.html`, section "Completing it"). That contradicts decision 29 (keys pass over a held row).
- **D-07, half.** The counter and the group are adopted. Decision 28's rule-change outcome has its two cases the wrong way round. Whether the advance writes `recurrence` is unstated, and the outcome depends on it (E-07).
- **D-11, half.** The hook is named. But `Completed.advanced` can't be filled by the operation (E-01), and a context with no hook would silently drop every completion (E-08).
- **D-12, half.** The rule-change outcome is wrong (E-07). One outcome is missing: B edits a date group other than the anchor's while A advances (E-07).
- **D-22, half.** A copy now stores `repeat_date`. A subtask copy's id, `task_done_sub:<parent copy id>:<subtask id>`, still can't be checked from its own columns: `parent_id` is editable, and no column holds the subtask's id (E-10).

## New findings

#### E-01 · blocker · The advance's result can't come back through `Completed`: the operation returns before the step-end writer runs

Decision 26 says `Completed`, the operations' result, "gains `advanced: { id, next, skipped, ended }[]`". But the step-end hook runs in `inTx` after `fn` has returned (`tx.ts:267–271`). `completeTasks` builds its result inside `fn` (`operations/tasks.ts:90–91`), and `runOp` captures an operation's result the same way (`testing.ts:122`). So when `completeTasks` returns, nothing has been advanced, and it can't know the next date, the skipped count or whether the series ended.

The same is true of:
- the drop's `ViewApplyResult[]` (`into-view.ts:210–218`), whose toast decision 27 gives "· next Wed 11 Nov";
- the toast label `task.toggleComplete` builds from `done` (`commands/tasks.ts:172–180`), which `undoable` evaluates after `inTx` (`undoable.ts:11–12`);
- [AGENT-11]'s tool in Phase 8.

**Resolution (decision 26):**
- "The step-end writer's outcome is part of the step: `ChangeSet` gains `completions: { id, outcome: 'done' | 'advanced' | 'copied', next?, skipped?, ended? }[]`. `undoable`'s label is a function of the change set (`label(set)`), so old labels that close over an operation's result don't compile.
- The drop's toast and the agent's `complete_task` read the outcome from the step, not from `Completed` or `ViewApplyResult`, which keep the ids asked for.
- The caller-list test also lists every reader of `completions`."

#### E-02 · blocker · Date property values as an object: an older build's start-up repair sets every one aside, and the form contradicts ADR 035

Decision 16 says "a date property's value is `{date, time?, zone?, at?}` in its JSON". The code has three problems with that:

1. **An older build sets every such value aside.** On every start, `repairOldTypeValues` ([DATA-41]) checks each value with `fits`, which is `literalProblem(p.type, x)` for a date (`repairs/old-type-values.ts:38–43`). An object fails, `textForm` returns `undefined` for an object (`:46–56`), and `finish` moves the value to `orphaned` and writes `value = null` (`:69–73`). That write syncs back to the Phase 6 devices. So the first start of a Mac or iPhone still on the older build wipes every date-property value written in the new form.
   - The deploy rule (decision 34) forbids setting a *time*. It doesn't forbid setting a *date*, and if an untimed date is also written as `{date}`, every date set after the upgrade is lost this way.
2. **The Phase 6 build's own repair** sets them aside too, unless `fits`, `textForm` and `converted` learn the new form. [DATA-41] isn't in the Amends list.
3. **`tasks_v` reads a property's value as `json_extract(value, '$')`** (`tasks-view.ts:179`). For an object, that returns the object's JSON text, so `started < today`, sorts and the chips compare and show `{"date":…}`.

ADR 035 decision 1 already settled the form: "`do_date`, `due_date`, `deadline` and date properties keep their floating `YYYY-MM-DD` value. A time is optional; a task without one behaves exactly as today."

**Resolution (decision 16):**
- "A date property's value without a time stays the JSON string `"YYYY-MM-DD"`. One with a time is `{ "date", "time", "zone", "at" }`. The reader accepts both forms, and the writer writes the string whenever there's no time.
- `tasks_v`'s column for the property is the date in both forms (`CASE json_type(v) WHEN 'object' THEN json_extract(v,'$.date') ELSE json_extract(v,'$') END`). The instant is a second column, `<key>__at` ([DATA-26] already reserves `__`).
- [DATA-41]'s `fits` and `textForm` accept the timed form. [PROP-15]'s text form of a timed value is `YYYY-MM-DD HH:MM`, read back in the clock's zone.
- The deploy rule names date-property times."

Add [DATA-41], [DATA-15] and [PROP-15] to the Amends list. Add a two-replica test: an older build's repair meets a timed value, and only that value is set aside.

#### E-03 · must-decide · Decision 27 can't be built in the drop's current order, and it misses subtasks dropped with their recurring parent

`applyViewToTasksTx` writes in this order:
1. moves (`moveInBlocksTx`, `into-view.ts:208`);
2. then, per task, own values (`writeOwn`: dates, flags, tags, values; `:90`);
3. then status (`writeStatus`, `:91`).

With decision 26, status is only *recorded*, and whether the task advances is decided at step end. By then the rules' tags, dates and move are already on the live row. Writing them to the copy needs the drop to know **at plan time** that the task will advance. That means the same rule the step-end writer applies: the repeat reads, the anchor is its own, COUNT and UNTIL aren't spent, and no recurring ancestor advances in the step. Two deciders of "advances" are lesson 3's two copies.

Not covered at all:
- **A plain subtask S dropped with its recurring parent P** onto a view that completes and tags (`status = done and #archived`). S "gets nothing of its own but its copy" (decision 26). So the drop's `#archived` lands on the live S, which stays open under the series for good.
- **The drop's results** say `changed` with the rule's changes for a task that didn't land there. With `lingers: false` for a move to a view (`commands/tasks.ts:190`), nothing explains where it went except the toast.

**Resolution (decision 27):**
- "One core function, `completionPlan(rows, step)`, says for each task being completed whether it is done, advanced, or copied under an advancing ancestor. The drop calls it before writing anything, and the step-end writer calls it again on the same rows.
- For an advanced or copied task, the drop writes nothing to the live row. It hands its planned changes to `tx.complete(id, { copy: changes })`, and the step-end writer applies them to the copy.
- A step where the two calls disagree is refused (a `CoreError`), never thrown under ADR 157."

Add the [S, P] drop to unit 6c's tests.

#### E-04 · must-decide · The hold: the checkbox would advance the task again, the row would show unchecked, and "its old place" isn't kept in sorted views

- **The checkbox.** Every checkbox runs `task.toggleComplete` on its row (`Checkbox.vue:3, 29`; `controls.ts:47–48`). For a held plain task, that reopens it, which is what [CMD-33] calls "puts the task back". For a held recurring task, the stored status is already `open` again, so the same click **completes it again**: a second advance, and a copy of the next occurrence. Decision 29's "reverts that step (`revert`), as for a plain task" isn't how a plain task works, and it needs a new path:
  - The click must run another command on held rows.
  - `revert` must apply to a step that is no longer the top of the undo stack. After `X X X`, the first completion is two steps down. What happens to that undo entry, and to the redo stack, isn't said ([CMD-15] is a LIFO stack).
- **The checked circle.** A completion linger is "drawn as it is now" (`app-state.ts:40`, `Linger` with the task's current `status`, `linger.ts:150`). An advanced task is stored `open`, so it would show an empty circle, with its new dates.
- **"At its old place, whether or not it still matches."** `lingerIfLeft` holds only tasks that stopped matching (`linger.ts:139–143`). A held row keeps its group (`lingeringGroups`, `loading.ts:77`), but its place within the group is from its *current* sort values (`queryOutlineMarked`, `query.ts:402–430`). In a view sorted by do date, the row jumps at once.
- In a view the task still matches, the outline would hold one id in two places. The selection's [UI-48] trigger is "leaves the list", and a matching task never leaves.

**Resolution (decision 29, [CMD-33], [UI-48]):**
- "A held recurring row is drawn from a snapshot taken before the command: status shown done, the dates, and its place. Its new row isn't drawn until the hold ends.
- The held row's checkbox runs `task.undoCompletion` on that step. It reverts the step's change set if the step is still in the undo history, and removes that entry (and clears redo); otherwise it does nothing.
- Selection moves on as if the row had left."

Q-1 below asks the owner about the click.

#### E-05 · must-decide · Subtasks at an advance: open ones' dates, ones completed in this step, and done ones under an open child

Decision 24 shifts the dates of the *done* subtasks it reopens. It leaves three cases open:

1. **Open subtasks' own dates.** "Open ones stay open." Do their own dates move with the anchor? If not, a checklist step left open with its own do date is overdue from the next cycle on.
2. **A subtask completed in this step** (Complete all) under an advanced ancestor gets "nothing of its own but its copy" (decision 26). It's open, not done, so decision 24's shift doesn't reach it. Yet decision 24 also says a recurring subtask reset with its ancestor "moves by the ancestor's delta", which reads as if it does.
3. **A done grandchild under an open child.** The open child gets no copy, so the grandchild's copy has no `task_done_sub:<parent copy id>:…` parent to go under.

**Recommended wording (decision 24):**
- "Every subtask that isn't a copy and was done before the step, or is completed in it, is treated alike: reopened in place (no write when it is already open), its own dates shifted by the anchor's delta, and copied.
- An open subtask not completed in the step keeps its dates.
- A done descendant whose parent isn't copied is copied under its nearest copied ancestor's copy."

Q-2 asks the owner about point 1.

#### E-06 · must-decide · The morning summary: the planner's cap, its words, and stale content

- **The cap.** Decision 46 keeps at most 60 reminders, the earliest kept. 60 fits under Apple's documented limit of 64 pending local notifications per app, which the spike should confirm on macOS. Seven morning summaries on top make 67. If summaries count inside the 60, a busy week of timed reminders drops the later days' summaries, which are the only reminder of an untimed due date (decision 43).
- **Content limits.**
  - How many names before "and N more"?
  - Are overdue due dates (due yesterday, still open) listed? "The day's" says no; say it.
  - Is anything sent on a day with nothing due? Say no.
  - Is a timed item due before the morning time listed after it was reminded?
- **Stale content.** Under OS scheduling, the text is fixed when planned. A due date paid on the phone while the Mac app is closed is still listed the next morning. State it, as decision 47 does for clicks.

**Recommended wording (decisions 43, 46):**
- "The planner keeps the next 7 morning summaries first, then the earliest timed reminders up to 60 in all.
- A summary names the first 3 tasks by time, then title, then 'and N more'. It lists only tasks whose due date or deadline falls on that day, timed ones included, and is not sent on a day with none.
- Its text is as planned, so a change made on another device while this one is closed shows the next time it plans."

Q-3 asks the owner about the priority.

#### E-07 · should-fix · Decision 28's rule-change outcome is the wrong way round, and the advance's write of `recurrence` is unstated

Evolu merges per column. A's advance writes the dates and `repeat_done = n+1`. B's `setRepeat` writes `recurrence = R2, repeat_done = 0` (decision 19). So:
- **If A's write is later:** `repeat_done = n+1` (A's) and A's dates. `recurrence` is R2 if the advance doesn't write it, and the old rule if it does.
- **If B's write is later:** `recurrence = R2`, `repeat_done = 0`, and A's dates, which B didn't write.

The ADR states the opposite: "B's rule with `repeat_done = 0` and A's dates if A's write is later, else A's count with B's rule". Whether the advance writes `recurrence` decides two outcomes:
- With the group `[recurrence, repeat_done]`, `Tx.changed` widens a group only over the columns passed (`tx.ts:208`), so the advance writes `recurrence` only if it passes it.
- If it does, "A completes, B removes the repeat" brings the repeat back whenever A's write is later.

**Resolution:**
- Decision 26: "the advance writes the date groups and `repeat_done`, never `recurrence`".
- Decision 28: "A completes, B sets a different rule: B's rule, and A's dates; the count is A's if A's write is later (B's new COUNT starts part-used), else 0".

Add the missing outcomes too:
- "A completes, B edits a date group other than the anchor's (a due time): if B's write is later, that group stays where B put it while the anchor moves on, so their distance changes".
- "A completes, B changes the rule, A undoes: `revert` compares the whole group (`undo-rows.ts:34–39`), so the task row is kept, advanced, while the copy is removed: the occurrence leaves no copy".

#### E-08 · should-fix · A context without the hook drops every completion silently

Once `setStatusesTx` only records, a `CoreContext` with no step-end hook commits a step that completed nothing, with no error. Contexts are built in several places:
- `createContext` in `context.ts`, called by `apps/app/src/store.ts`, `apps/app/src/state/erase.ts`, `seed/build.ts:createSeeder` (whose `completeTaskTx` builds the fixture's done tasks) and `testing.ts`;
- the agent's replica in Phase 8.

`context.ts` can't import the writer either, since `tasks.ts` imports `context.ts`.

**Resolution (decision 26):**
- "The hook is a required field of `CoreContext`. `createContext` moves to a module above `tasks.ts` (`core/wiring.ts`) that supplies it, so a context built without it doesn't compile.
- `inTx` throws if a step recorded completions that nothing wrote."

The seed's fixture tests are the regression check.

#### E-09 · should-fix · The copy's own rows: revival, flags and `created_at`

- **Revival of the child rows.** Decision 25 revives the copy row. Its tag rows go through `addTagTx` (`revived('task_tag')`, which is only `isDeleted: 0`, `tasks.ts:223`), and its value rows likewise. After "A completes, undoes; B completes offline; sync", a tag row is `isDeleted 0` from B and `creation_undone 1` from A. A merge import then treats it as missing (`operations/import.ts:72`).
  - Write: "every row of a copy (the copy, its subtask copies, their tag, value and option rows) is written with `upsert` and `revivedCreation(table)`, under the same Trash and deleted-forever exception".
- **Flags.** Decision 25 lists title, notes, tags, values and dates, but not the own `inbox` and `someday` flags. Say whether they're copied. Recommended: as stored, so the copy shows where the occurrence did.
- **`created_at`** ([DATA-35]). Say it's the step's time, and that an upsert over an existing copy leaves it as it was.

#### E-10 · should-fix · Subtask copies: which columns they carry, and what that means for import, ↻ and "still repeats"

`task_done_sub:<parent copy id>:<subtask id>` can't be checked by [EXP-09]: the copy's `parent_id` can be moved, and no column holds the subtask's id. And if a subtask copy carries `repeat_of`:
- with the subtask's id, a plain subtask's copy reads as a series copy. It gets the ↻ chip (decision 41), and reopening it says "“Step” still repeats" (decision 30);
- with the series' id, nothing names the subtask.

**Resolution (decisions 19, 25, 33):**
- "A subtask copy carries `repeat_of` = the series' live task, `repeat_date` = the series' occurrence date, and a new text column `copy_of` = the subtask's id. Its id is `task_done_sub:<repeat_of>:<repeat_date>:<copy_of>`, checked by [EXP-09] from those three columns.
- ↻ and the 'still repeats' toast apply to a row with `repeat_of` and no `copy_of`.
- A reopened copy keeps `repeat_of`, so a late completion of the same occurrence still finds it."

#### E-11 · should-fix · Which "day" an advance uses for a fixed anchor, and `repeat_date` must not be a local day

Decision 4 makes a fixed time's day the *viewer's local day of its instant*, so a due at 23:30 London is Tuesday in Kolkata. Decision 21 computes occurrences over the *stored* floating dates, and decision 23 compares them with "today" (the device's local day). Mixing the two gives off-by-one results near midnight, and the copy's id depends on it:
- If `repeat_date` were taken as a local day, two devices in different zones would make two copies of one occurrence.
- The toast's and the pane's "next Wed 11 Nov" use one or the other.

**Resolution (decisions 21, 23, 25):**
- "`repeat_date` is the anchor's stored date, never a local day.
- 'On or after today' compares the stored date with today in the anchor's zone (a floating anchor: the device's).
- 'Next …' in toasts and the pane is shown as decision 4's function shows the new value."

#### E-12 · should-fix · One time formatter in ui can't serve core's codec, which formats date-property chips and conversions

Decision 8 puts the one formatter in ui `logic/format.ts`. But date-property values are shown through core's codec:
- `formatValue` in `values.ts:88–96`, used for row chips (`ui/logic/format.ts:110`), quick entry's summary (`ui/logic/quick-entry.ts:50, 155`) and [PROP-15]'s conversion (`properties.ts:84`).
- Core can't import ui. Core's toasts already take their date words from the caller (`commands/toasts.ts:2`).
- A fixed time also needs the viewer's zone to show.

**Resolution (decision 8):**
- "`formatTime(hhmm, format)` and the instant-to-local-time function live in core beside the clock. ui's `format.ts` and the codec call them. The codec takes the clock and the format, as `parseValue` will need the clock to fill a zone and an instant.
- Text that is read back (filters, the repeat phrases, rules, export, [PROP-15]'s text form) is always 24-hour.
- A reminder's text names no time, or is re-planned when the setting changes."

#### E-13 · should-fix · Two more completion paths, and conflicts the step-end writer meets

- **`createTaskTx` writes `status = done` itself** when the input says so (`tasks.ts:176–177`). That happens for a task created in a view whose add rules complete. Decision 37 lets `createTask` take a repeat, so a recurring task created there is born done and never advances. Say: "a task created with a repeat and `status = done` is refused ('A repeating task starts open')". Or say it's created open and its completion recorded.
- **Columns already written in the step.** If the step already wrote a column the writer must write (a done subtask dropped with its recurring parent onto a view that sets a date, which the reset then shifts), `Tx.write` throws ADR 157's programming error. Say: "the step-end writer checks `tx.writtenRow` first and refuses with a `CoreError` naming the task".

#### E-14 · should-fix · Spec IDs and amendments missing from the list

Amends or new IDs to add:
- **Data model:**
  - [DATA-10] (`do_time` alone today; now three times);
  - [DATA-43] (stored validity of the new time, zone and instant columns; decision 6's "fit");
  - [DATA-15] and [DATA-41] (E-02);
  - [DATA-07] (an advanced task's status doesn't change, while its copy's `completed_at` is set);
  - [DATA-26] (`repeats`, `repeat_of`, `repeat_date`, `repeat_done`, and `copy_of` if E-10 is taken, become reserved names: an existing property keyed `repeats` will be flagged by [PROP-22] on upgrade, which should be said);
  - [DATA-27] (`time_format`, `morning_time`);
  - [DATA-37] and [TREE-17] ("deleted forever" is no longer forever when another device's late completion revives a copy: Q-M).
- **Properties:** [PROP-15] (E-02).
- **UI and commands:**
  - [UI-17] and [CMD-26] (the held row's checkbox: E-04);
  - [UI-08] (does the Overdue chip know times? decision 12 says no, so say it there).
- **Agent:** [AGENT-11] (with Complete all on a recurring parent, "every id it completed" includes subtasks that stay open).
- **Architecture:** `docs/architecture.md` §4 rule 5, for the copy id (E-18).

#### E-15 · should-fix · The build order

1. **Split unit 6a.** Making `setStatusesTx` record and the step-end writer write is a refactor of every completion path with no change in behaviour. Land it alone: the caller-list test, E-01's channel, E-08's guard, and D-01's three `Tx` tests, with a full run. Then build the advance on it. As drafted, a regression in plain completion would be found inside the riskiest unit of the phase.
2. **The deploy rule belongs to unit 1, not 6a.** Older builds already write dates alone over timed groups (decision 34). With E-02, an older build's repair would set date-property values aside from unit 4 on. `docs/runbooks.md` and the README need it before the first time is written.
3. **The minute's re-query belongs to unit 3.** Unit 2 builds "the minute (measured)", but no filter can name `now` until unit 3. Unit 2 can build and measure only the chips' reactive minute.
4. **The time formatter in core** (E-12) must land in unit 2, before unit 4's codec.
5. **The hold is app work** (`linger.ts`, `loading.ts`, `Checkbox.vue`; E-04), not core. Move it from 6c to unit 7, or give it its own unit with its end-to-end tests.

#### E-16 · should-fix · `now` ranges against untimed dates and floating times aren't defined

Decision 11 defines the comparison operators for an untimed date against `now`, but not the ranges `next Nh` and `last Nh`, or `within`. Two things are open:
- whether due today (untimed) is `within next 3h` at 23:00;
- how a floating do time compares with a range that crosses midnight.

**Recommended ([FILT-23]):**
- "An untimed date is in a range when its day overlaps it.
- A floating do time is compared with the range's ends as (date, HH:MM) pairs, each end computed in the clock's zone."

#### E-17 · note · The list of "readers within a step that expect `done`" names readers that don't read it

- `completionQuestion` reads storage before anything is recorded (`operations/tasks.ts:84`, `into-view.ts:196`).
- `siblingsOf` reads no status (`ordering.ts:87–105`).
- The drop's results come from the plans (`into-view.ts:210–214`).

Reads in a step already see stored rows, not the step's writes (`tx.ts:5–6`), so deferring the write hides nothing from them. The real consumers are the step-end writer itself and the copy's placement (`siblingsOf`, which sees the step's earlier copies, so several copies under one parent get distinct keys). Say that instead, and keep the caller-list test.

#### E-18 · note · A copy's id is derived from a date, an exception to §4 rule 5

§4 rule 5 and lesson 5 say identity is never "a value that can repeat". `task_done:<id>:<repeat_date>` is such a value, and deliberately so. Name it in §4 rule 5 beside `deleted_at`'s exception, with its consequence: an anchor moved back by hand onto an already completed date, then completed, rewrites that copy. Decision 28 states this only for a late completion.

#### E-19 · note · `repeats` on a rule that can't be read

Say that `repeats` is true whenever `recurrence` is set, readable or not. Then `repeats` finds the tasks whose pane says "This repeat can't be read", and the person can fix them.

#### E-20 · note · *From completion* with several weekdays and an interval

Under decision 23, "every 2 weeks on mon and thu after done", done on Monday, gives Thursday of the same week, since the interval counts from the week of completion. That is RFC 5545's reading, but not what "every 2 weeks" suggests. State it in [DATA-55], or limit "after done" to one weekday in the grammar.

#### E-21 · note · The planner isn't measured

Decision 46 re-plans "after changes (once per refresh)" over every open dated task. The exit measures the minute and mass completion, not the planner. Add: "re-planning at 10,000 tasks, within ADR 186's 200 ms".

#### E-22 · note · "Completed … and 4 subtasks" when the 4 stay open

[CMD-33]'s toast for Complete all on a recurring parent names subtasks that stay open (they are copied, not written done). Recommended: "Completed “Weekly review” and 4 subtasks · next Mon 16 Nov". The subtasks are the copy's, so keep the words and test them in [UI-104].

## Questions for the owner

- **Q-1 (E-04): a click on the checkbox of a held recurring task.** (a) It takes back that completion and removes it from the undo history, even if other steps came after it (recommended: it is what the click means on a plain task). (b) It does nothing, and undo is `⌘Z` only. (c) It completes the task again (today's code, which is surely not wanted).
- **Q-2 (E-05): open subtasks when a recurring task moves on.** (a) They keep their own dates, so unfinished steps show as overdue (recommended: it's what was left undone). (b) Their dates move with the series, like the reset ones.
- **Q-3 (E-06): when the planner is full.** (a) The 7 morning summaries are always kept, and timed reminders fill the rest up to 60 (recommended: the summary is the only reminder of an untimed due date). (b) The earliest 60 of everything.

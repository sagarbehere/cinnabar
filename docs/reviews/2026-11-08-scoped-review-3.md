# Scoped review, 2026-11-08, the third (ADR 170)

Reviewed up to: `0316a50`

**The sweep** (`perf:sweep`, ADR 186 decision 4): the author ran it on `0316a50`, both arrangements. It **passed** in 26.4 min (sweep-desktop 13.1 min, sweep-phone 13.3 min). The longest steps were commands excused because they write every task (`WRITES_EVERY_TASK`, B-101), for example *Inbox: yes on every task selected* at 19.1 s busy. The jobs over their ceilings were the excused `task.toggleComplete`, `task.delete` and the Trash's set-up. No command went over its limit. The full run (`verify:commit`) passed on `0316a50` in 8.9 min.

Range: `694cb08..0316a50`. The product commits are:
- db1c922, 228dae5: unit 2c-2, a time written right after a built-in date in quick entry and the row editor ([CMD-38], [CMD-39]), and its review.
- 7a67507, eb3cb6d, c1962e1: R-382, R-384 and R-385, and their review.
- 96571b5, 0316a50: unit 2c-3, the date picker's time box ([CMD-57], D107), and its review.

The docs commits are the second scoped review, its statuses, D106 and progress.

The concepts reviewed:
- Typed times: `readDate`'s `dated`, `parseDateTimeInput`, `parseDateTimePhrase`, `parseTimeBox`, `timeBoxEdit`, `TIME_WRITTEN`, and quick entry's own `TIME` and `MERIDIEM`, `timeBefore` and `dateBeforeTime`.
- A time sent alone: `DateArgs`' `{ time }`, the set-date commands, `editedGroups`' rule for a task without a date of its own ([DATA-47]).
- The time box: `TimeBox.vue`, `PickerDialog`'s `boxText`, `boxEdit` and `setFromBox`, ui logic's `withTimeBox`, `waitsForBox` and `timeBoxPick`, the store's `builtinDatePicker` and `datePickArgs`, `TIME_BOX_KEYS`.
- The row editor's times: `previewRowEdit`'s `keptTime`, `changedOwnValues`' times, `editTaskInRow`.
- A time shown with a date: `formatTime` with `formatDayDate` in the summary line and the picker's items.
- The fields a task edit names: `isTimeField`, `CHECKED_TASK_FIELDS`, `NEW_TASK_FIELDS`, `UPDATE_FIELDS`, `isPatchField`.

R-382, R-384 and R-385 are done and still hold:
- The picker sends a time alone as `{ time }`, and `editedGroups` gives today's date only to a task without one (`commands/date-times.test.ts`, `pickers.test.ts`).
- "midnight" is in neither `TIME_WRITTEN` nor quick entry's `TIME`. `dates.ts`'s helper is `dayRead`.
- `isTimeField` is the one check of a time field. `NEW_TASK_FIELDS`, `UPDATE_FIELDS` and `isPatchField` all derive from `CHECKED_TASK_FIELDS`. `TIME_FIELD` is gone.

R-383 is B-125, built with unit 2d, and is not reported again. The display readers left for 2d (`docs/progress.md`) are left out, except where noted below.

A probe, not a finding: every `HH:MM` formatted by `formatTime` in both forms reads back to itself through `parseTimeBox` (1,440 × 2). So a box opened on any time reads as unchanged.

The backlog was read first. Nothing below is in it.

#### R-386 The row editor previews a date retyped after its tint was removed as having no time, but the save keeps the old time; `row-edit.ts` says the two can't differ
- **Severity:** debt, ★ before unit 2 deploys (priorities 1 and 5). It writes a time silently that the line under the row said was gone. `docs/architecture.md` §1 says "A preview of a write calls the function the write uses", and this one doesn't agree with the write.
- **Evidence:**
  - A task due 1 Oct 09:00. In its row the person removes the Due tint (a `clear` of `due_date`, `clearOf` in ui `logic/quick-entry.ts:207`) and types `due mon`.
  - `packages/core/src/row-edit.ts:39-42` (`keptTime`): `had` is undefined because the field was cleared, and no time was typed, so the preview has no `due_time`. The summary line shows "Due Mon 5 Oct" with no time (ui `logic/quick-entry.ts:23`).
  - `packages/core/src/operations/tasks.ts:364-366`: `editTaskInRow` writes `changedOwnValues(own, preview).dates`.
  - `packages/core/src/own-values.ts:128` sends a time only where `at(now, t) !== null`. So the dates are `{ due_date: '2026-10-05' }`, with no time edit.
  - `packages/core/src/date-group.ts:98`: a date edited alone keeps `stored.time`. The task is written due 5 Oct **09:00**.
  - A probe of `previewRowEdit`, `changedOwnValues` and `editedGroups` at `0316a50` confirms it: the preview has no time, and the write has 09:00.
  - `row-edit.test.ts:23` (228dae5) tests a cleared date and a date retyped alone, but not both at once. Its "what it previews is what the save writes" lines check `changedOwnValues` alone, never the write.
  - `row-edit.ts:2-3`: "`editTaskInRow` … writes what it gives, so the two can't differ."
- **Canonical approach:**
  - The preview's reading is the one [CMD-44] states. A removed tint clears its field, and [DATA-47] says a cleared date clears its group. The typed date then replaces the cleared field.
  - `changedOwnValues` sends every time that differs, `null` included. Drop the `at(now, t) !== null` filter.
  - A date changed alone still keeps its time, because the preview carries the own time over (`keptTime`), so `was` and `now` agree there.
  - Check its other caller, the drop's rules (`applyChangesTx`): its `now` keeps the task's own times, so nothing there changes. The test below proves it.
- **Guard:** a test of the real flow through `editTaskInRow` (`operations/tasks.test.ts`), for a task with its own date and time:
  - the edits: untouched; a date typed alone; a date and a time typed; the tint removed; the tint removed and a date typed;
  - after each one, `ownValues` of the task read back equals `previewRowEdit(...).values` for its dates and times.

  That turns `row-edit.ts`'s claim into a check.
- **Status:** fixed: `changedOwnValues` sends every time that differs, a cleared one too; `operations/tasks.test.ts` reads each kind of date edit back against its preview.

#### R-387 The time box's "changed" is measured against the task's time as it is now, not as the picker opened: after a synced change of that time, a pick sends the old time back, or drops the one typed
- **Severity:** debt (priority 5; CLAUDE.md rule 5, `docs/lessons.md` 11). D107 and [CMD-57] say the box sends a time only when its reading changed since the picker opened (Q-N). Under a refresh, that doesn't hold.
- **Evidence:**
  - `packages/ui/src/components/PickerDialog.vue:58`: `boxText` is set once from `props.timeBox.opened`.
  - `PickerDialog.vue:61`: `boxEdit` compares it with `props.timeBox.opened` as it is now.
  - `apps/app/src/state/pickers.ts:165-168`: `opened` is built from the live row (`d.oneTask` reads `state.rows`), which a synced change refreshes while the picker is open (R-11).
  - `apps/app/src/App.vue:422-423`: the dialog is keyed by the picker's kind, so a refresh doesn't remount it.
  - The first case: the task is 17:00, and another device sets 18:00 while the picker is open. The box still says 17:00 and `opened` is now 18:00, so the box reads as changed. Picking a day sends 17:00 and undoes the other device's time, though the person never touched the box.
  - The second case: the person types `18` in the box, and the synced 18:00 arrives. The box now reads as unchanged, so the pick sends no time. It happens to land right, but only by accident: the same race with 19:00 would send 18.
  - Nothing tests the box under a refresh (`pickers.test.ts:112-143` opens it and picks at once).
- **Canonical approach:**
  - The reading the box opened with is taken once, when the picker opens, as ADR 055 pins a picker's target.
  - The store keeps it in `state.picker` when it opens a built-in date's picker, for example `timeOpened`. `builtinDatePicker` passes that, never the live row's time.
  - Alternatively, `PickerDialog` keeps its first `opened` in a constant. The store's form is preferred because `pickers.test.ts` can test it (the ui package has no component tests, B-80).
- **Guard:**
  - A `pickers.test.ts` case of the real sequence: open the Due date picker on a timed task; change its time elsewhere (`writtenElsewhere`); refresh; pick a calendar day. The task keeps the synced time.
  - The same case with the box typed and then changed elsewhere: the typed time is sent.
- **Status:** fixed: the box's opening is read once into the picker's state (`PickerTimeBox`); `pickers.test.ts` keeps it across a synced change.

#### R-388 A task whose date is inherited: the picker's calendar marks the inherited date while the time box opens empty, and the time-alone item's hint says "each task keeps its date", but the task gets today's
- **Severity:** minor (priority 5). The picker's two halves read the task differently, and its hint names a rule that doesn't apply.
- **Evidence:**
  - `apps/app/src/state/pickers.ts:168`: the calendar gets `one?.[field]`, the date as shown, inherited included. Due date and Deadline inherit by default (`packages/filter/src/fields.ts:123-124`).
  - `pickers.ts:167`: the box gets `ownValues(one, s)[time]`, the task's own time, which is none for an inherited date.
  - `pickers.ts:94`: typing `9am` offers the hint "each task keeps its date; one without gets today".
  - `packages/core/src/date-group.ts:97`: a time sent alone to a task with no own date writes today's date ([DATA-47] says "no date of its own").
  - The effect: a subtask shows Due Fri 17:00, inherited. Its picker marks Friday and shows an empty box. Typing `9` in the box and pressing Enter makes it due **today** 09:00. The hint and the calendar both suggested Friday.
- **Canonical approach:**
  - Ask the owner (open question below). Then:
    - either the box opens with the time as shown, and a time sent alone to a task whose date is inherited takes that date (this amends [DATA-47] and ADR 200 decision 7);
    - or the rule stays, and the picker says so: the hint names "one without a date of its own gets today".
  - Either way, the calendar and the box read the same values (both shown, or the calendar's mark distinguishes an inherited date).
- **Guard:** a `pickers.test.ts` case with a subtask under a parent due Friday 17:00: what the box opens with, and what a time picked alone writes, as decided.
- **Status:** answered by D109 (the rule stays); the hint says "each task keeps its own date; one without gets today".

#### R-389 What a written time is lives in two regexes, quick entry's `TIME` and `MERIDIEM` and the reader's `TIME_WRITTEN`; their `a.m.` and `p.m.` forms can never match after the tokenizer, so "Call fri 5 p.m." reads nothing, and an impossible time keeps the date while a bare hour drops it
- **Severity:** minor (priorities 1, 4 and 5).
- **Evidence:**
  - Two definitions of one rule (Q-H):
    - `packages/core/src/dates.ts:123`: `TIME_WRITTEN`;
    - `packages/core/src/quick-entry.ts:100-101`: `TIME` and `MERIDIEM`.

    R-384's fix had to edit both (7a67507).
  - `quick-entry.ts:92` (`tokenize`) strips a trailing full stop from every word. So `TIME`'s `a\.m\.` and `p\.m\.` and `MERIDIEM`'s can never match a token, and are dead.
  - A probe at `0316a50`:
    - `parseDateTimePhrase('fri 5 p.m.')` is Fri 17:00;
    - `parseQuickEntry('Call fri 5 p.m.')` reads nothing, and the date is lost too. It reads nothing at `694cb08` either. [CMD-38] is about dictation, which writes "p.m." in some locales.
    - `Call fri 5a.m.`: the same.
  - `quick-entry.ts:300-303` (`dateBeforeTime`, reached at `:336`) still turns a built-in date followed by a `TIME` token that the reader refuses into the date, with the time left as title text. That is the old [CMD-38] rule, now meant only for a date property's value. A probe:
    - `Call fri 25:00` gives do Friday, title "Call 25:00";
    - `Call fri 13pm` gives do Friday, title "Call 13pm";
    - `Call tomorrow at 4` gives no date, all of it title text.

    [CMD-38] says only the last, for a bare hour, and doesn't say which is meant for a time that can't be.
- **Canonical approach:**
  - `dates.ts` is the one owner of "a written time". It exports a token check (for example `isWrittenTime(words)`) that quick entry's `timeBefore` calls, and `TIME` and `MERIDIEM` go.
  - The tokenizer keeps an abbreviation's own dots (`p.m.`), or the reader is asked with the raw text, so the dictated form reads.
  - `dateBeforeTime` runs only for a date property's value, which [CMD-38] says keeps its time as text. A built-in date followed by something that isn't a time stops the reading, as a bare hour does.
- **Guard:** `quick-entry.test.ts` rows for "Call fri 5 p.m.", "Call fri 5a.m." and "Call fri 25:00", built from the same list of forms `dates.test.ts` reads, so the two readers can't disagree.
- **Status:** fixed: `dates.ts`'s `isWrittenTime` is quick entry's test of a time (its `TIME` and `MERIDIEM` gone); the tokenizer keeps `a.m.`/`p.m.`'s dots; `dateBeforeTime` serves a date property's value only, so a built-in date followed by "25:00" stops the reading; `quick-entry.test.ts` reads each form. Then (87620c1, review F1 of ea1c07d): `dateBeforeTime` could never be reached and is gone, and with it `isWrittenTime`; a time alone is `isTimeAlone`, and a time after a date property's value is as D111 says.

#### R-390 A date with its time is put together by hand in two places, both outside ui's `format.ts`, where ADR 200 decision 8 puts the caller of `formatTime`; unit 2d will add more
- **Severity:** minor (priorities 1 and 5).
- **Evidence:**
  - `apps/app/src/state/pickers.ts:95`: `` `${formatDayDate(typed.date, today)} ${formatTime(typed.time, format)}` ``.
  - `packages/ui/src/logic/quick-entry.ts:23`: `formatDayDate(d, when.today) + (time ? ` ${formatTime(time, when.timeFormat)}` : '')`.
  - `pickers.ts:94` and `:98` call `formatTime` directly too.
  - ADR 200 decision 8: `formatTime` is "called by ui's `format.ts`". [UI-98]: "One formatter of core shows every time."
  - B-125 (R-383) moves two more time displays through `formatTime` in 2d, and 2d adds the chips' and the pane's ("Due Fri 17:00"). Each is a new hand-made join.
- **Canonical approach:**
  - ui `format.ts` gets one function for a date with its time, for example `formatDayDateTime(date, time | null, today, format)`. The summary line, the picker's items and 2d's readers call it, and so does the box's opening text (`formatTime` alone, through `format.ts`).
  - Do it with 2d and B-125, the same files.
- **Guard:** the `locale-date-format` signature, or a `no-restricted-imports` of `formatTime` in `apps/*` and ui outside `logic/format.ts`, so a new display reaches it only through `format.ts`.
- **Status:** fixed: ui's `format.ts` has `formatTimeOfDay` and `formatDayDateTime`, the picker's items, the summary line and the tints use them; a lint rule refuses `formatTime` and `formatInstantTime` from core elsewhere in ui and the app.

### Open question

- **Q1 (R-388):** a task whose due date is inherited from its parent (Friday 17:00). In its Due date picker, a time typed alone (`9am`) or in the time box should:
  - (a) set today 09:00 as its own, as [DATA-47] says now ("no date of its own"), with the picker saying so; or
  - (b) set Friday 09:00 as its own, the date it shows.

  Separately, should the box open showing the inherited 17:00?

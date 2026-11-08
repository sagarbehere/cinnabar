# Scoped review, 2026-11-08, the second (ADR 170)

Reviewed up to: `694cb08`

**The sweep** (`perf:sweep`, ADR 186 decision 4): the author ran it on `694cb08`, both arrangements. It **passed** in 27.2 min. The longest steps were commands excused because they write every task (`WRITES_EVERY_TASK`), for example *Inbox: yes on every task selected* at 19.1 s busy, which is excused. No command went over its limit.

Range: `1e8e17d..694cb08`. The product commits are:
- 2db40ea, 1fa2f55, e5042c5, 7ccba02: R-373, R-375–R-380 and their reviews.
- ba988ac, 949549f: R-381, the export's form and Export's own limit in the sweep.
- 653b6c2, 3b17c7b: unit 2a, the local day of a fixed time ([DATA-48]).
- fb171f6, ac206cb, 4c24e12: unit 2b, the time format ([UI-98]).
- 6028533, 694cb08: unit 2c-1, a time typed in a date's picker ([CMD-21]).

The docs commits are the review of `1e8e17d`, R-374's answer, ADR 186 decision 4's own limit, ADR 200 decision 49's spike result, and progress.

The concepts reviewed:
- The local day of a fixed time: `viewedDay`, `instantColumnOf`, the compiler's `dateSql` and the evaluator's `dateLeaf`, `queryOutlineMarked`'s `shownDay`, the inverter's `plannedInstant`, `inheritInstant` and `instantAfterMove`, and `inheritedUnderOf`'s instants.
- The time format: the `time_format` codec, `settings.setTimeFormat`, `formatTime`, and every place that shows a time of day.
- Typed times: `parseDateTimeInput`, `parseDateInput` and `parseDatePhrase` over `readDate`, `timeOf` and `TIME_WRITTEN`, `dayOf`, the picker's `datePicker`, `DateArgs.time`, and the set-date commands.
- Time fields in a task's input: `TIME_FIELDS`, `CHECKED_TASK_FIELDS`, `NEW_TASK_FIELDS`, `UPDATE_FIELDS`, `isPatchField`, `isTimeField`.
- `ownValues`' times and `QuickValues`.
- The fixes of R-373 and R-375–R-380: the day start through `zonedInstant`, `refusePartialDateGroup`, `missingInstant` and `FIXED_FIELDS`, the fit window, one check of a time's form, and the reader tests.

R-373 and R-375–R-381 are done and still hold:
- `dayStartIn` is `zonedInstant(date, '00:00')`.
- No `timeProblem` is left, and no column name appears in a time's message.
- `FIT_BEFORE_S` and `FIT_AFTER_S` are read by `tasks_v`.
- R-374 is a design answer, built with unit 2e.
- The arch baseline only went down in the range (compile.ts and evaluate.ts complexity, `max-lines-per-function`).

3b17c7b left a note open: a missing instant in a zone this device knows. The write keeps the time, but the plan reads none. fb171f6 answered it: the repair fills the instant in. It is not reported again.

The display readers that unit 2d is to move to `viewedDay` are also left out: `rowChips`, `dueState`, `DateFieldRow`, `selectionSummary`, `ownDateTints`, the pickers and the headings (`docs/progress.md`).

The backlog was read first. Nothing below is in it.

#### R-382 A time typed alone in a date's picker ("5pm") moves every selected task's date to today, but ADR 200 decision 7 and [DATA-47] say a time without a date sets today's only on tasks that have no date
- **Severity:** debt (priorities 1 and 5). The question "what a time with no date sets" now has two answers:
  - the picker's line: always today;
  - the group writer: the task's own date, else today.
  The spec gives both, and the ADR decides only the second (rule 9: never invent behaviour).
- **Evidence:**
  - `packages/core/src/dates.ts:74`: `dayOf` gives `today` to any reading without a day part. So `parseDateTimeInput('5pm')` is `{ date: today, time: '17:00' }` (`dates.test.ts:14`).
  - `apps/app/src/state/pickers.ts:80-83` makes the pick with that date. `pickers.ts:235` always sends `date` with the time.
  - `packages/core/src/commands/tasks.ts:218-219` writes `{ [field]: args.date, …time }` on every selected task.
  - `packages/core/src/date-group.ts:96`: `editedGroups` already has the rule the ADR describes. A time without a date keeps the task's own date (`stored.date ?? clock.today()`). The picker never reaches that rule, because it always sends a date.
  - `docs/spec/commands.md:110` ([CMD-21], amended in 6028533) says "a time alone (`5pm`) is today's".
  - `docs/spec/data-model.md:61` ([DATA-47]) says "setting a time where a task has no date of its own sets today's, so in bulk only the tasks without one get today".
  - `docs/adr/200-times-recurrence-and-notifications.md:26` (decision 7) says the same. Decision 9 (`:28`) says nothing about the date of a time typed alone.
  - The effect: three tasks selected, due Fri, Sat and none. Typing "5pm" in the Due date picker sets all three to today 17:00. A single task due Friday also moves to today.
- **Canonical approach:**
  - `editedGroups` stays the one owner of "a time without a date" ([DATA-47]).
  - `parseDateTimeInput` gives a time read alone with no date, for example `{ date: null, time }`. `dayOf`'s fallback to `today` goes.
  - The picker sends only `{ time }` in that case.
  - `DateArgs` becomes `{ date: string | null; time?: string | null } | { time: string }`, so a time-only pick type-checks and reaches the group writer's rule.
  - The pick's label then names the time alone ("5:00 pm"), or "Today 5:00 pm" when one task without a date is selected.
  - [CMD-21] is amended to point at [DATA-47] instead of stating its own rule.
  - Before building, ask the owner whether the picker's "5pm" is meant to differ from the time box (decision 10). If it is, ADR 200 decision 7 needs the exception written into it, and [DATA-47] needs it too.
- **Guard:** a command test through `task.setDueDate`'s pick path:
  - two tasks, one due Friday and one with no date;
  - the time-only pick sets Friday 17:00 and today 17:00.
  - The `DateArgs` union is the type half of the guard.
- **Status:** fixed in 7a67507 (the picker sends a time alone; [CMD-21] says what [DATA-47] says).

#### R-383 The Trash's "Today 14:05" and the sync status's "09:14" show times of day outside the new time format; [UI-98] says one formatter of core shows every time, and the CHANGELOG says times of day show in it
- **Severity:** debt (priorities 1 and 5). The range built the setting and its one formatter but left two time displays beside it. With *12-hour* chosen, these two still show 24-hour.
- **Evidence:**
  - `packages/ui/src/logic/format.ts:166`: `formatStatusTime` shows `localTimeOfDay(iso, timeZone)` raw (the sync status, [UI-76], `docs/spec/ui.md:104`).
  - `format.ts:178`: `formatDeletedAt` shows `` `Today ${localTimeOfDay(…)}` `` raw (the Trash, [UI-63], `ui.md:95`).
  - `formatTime` (`packages/core/src/clock.ts:52`) has one caller, `apps/app/src/state/pickers.ts:82`.
  - [UI-98] (`docs/spec/ui.md:83`): "One formatter of core shows every time."
  - ADR 200 decision 8: `formatTime` is "called by ui's `format.ts`".
  - `docs/CHANGELOG.md:9`: "Times of day show in it."
  - The 6028533 sweep and the 653b6c2 sweep searched dates, not times shown.
- **Canonical approach:**
  - A time of day reaches the screen only through `formatTime`.
  - `formatStatusTime` and `formatDeletedAt` take the `TimeFormat` and show `formatTime(localTimeOfDay(iso, zone), format)`.
  - `sync-status.ts` and `screens.ts` pass `store.timeFormat`.
  - [UI-63]'s and [UI-76]'s examples say "in the time format".
  - Better still, give core one display function, `shownTimeOf(instant, zone, format)`, so ui never pairs the two itself.
- **Guard:**
  - A signature (or `no-restricted-imports` in `packages/ui` and `apps/*`) refusing `localTimeOfDay` outside core's display function. `localTimeOfDay`'s `HH:MM` is the stored form, never text to show.
  - A unit test of both formatters in 12-hour.
- **Status:** fixed with unit 2d-1 (B-125): both through `formatTime` in the time format.

#### R-384 "midnight" typed alone reads as today 00:00, the start of today and already past, where chrono reads the coming midnight; which day midnight is on is neither specified nor tested; and `dayOf` is a third function of that name
- **Severity:** minor (priority 5).
- **Evidence:**
  - `packages/core/src/dates.ts:84`: `TIME_WRITTEN` accepts `midnight` as a written time (694cb08: "noon and midnight are written times"). [CMD-21] lists it (`docs/spec/commands.md:110`).
  - The day comes from `dayOf` (`dates.ts:74`). chrono marks midnight's next day as only implied, so `dayOf` discards it and takes today.
  - A probe of chrono 2.10.1 (reference at noon on 27 Sep): "midnight" gives 28 Sep 00:00, with no certain day part.
  - `parseDateTimeInput('midnight')` is therefore `{ date: today, time: '00:00' }`, about 24 hours earlier than the person means. Once times show (2d), a deadline "midnight" is red at once (ADR 200 decision 7).
  - "fri midnight" is Friday 00:00, the start of Friday.
  - `dates.test.ts:24` tests noon. Nothing tests midnight.
  - Naming: 3b17c7b's F5 renamed query.ts's `dayOf` to `shownDay` because the clock exports a `dayOf` (`clock.ts`, exported from `packages/core/src/index.ts:60`). 6028533 then added a third `dayOf` with a third meaning (`dates.ts:74`).
- **Canonical approach:**
  - Ask the owner what "midnight" sets: tonight's end (the next day's 00:00, as chrono reads it), or 23:59 today. Write the answer into [CMD-21] and test it beside noon.
  - Until it is answered, consider leaving `midnight` out of `TIME_WRITTEN`, so it reads as no date rather than a wrong one.
  - Rename `dates.ts`'s helper (for example `readDay`).
- **Guard:** `dates.test.ts` rows for "midnight" and "fri midnight", with the day decided.
- **Status:** fixed in 7a67507 (D106: "midnight" isn't a written time; dates.ts's `dayOf` is now `dayRead`).

#### R-385 "Is a time field" and "the fields a task edit may name" are still written out by hand in several places, after 6028533's sweep of that very class (`isPatchField` naming `do_time` alone)
- **Severity:** minor (priorities 1 and 4).
- **Evidence:**
  - "Is a time field" is written three times:
    - `packages/core/src/tasks.ts:61`: a private `isTimeField`;
    - `tasks.ts:73`: the same test inline, `(TIME_FIELDS as readonly string[]).includes(field)`;
    - `packages/core/src/operations/tasks.ts:303`: inline again in `isPatchField`.
  - `isPatchField` also lists `'title' || 'notes' || isDateField(f)` by hand, rather than taking them from `PATCHED_FIELDS`.
  - "The fields a task edit may name" (`PATCHED_FIELDS` with `TIME_FIELDS`) is composed separately in each of:
    - `CHECKED_TASK_FIELDS` (`tasks.ts:59`);
    - `NEW_TASK_FIELDS` (`operations/tasks.ts:37`);
    - `UPDATE_FIELDS` (`operations/tasks.ts:39`);
    - `isPatchField`.
    The bug 6028533 fixed was exactly one of these copies drifting.
  - `date-group.ts:79` builds `TIME_FIELD` (date → time field). Other code reads the same thing as `DATE_GROUPS[f].time` (`commands/tasks.ts:218`, `own-values.ts:25`).
- **Canonical approach:**
  - `date-group.ts` exports `isTimeField` beside `TIME_FIELDS`.
  - Core has one list of a task edit's fields, `CHECKED_TASK_FIELDS`, perhaps renamed `TASK_EDIT_FIELDS`. `NEW_TASK_FIELDS`, `UPDATE_FIELDS` and `isPatchField` derive from it (`isPatchField` = in it and not `status`).
  - `TIME_FIELD` goes in favour of `DATE_GROUPS[f].time`.
- **Guard:** extend the `builtin-field-list` signature to catch `TIME_FIELDS as readonly string[]).includes` and a `=== 'title' || … === 'notes'` field list outside the catalogue, so the next copy fails the check.
- **Status:** fixed in eb3cb6d (`isTimeField`, `CHECKED_TASK_FIELDS`). Guard by judgement, not a signature: what drifted were copies of a list, and with one list each there is no second form left for a pattern to tell apart from the owner's own (`as readonly string[]).includes` is idiomatic elsewhere); a new copy is the reviewer's item 1 (rule 11: no new gate without a measured failure it fixes).

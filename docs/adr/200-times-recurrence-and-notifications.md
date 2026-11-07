# 200. Phase 6's design: times of day, recurring tasks and notifications

- Status: **proposed** (2026-11-07; revised the same day after the critique `docs/reviews/2026-11-07-phase-6-design-critique.md`, C-01–C-38; accepted once the owner has answered "Questions for the owner")
- Date: 2026-11-07
- Builds on: ADR 035 (times of day and time zones, accepted), ADR 199 (Phase 6's scope)
- Amends (once accepted): [DATA-17]–[DATA-19], [DATA-31], [UI-34], [UI-35], [CMD-21], [CMD-33], [CMD-38], [FILT-09], [FILT-19], [EXP-09], [UI-12]; ADR 035 decision 2's date properties (Q1)

## Context

ADR 199 makes Phase 6 the rest of ADR 035 (times of day), recurring tasks, and notifications: real in the Mac app, degrading gracefully in the web app. The owner wants the design known in full before building, engine and UI, critiqued, so that late questions get thoughtful answers now. The owner (2026-11-07): times of day first; repeats weekly on days, monthly and yearly, with a way to write any rule "with ease, even after a few more clicks"; Todoist's feel as the reference; notifications built now.

What exists (mapped 2026-11-07): dates are floating `YYYY-MM-DD` text ([DATA-02]); `do_time` exists but nothing sets or shows it, typed times are dropped ([CMD-21]); one `Clock` (`core/clock.ts`); `task.recurrence` is a JSON column written only as null; one status writer, `setStatusesTx`, behind every completion path; undo reverts what a step wrote and removes rows it created; `Tx.changed` widens a column group only over the columns its caller passes (`tx.ts:208`); Evolu merges column by column by timestamp, and one insert carries one timestamp for every column; the Mac app has no Tauri plugin; whether macOS can fire a notification scheduled by Tauri while the app isn't running is undocumented.

The first draft made each occurrence a new task with an id derived from the completed one. The critique (C-01) showed that a later device's completion of the same occurrence rewrites that whole row, losing edits, reopening a done one or reviving a deleted one, and that undo then completing again ends the series (C-02). This revision uses Todoist's model instead.

## Decision

### A. Times of day (ADR 035, made concrete)

1. **Columns** (append-only, [DATA-23]): `do_time` (exists); `due_time`, `due_zone`, `due_at`; `deadline_time`, `deadline_zone`, `deadline_at`. Groups (`COLUMN_GROUPS`): `do_date, do_time`; `due_date, due_time, due_zone, due_at`; likewise deadline.
2. **One writer of a date group** (C-04): a core function beside the clock's owner builds a field's whole group (`dateGroup(field, date, time | null, clock)`: the zone is the clock's, the instant computed from date, time and zone); its result is a branded type (`DateGroup<F>`, like `Changed<T>`), the only thing a task patch accepts for a date column, so a lone date write doesn't compile; a signature catches a date column written outside it. A command or rule that "keeps the time" (ADR 035 settled point 2) reads the time and writes the whole group.
3. **Do is floating; due and deadline fixed** (ADR 035 decision 2). Display and comparisons of a fixed time use its instant; date, time and zone are for editing and recurrence (C-03).
4. **The day of a fixed time is the viewer's local day of its instant** (C-07): SQL compares the instant with the clock's day bounds (`clock.dayStart(d)`, `dayStart(d+1)`); the reference evaluator likewise; chips, groups, sorts and Today use that day. A floating do time keeps its stored date. One core function names a timed value's local day.
5. **Times that don't exist or happen twice** (C-23): a time in a spring-forward gap moves forward by the gap (02:30 → 03:30); one that happens twice takes the earlier (Temporal's `compatible`), in one function in `clock.ts`, used by the group writer and the planner.
6. **The instant is never "corrected"** (C-03): a repair fills an instant only when it is missing or doesn't read as one, and never for a zone this device doesn't know; a tz-rule change after a time was set keeps the instant it was set with until edited. Its text form is `toISOString()`'s; a reader refuses any other (C-11). A group whose instant doesn't fit its date and time (an old build wrote the date alone, C-04, C-12) reads as having no time.
7. **A time needs its date** (C-27): clearing a date clears its group; setting a time where there's no date sets today's (in bulk, only on tasks without one); a fixed time already past today is overdue at once.
8. **Shown** in the viewing device's zone, 24-hour `17:00` (Q2); the pane adds the set zone only when it differs: "09:30 · 04:30 in London". Chips: `Due Fri 17:00`, `Due 09:30` today, deadline `Sat 3 Oct 17:00` (phone: `Sat 17:00`).
9. **Typed times** ([CMD-21], [CMD-38] amended; C-22): in the picker's line and quick entry, a time is `5pm`, `5:30pm`, `17:00`, `9:00` (am/pm or a colon; a bare `at 9` in quick entry stays title text, Q-H); in the picker's time box a bare hour reads too (`9` → 09:00, `9pm` → 21:00). Hour and minute are read from chrono's parsed components, never from its local `Date` (C-22). A time right after a date phrase belongs to it (`fri 5pm`), changing [CMD-38]'s "stays in the title".
10. **The date picker gains a time box** under the calendar (typed; *No time* clears), the same on the phone's sheet; `DateArgs` gains `time` (C-24).
11. **Filters gain `now`** ([FILT-09] amended, [FILT-22]; C-11): `now`, `now±Nh`, `now±Nm`, ranges `next Nh`, `last Nh`. `now` is truncated to the minute everywhere (filters, chips, the planner), so a deadline at 17:00 is past from 17:01 everywhere. An untimed date against `now` is its whole day: `deadline < now` once the day is over, `> now` from tomorrow, `within next 3h` when the range touches the day. Against a day (`today`, `2026-11-09`) a timed field compares its day (decision 4). Drops into a view whose filter names `now` aren't invertible (an [INV] row like [INV-15]); raw SQL gets `:now` ([FILT-19]).
12. **Red when past** (C-26): a fixed due or deadline time turns its chip red from its minute ([UI-12]). The Overdue chip stays [UI-08]'s: a do date before today, whatever its time.
13. **Refresh at the minute only where it matters** (C-21): a list whose filter names `now`, or that shows a timed fixed field, is refreshed at the next minute something can change (a shown time passing, or the next minute while the filter names `now`), besides midnight; one timer (`timing.ts`); measured at 10,000 tasks in the built app against ADR 186's 200 ms.
14. **Ordering:** on the same day, timed before untimed, by time, wherever a view sorts by that date.
15. **Inheritance** ([DATA-31] amended, C-09): a date group inherits whole (a field's time comes from where its date comes from).
16. **Date properties stay dates in Phase 6** (Q1), reversing ADR 035 settled point 1 only if the owner agrees.
17. **The zone used when setting a time** is the clock's (`ctx.clock`): the home time zone ([DATA-42]) isn't needed before the agent (C-25). A time set while travelling keeps that zone, also for its repeats (C-36; the pane's zone line shows it).

### B. Recurring tasks: one task moves forward, a done copy keeps the history

18. **What a recurring task is** (C-01, Q-A): one task. Completing it doesn't make it done: its dates move to the next occurrence and it stays open; a **done copy** of the occurrence goes to the Logbook. Ids stay put (notifications, the agent); edits on any device stay on the one live row.
19. **What is stored:** `task.recurrence`, JSON, one whole value edited only by the repeat picker (Q3): `{ "v": 1, "rule": "FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE", "from": "schedule" | "completion", "anchor": "do" | "due" | "deadline" }`. A count of occurrences done or skipped is its own integer column, `repeat_done` (C-15), so completing never rewrites the rule. A done copy has `repeat_of` = the live task's id (a new text column, append-only), for the Logbook's ↻ and for tests naming a series (C-32).
20. **A closed rule set** (C-14): the reader accepts exactly the rules the phrase grammar writes, and nothing else, which reads as "can't be read" (the pane: "This repeat can't be read" with *Remove repeat*; nothing acts on it). Every part is explicit, so nothing depends on where the series started: weekly has BYDAY; monthly BYMONTHDAY (`1`–`31`, `-1`) or BYDAY with an ordinal (`2TU`, `-1FR`); yearly BYMONTH and BYMONTHDAY; INTERVAL; `WKST` from the week start ([DATA-27]) when the rule is set; COUNT or UNTIL (a date), never both. COUNT is checked by our code against `repeat_done`, never handed to the engine. A rule with no occurrence within 10 years (`every year on 30 feb`) is refused by the writer and treated as ended by the reader.
21. **Dates repeat; times and zones are carried** (decision 13 of the draft): occurrences are computed over floating dates (no zone), so 9:00 every Monday stays 9:00 across a clock change; a fixed time keeps its zone and its instant is rebuilt by the group writer.
22. **The anchor** (C-10): the rule's `anchor` names a date field; by default do if the task has a do date, else due, else deadline, else do. The anchor must be the task's own date (C-09): setting a repeat on a task whose anchor is inherited writes it as its own; a task without it gets the rule's first occurrence on or after today. `from deadline` on a task without a deadline is refused ("This task has no deadline to repeat from"), as a deadline is never invented. Clearing the anchor date keeps the repeat, inert until a date is set; completing it then completes it as a plain task, and the toast says "No do date to repeat from" (Q4).
23. **The next occurrence:**
    - *From schedule*: the first occurrence after the anchor date **that is on or after today**; occurrences passed over count as skipped (`repeat_done`), and the toast says "(2 skipped)" (C-13, Q5 revised).
    - *From completion*: the first occurrence after the day of completing (the clock's local day), counting INTERVAL from that day: `every 3 days after done`, completed Wed 11 Nov → Sat 14 Nov; `every month on the 1st after done`, completed 20 Nov → 1 Dec; `every 2 weeks on tue after done`, completed Wed 11 Nov → Tue 24 Nov (weeks counted from the completing day's week, by WKST).
    - A day a month or year lacks (31st, 29 Feb) is skipped, as RFC 5545 says; the builder offers "the last day" and warns (Q-B).
    - **The task's other own dates keep their distance** from the anchor in days; times and zones kept. Date properties are copied as they are (C-17).
24. **Completing a recurring task** ([DATA-17]–[DATA-19] rewritten), in one step, for every completion path (C-06): the status writer doesn't write *done* on a task whose repeat reads; it records the completion in the step, and **one function at the step's end** (`advanceRecurringTx`, called by `inTx` before it commits, so no path can skip it) handles every recorded completion, with the whole step in view:
    - it inserts the done copy (decision 25), from the task **as stored before the step** (C-17), so a drop rule's tags don't reach the series;
    - it writes the task's date groups forward (decision 23) and adds to `repeat_done`;
    - **the subtree resets** (C-05): the task's done subtasks are reopened in place (their own dates shifted by the anchor's change, recurring or not); open subtasks stay as they are, so *Complete only this* keeps open work under the series (Q-I resolved); the done copy holds done copies of the subtasks completed in this cycle;
    - a recurring task completed together with a recurring ancestor in the same step is reset with that ancestor's subtree, not advanced on its own; a recurring subtask under a non-recurring parent completed with *all subtasks* advances on its own (C-06's "nearest recurring ancestor").
    - When the series has ended (COUNT, UNTIL, or no occurrence), the task is completed as a plain task (status done, its repeat kept for *Restore*), and the toast says "That was the last one".
25. **The done copy:** a task row with the occurrence's title, notes, tags, own property values, dates, `status = done`, `completed_at` the step's time, no repeat, `repeat_of` set, the same parent, placed just before the live task; done copies of the cycle's done subtasks under it. **Its id is derived from the occurrence** (`task_done:<task id>:<anchor date of the occurrence>`, a formula in `ids.ts`; subtasks `task_done:<subtask id>:<parent's occurrence date>`), so two devices completing the same occurrence make the same copy, which nobody edits: writing it twice with the same values is harmless. It is written whole and live even over a row with that id whose creation was undone or that was deleted (ADR 089's revival rule), so complete → undo → complete works (C-02).
26. **Two devices** (the outcomes REC-07's two-replica tests pin, C-32):
    - both complete the same occurrence (from schedule): the same dates, the same copy: one completion;
    - from completion on different days: the later device's date group wins whole (it wrote every column of the group in one change), never a mix;
    - A completes, B (offline) edits the title: the live task keeps B's title; the copy has the old one;
    - A completes, B removes the repeat: the task is open, at the next occurrence, without a repeat; one copy;
    - A completes, B deletes it: deleted (isDeleted wins as any edit), one copy in the Logbook;
    - A skips, B completes: one copy; the dates are whichever group is later (one occurrence ahead either way);
    - B completes an occurrence A already completed twice: B's later dates move the task back one occurrence, visibly; nothing is lost; completing it again makes the copy that already exists (the race accepted, Q6);
    - undo on A after B synced its own completion of the same occurrence: A's undo reverts only what still holds A's values (the existing rule); the copy stays if B's write is the later.
27. **Undo, the toggle and reopening** (C-08): undoing a recurring completion puts the dates, the subtree and `repeat_done` back and removes the copies (one undo step). `X` on a recurring task lingering from its own completion ([CMD-33]) undoes that completion, as `X` reopens a lingering plain task. Reopening a done copy (Logbook) makes it an ordinary open task; the series is untouched.
28. **Skip and stop** (C-16): *Skip this one* moves the dates to the next occurrence without a copy (counts as skipped; from completion, counted from today); on the last occurrence it ends the series: the repeat is removed, the task stays, "That was the last one". *Remove repeat* clears it. Deleting the live task ends the series (its repeat kept for *Restore*); deleting a done copy ends nothing.
29. **Filters:** a flag field `repeats` (`repeats`, `!repeats`), in the Builder; done copies don't repeat.
30. **Import** (C-31): a repeat the reader can't read, a time without its date and an unknown zone are refused; an instant that doesn't fit is accepted (another tz database); an import writes rows, never advances a series.
31. **The engine** (C-34): spiked before building it: rrule.js (last release 2023; an allowlist line in `.dependency-cruiser.cjs`) against a small engine of our own over the closed rule set, on the property tests' cases; the smaller correct one is chosen, recorded in this ADR.
32. **Older builds** (C-12, Q-E): a device on a build before this phase completes a recurring task as a plain one (the series stops there) and writes dates alone (read as no time, decision 6). The deploy rule in `docs/runbooks.md`: set no repeat or time until every device runs the Phase 6 build; the README states the limit for anyone running Cinnabar.

### C. The repeat UI (rendered in `docs/design/phase-6-ui-options.html`)

33. **Commands** (C-24, C-35, ADR 173): `task.setRepeat` "Repeat…", key `R` in lists (the Trash's `R` applies only with a Trash row selected, `trash.ts:17`; if the key tests refuse one key in two contexts, `⇧R`); `task.skipOccurrence` "Skip this one" and `task.removeRepeat` "Remove repeat" in the palette (their keyboard path), the repeat picker's rows, and the phone's task menu "⋯" (their touch path). Operations: `setRepeat(ids, rule | null)`, `skipOccurrence(ids)`; `createTask` and `updateTasks` take times (core adds zone and instant) and `createTask` a repeat (the agent will need it).
34. **The repeat picker, option C ("type, pick or build")**: a typed line read as you type into a rule, with its next three dates; suggestions from the task's anchor date, or today when it has none (Every day, Every weekday, Every week on Sat, Every month on the 7th, Every month on the first Sat, Every year on 7 Nov); *Custom…* opens the builder (every N days/weeks/months/years; weekdays; day N / Nth weekday / last day; month and day; ends never / after N / on a date; from schedule or completion; which own date repeats), which writes its phrase into the line and reads it back. *Skip this one*, *Remove repeat* below. Text that isn't a rule: "Not a repeat: try “every mon” or Custom…".
35. **The phrases** (ours, in core: a grammar, a canonical writer, a round trip; C-14): `every day`, `every 3 days`, `every weekday`, `every mon`, `every mon, wed and fri`, `every 2 weeks on tue`, `every month on the 1st`, `every month on the 15th and last day`, `every month on the last fri`, `every 3 months on the 2nd tue`, `every year on 3 mar`; then `after done`, `until 31 dec` (the next 31 Dec), `5 times`, `from due`/`from deadline`. The canonical form (one per rule, like [FILT-05]) is what the pane, tooltips and the line show; the property test generates rules from the closed set and checks write → read → write.
36. **Quick entry** ([CMD-38] amended, C-22): an `every …` piece is tried first and longest at the end of the text, so "Water plants every mon" sets the repeat and leaves the title "Water plants"; also `/repeat …`; in a row edit too ([CMD-44]). With no date given, the anchor gets the first occurrence. The summary line: "Repeats every Mon · from Mon 9 Nov".
37. **Shown:** a quiet ↻ chip on a recurring task's row (its tooltip and screen-reader name are the phrase); on a done copy in the Logbook, ↻ too. The pane's Repeat row: the phrase, under it "Next after this: Wed 11 Nov", and "after completion" when so. The bulk pane: one row, "Mixed" when the tasks differ; setting it sets one repeat on each, each anchored on its own dates (C-10).
38. **Completing:** one task: "Completed “Water plants” · next Wed 11 Nov" (Undo), with "(2 skipped)" when so; several, some recurring: "Completed 3 tasks · 2 repeat" (C-29). The row moves to its new date at once; where the view no longer shows it, it lingers as a leaving task does ([UI-46]), the cursor staying on it.

### D. Notifications

39. **What reminds** (Q8, Q-C): a do time; a due time; a deadline time, and its morning too; a deadline without a time on its morning; a due date without a time, none. "Morning" is a synced setting, `reminder_hour` (default 09:00). Only open, live tasks not in Someday, from their own dates, never inherited ones (C-09: twenty subtasks inheriting a deadline make one reminder, the parent's), whatever their parent's state.
40. **Settings → Notifications** (C-18), every setting with a command (ADR 173): *Notify on this device* (device-only, `LocalState`; off until turned on there, which asks macOS's permission then, never at start-up; `settings.setNotify`); *Morning reminders at* (synced, `reminder_hour`, `settings.setReminderHour`); the line "Each device with notifications on reminds you; reminders show the task's title, which macOS keeps outside Cinnabar's encryption" (C-37, C-38, Q-J). Permission off in System Settings: "macOS has notifications off for Cinnabar" with a link (reading it at start-up is a read).
41. **The web app** (C-28): the same section; instead of the switch, "Reminders come from the Mac app; a browser can't remind you while Cinnabar is closed." The synced setting can be changed there. No permission asked, no phase or promise named, nothing else changes.
42. **The planner** (core, `upcomingReminders(now, horizon)`; C-20): the next 7 days, at most 60, the earliest kept (Settings says so when it is full); re-planned after start-up, after changes (coalesced: once per refresh, not per synced row), at a new day, on waking, and at a change of time zone or clock. Floating do times become instants in the device's zone at planning, so travelling re-plans them. Stale reminders are expected: a Mac asleep fires one for a task completed elsewhere before it syncs.
43. **Missed reminders** (Q-G): on waking, those under an hour old are shown as one ("3 reminders while away"); older ones are dropped.
44. **A click** opens the app with the task selected; one done or deleted since says so in a toast (C-18).
45. **The spike first, beside the first unit** (C-19): can the plugin schedule on macOS to fire while Cinnabar isn't running; cancel and list by id; survive a reboot and a rebuild or re-sign (ADR 154's signing); does a click launch the app with the task's id; do timers in a hidden window fire on time (App Nap), or must the fallback's timers live in Rust; does a zone change move them. The answer settles the scheduler: OS-scheduled for 7 days, or the fallback, timers while the app runs and the app staying in the menu bar when its window closes (Q10).

## Spec draft (moved into `docs/spec/*` on acceptance)

New IDs in existing areas (C-28): **times** [DATA-45] columns and groups, [DATA-46] the group writer and floating/fixed, [DATA-47] a time needs its date, [DATA-48] the local day of a fixed time, [DATA-49] gaps and overlaps, [DATA-50] the instant's form and its narrow repair; [FILT-22] `now` and its comparisons, [FILT-23] untimed days against `now`; [UI-98] times shown, [UI-99] red from the minute, [UI-100] the minute refresh, [UI-101] timed first; [CMD-57] the picker's time box; [CMD-21], [CMD-38] amended. **Recurrence** (a section of data-model.md and commands.md): [DATA-17]–[DATA-19] rewritten (decision 24); [DATA-51] the stored shape, `repeat_done`, `repeat_of`; [DATA-52] the closed rule set; [DATA-53] the anchor; [DATA-54] next from schedule; [DATA-55] next from completion; [DATA-56] the step-end advance and its subtree; [DATA-57] the done copy and its id; [DATA-58] the two-device outcomes; [DATA-59] undo, the toggle, reopening; [DATA-60] skip, remove, delete; [DATA-61] older builds; [FILT-24] `repeats`; [EXP-11] import; [CMD-58] the commands and keys; [CMD-59] the phrases; [CMD-60] quick entry's `every`; [UI-102] the picker; [UI-103] chip, pane, bulk; [UI-104] the toast and linger. **Notifications**: [UI-34], [UI-35] replaced by [UI-105] what reminds, [UI-106] settings, [UI-107] the web app's words, [UI-108] the planner, [UI-109] missed reminders, [UI-110] the click.

## Build order (each a unit with its review; a full run after each risky one)

0. **Spikes, first:** the notification spike (decision 45), beside unit 1; the engine spike (decision 31), before unit 4.
1. **Times' foundation:** columns and groups; the group writer and its type and signature; the local-day rule; gaps and overlaps; the instant's form and narrow repair; inheritance of whole groups; readers, import checks; two-replica tests (one writes a date alone, as an old build would). Full run.
2. **Times you can see:** typed times, the picker's time box, chips, pane, ordering, red-from-the-minute, the minute refresh (measured), with `now`'s comparison function in core.
3. **`now` in the filter language:** syntax, compiler, evaluator, inversion rows, `:now`, the grammar doc.
4. **The phrases first:** grammar, canonical writer, closed rule set, property tests (the engine's contract).
5. **Recurrence engine,** in four reviewed units: (a) the step-end advance at every completion path, the done copy and its id, `repeat_done`, the toast's words, a sweep of completion paths; (b) the subtree reset; (c) undo, the toggle, skip, remove; (d) the two-device outcomes of decision 26, the chaos test, completing 1,000 recurring tasks at once measured at 10,000 tasks. The deploy rule into `docs/runbooks.md` with (a).
6. **Recurrence UI:** picker (typed, suggestions, builder), pane row, chip, bulk, quick entry, phone sheets.
7. **Notifications:** the planner; settings; the Mac scheduler per the spike; the web app's words.
8. **Exit:** every Phase 6 spec ID tested; the chaos test with recurring tasks completed on several devices offline converges to one live task and one copy per occurrence; on the owner's Mac a reminder arrives at a do time, a deadline's morning, and a fixed time set in another zone; the minute refresh and mass completion within their bars at 10,000 tasks; the owner uses repeats for a week.

## Questions for the owner (recommendations first)

- **Q-A** A recurring task is one task whose dates move forward, with a done copy in the Logbook (recommended; the critique showed the per-occurrence model loses edits under sync)?
- **Q1** Date properties stay dates in Phase 6 (recommended), or get times as ADR 035 settled?
- **Q2** 24-hour times (`17:00`, recommended)?
- **Q3** The repeat rule as one whole value per task, edited only by the picker; two devices editing one task's repeat at once: the later wins whole (recommended; §4 rule 2 needs your approval)?
- **Q4** Clearing the anchor date keeps the repeat, inert until a date is set (recommended)?
- **Q5** Completing a scheduled repeat late jumps to the next occurrence on or after today and says how many were skipped (recommended: habits are the common case), or catches up one at a time (rent)?
- **Q6** Two devices completing different occurrences offline: the later device's dates win, visibly, nothing lost (recommended)?
- **Q7** The repeat key `R` in lists (recommended), `⇧R` only if the key tests refuse?
- **Q8** A due date without a time doesn't remind (recommended)?
- **Q-C** A deadline with a time reminds at the time and on its morning (recommended)?
- **Q9** No per-task reminders ("1 hour before") in Phase 6 (recommended)?
- **Q10** If macOS can't schedule ahead, keep the Mac app in the menu bar when its window closes (recommended), or remind only while it is open?
- **Q-B** "Every month on the 31st" and "every year on 29 Feb" skip the months or years without that day (recommended, the builder offering "the last day"), or move to the last day?
- **Q-E** Older builds: a deploy rule, "no repeats or times until every device runs the Phase 6 build" (recommended)?
- **Q-G** Missed reminders on waking: one summary for those under an hour old (recommended)?
- **Q-H** In quick entry a time needs am/pm or a colon, so "Table at 4" stays a title (recommended)?
- **Q-J** Reminders show the task's title (recommended), with Settings' note that macOS keeps it outside the encryption?

## Sync impact

New write paths, each with a two-replica test (§4 rule 10): the date groups (whole, by one writer; the instant filled, never corrected); the step-end advance (dates forward, the subtree reset, `repeat_done`, the done copy under an id derived from the occurrence, revived whole); skip; set and remove repeat. `recurrence` becomes a whole value (§4 rule 2, Q3); `repeat_done` one value per row. The outcomes of decision 26 are the tests' expectations. Nothing writes at start-up but the narrow instant repair; the scheduler writes nothing synced.

## Consequences

- The largest phase since sync; times come first because everything after reads them.
- Done copies are new tasks in the Logbook: its counts and the export grow with completions, as they do today.
- One dependency at most (the engine spike decides) and the Mac app's first Tauri plugin.
- The agent (Phase 8) gets `setRepeat`, `skipOccurrence` and times in its tools from the operations above.

## Revisit if

The notification spike leaves no way to remind with the app closed and the owner declines the menu bar; or a two-device outcome of decision 26 proves worse in use than stated.

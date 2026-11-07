# 200. Phase 6's design: times of day, recurring tasks and notifications

- Status: **proposed** (2026-11-07; the UI options shown to the owner, a critique by another agent, then the owner's answers to "Questions for the owner" before it is accepted and built)
- Date: 2026-11-07
- Builds on: ADR 035 (times of day and time zones, accepted), ADR 199 (Phase 6's scope)
- Amends (once accepted): [DATA-17]–[DATA-19], [UI-34], [UI-35], [CMD-21], [CMD-38], [FILT-09]; ADR 035 decision 2's date properties (question Q1)

## Context

ADR 199 makes Phase 6 the rest of ADR 035 (times of day), recurring tasks, and notifications: real in the Mac app, degrading gracefully in the web app. The owner wants the design known in full before building, the engine and the UI, critiqued, so that late questions get thoughtful answers now rather than hurried ones later. The owner's answers (2026-11-07): times of day first; recurring weekly on days, monthly and yearly, with a way to write any rule "with ease, even after a few more clicks"; Todoist's feel as the reference (typed phrases such as "every mon"); notifications built now.

What exists (mapped 2026-11-07):
- Dates are floating `YYYY-MM-DD` text ([DATA-02]); `do_time` exists (`HH:MM`, checked, read tolerantly, [DATA-10], [DATA-43]) but nothing in the UI sets or shows it; typed times are dropped (`parseDateInput`, `core/dates.ts:17`, [CMD-21]). One `Clock` gives now, today, the zone and the day's start (`core/clock.ts`); the date tests run under three zones.
- `task.recurrence` is a synced JSON column, written only as null, carried by export unchecked, read by nothing.
- One status writer, `setStatusesTx` (`core/tasks.ts:139`), behind every completion path (the command, a drop rule that sets status, completing a branch). One undo step can hold a completion and the tasks it creates; undo keeps a created task that was edited since or got a child (`undo-rows.ts:62-79`).
- Ids derived from content (`ids.ts` formulas) let two offline devices make the *same* row, which sync then merges; task ids are random today.
- The Mac app has no Tauri plugins; the web app registers a service worker for updates only; `isTauri` tells the builds apart.
- Whether Tauri's notification plugin can schedule a notification on macOS to fire while the app isn't running is not documented (the official plugin's page lists no scheduling; a community plugin has a scheduling API whose macOS backend is unclear). Decision 18 makes it a spike before building.

## Decision

### A. Times of day (ADR 035, made concrete)

1. **Columns** (append-only, [DATA-23]): `do_time` (exists); `due_time`, `due_zone`, `due_at`; `deadline_time`, `deadline_zone`, `deadline_at`. A field's date, time, zone and instant move together (`COLUMN_GROUPS`: `due_date, due_time, due_zone, due_at`; likewise deadline; `do_date, do_time`), so one device's date never meets another's time.
2. **Do is floating, due and deadline fixed** (ADR 035 decision 2): a do time is wall-clock wherever you are; a due or deadline time keeps the zone it was set in, and its instant (UTC) is stored so SQL compares instants. Core computes the instant from date, time and zone (`Intl`), one function; a stored instant that disagrees with its date, time and zone (another device, an older tz database) is recomputed by a repair in `maintenance()`, lowest-id rule not needed (one row).
3. **A time needs its date.** Clearing a date clears its time; setting a time on a field without a date sets the date to today. A date set by a command, rule or inheritance keeps the field's time (ADR 035 settled point 2).
4. **Shown in the viewing device's zone**, as 24-hour `17:00` (Q2); the pane adds the original zone only when it differs ("17:00 · 12:30 in Kolkata"). Chips: `Due Fri 17:00`, deadline `Sat 3 Oct 17:00` (phone: `Sat 17:00`).
5. **Typed times are kept** ([CMD-21] amended): `tomorrow 5pm`, `fri 13:00`, `5pm` (today), `at 9` in the date picker, quick entry and rules. A time without a date in quick entry's words keeps today's date only when it follows a date phrase or the word `at` (`at 5pm`); a bare `5pm` inside a title stays title text, as now (`timeBefore`).
6. **The date picker gains a time box** under the calendar: typed (`9`, `9:30`, `5pm`, `17:00`), with "No time" to clear; the picker's typed line also reads a time (`fri 5pm`). On the phone, the same sheet.
7. **Filters gain `now` and hours** ([FILT-09] amended): `deadline < now`, `due within next 3h`, `now+2h`. On a field with a time, `<`, `>`, `=` against `now` compare instants (fixed) or local wall-clock text (do, floating); against a day (`today`, `2026-11-09`) they compare the day only, as now.
8. **Overdue is time-aware for fixed times**: a deadline or due time is overdue from the minute after it; a do time never makes a task overdue (a do date is when to start; its time orders and reminds). The list refreshes at the next such minute among the tasks it shows, besides midnight (one timer, `timing.ts`).
9. **Ordering:** on the same day, timed tasks come before untimed ones, by time, wherever a view sorts by that date.
10. **Inherited dates carry their time and zone** ([DATA-31]).
11. **Date properties stay dates in Phase 6** (Q1): ADR 035 settled that they would be fixed like deadlines; building that doubles the filter work for little use. Recommended: later, if missed.

### B. Recurring tasks

12. **What is stored** (`task.recurrence`, JSON, one whole value per task, edited only as a whole by the repeat picker: an owner-approved whole value under §4 rule 2, Q3):
    `{ "v": 1, "rule": "FREQ=WEEKLY;BYDAY=MO,WE", "from": "schedule" | "completion", "anchor": "do" | "due" | "deadline", "n": 3 }`
    `rule` is an RFC 5545 RRULE without DTSTART (FREQ DAILY/WEEKLY/MONTHLY/YEARLY, INTERVAL, BYDAY with ordinals such as `-1FR`, BYMONTHDAY with `-1`, BYMONTH, BYSETPOS, COUNT, UNTIL as a date); `n` counts the occurrences so far, for COUNT. One reader, tolerant: anything it can't read is "no repeat" for every rule that acts, and the pane says "This repeat can't be read" with *Remove repeat* ([DATA-43]'s pattern).
13. **Dates, never instants, are what repeats.** The rule runs over floating dates (rrule.js with dates at UTC midnight and no zone: no daylight-saving drift); a time and a zone are carried unchanged to the next date, and a fixed instant recomputed in its own zone. So "every Monday 9:00" is 9:00 on every Monday, also across a clock change.
14. **A recurring task needs its anchor date.** Setting a repeat on a task without that date sets it to the rule's first occurrence on or after today (the picker's preview says so). Clearing the anchor date asks nothing and keeps the repeat; completing then makes no next instance and the toast says why ("No do date to repeat from"), Q4.
15. **Completing makes the next instance** ([DATA-17] amended), from the one status writer, so every completion path does it (the command, several selected, a drop into a done view, the agent later): for each recurring task that goes open → done whose parent isn't completed in the same step (a recurring subtask completed with its parent makes no instance of its own; the parent's next carries it, decision 17).
    - **Next date:** *from schedule*: the rule started on the current anchor date, its first occurrence strictly after it, even if that is still past (one at a time, Q5); *from completion*: the rule started on the day of completing (local), its first occurrence strictly after that day. So `every 3 days after done`, completed Wed 11 Nov → Sat 14 Nov; `every month on the 1st after done`, completed 20 Nov → 1 Dec; `every 2 weeks on tue after done`, completed Wed 11 Nov → Tue 24 Nov (weeks counted from the completing day's week). A day a month lacks (the 31st) is skipped, as RFC 5545 says; the builder offers "the last day" for that.
    - **The other dates keep their distance** from the anchor in days (a deadline 2 days after the do date stays 2 days after); times and zones are kept.
    - **Copied:** title, notes, tags, own property values, own flags but Inbox (a next instance is never in the Inbox), parent, the repeat (`n` + 1). Not copied: status, completion, creation time (its own). Placed right after the completed one among its siblings.
    - **None when the series ends** (COUNT or UNTIL): the toast says "That was the last one".
16. **The next instance's id is derived from the completed one's** (`task_next:<id>`, a formula in `ids.ts`), and it is made only if no row has that id, live, deleted or purged. So completing, reopening and completing again never makes a second one; two devices completing the same instance offline make the same row, which sync merges (§4 rule 8: permanent once synced). From completion, two devices completing on different days could write different dates into the one row; the later write wins per column group, and a date group always moves whole (decision 1), so the result is one device's dates, never a mix (Q6).
17. **Subtasks repeat with their parent:** the next instance copies the completed one's subtree (every subtask that isn't deleted, open again), ids derived the same way, order kept, dates shifted by the anchor's change in days; a subtask's own repeat is copied too.
18. **Undo** of a completion removes the instances it made (one undo step), unless one was edited or got a subtask since (the existing rule). Reopening (not undo) leaves the next instance.
19. **Skip and stop:** *Skip this one* moves the instance's dates to the next occurrence without completing it (counts toward COUNT; nothing in the Logbook); *Remove repeat* clears it; deleting an instance ends the series (the deleted one keeps its repeat, so *Restore* brings it back).
20. **Filters:** a flag field `repeats` (`repeats`, `!repeats`), in the Builder and the field catalogue; the rule text isn't filterable.
21. **Library:** `rrule` (rrule.js) in core, for occurrences only; parsing and wording are ours (decision 23), since its English (`fromText`/`toText`) is limited and can't be localised later. Its size is checked against the web build's budget before adding.

### C. The repeat UI (options rendered for the owner: see "UI options")

22. **One command, one picker:** `task.setRepeat` ("Repeat…", key `R` where the Trash's `R` doesn't apply, else `⇧R`: decided at build, Q7) opens the repeat picker for the selection; *Skip this one* and *Remove repeat* are palette commands and the picker's own rows. The pane has a **Repeat** row under the dates; several selected, the bulk pane's row sets one repeat for all.
23. **The repeat picker (recommended: option C, "type, pick or build"):** a typed line on top, read as you type into a rule with its next three dates shown ("every mon, wed" → "Every Mon and Wed · next Mon 9 Nov, Wed 11 Nov, Mon 16 Nov"); under it, suggestions made from the task's anchor date (Every day, Every weekday, Every week on Sat, Every month on the 7th, Every month on the first Sat, Every year on 7 Nov), then *Custom…*, *Skip this one*, *Remove repeat*. *Custom…* opens the builder: every N days/weeks/months/years; weekdays to toggle; for months, day N, the Nth weekday or the last day; for years, month and day; ends never / after N times / on a date; from schedule or completion; which date repeats (only the dates the task has). The builder writes its rule into the typed line, so it teaches the phrases.
24. **The phrases** (ours, in core, one parser and one writer, round-tripping): `every day`, `every 3 days`, `every weekday`, `every mon`, `every mon, wed and fri`, `every 2 weeks on tue`, `every month on the 1st`, `… on the 15th and last day`, `every month on the last fri`, `every 3 months on the 2nd tue`, `every year on 3 mar`, `every jan 1`, then `after done` (from completion), `until 31 dec`, `5 times`, `from deadline`. The writer produces the shortest phrase that reads back to the same rule; the pane and chips show it.
25. **Quick entry and dates together:** `every mon` (or `/repeat every mon`) at the end of a new task's text sets the repeat; with no date given, the do date becomes the first occurrence. The summary line says "Repeats every Mon · from Mon 9 Nov".
26. **Shown:** a quiet ↻ chip on a recurring open task's row (its tooltip and screen-reader name the phrase); the pane's Repeat row: "Every Mon and Wed", under it "Next after this: Wed 11 Nov" and "after completion" when so. Completing shows "Completed “Water plants” · next Mon 16 Nov" with Undo.

### D. Notifications

27. **What reminds:** a do time; a due or deadline time; a deadline without a time on its morning, at 09:00 by default (a synced setting, `reminder_hour`); a due date without a time, none (Q8). Only open, live tasks, not Someday's. No per-task reminders in Phase 6 (Q9).
28. **Where:** the Mac app shows them; each device has *Notify on this device* (device-only, off until turned on in Settings → Notifications, which asks macOS's permission then; never at start-up). The web app shows the same section with "Notifications come from the Mac app. In this browser, Cinnabar can't remind you while it's closed." (on the iPhone: "…the iPhone app, Phase 7"); no permission is asked, nothing else changes.
29. **One planner in core, a scheduler per platform:** core's `upcomingReminders(now, horizon)` lists what to remind and when (the next 7 days, at most 60); the Mac app's scheduler compares that with what it scheduled and schedules or cancels the difference, after start-up, after each change (local or synced), at a new day and on waking. Clicking a notification opens the app with the task selected.
30. **The spike first** (before building D): can a notification scheduled on macOS fire while Cinnabar isn't running? If yes, the scheduler hands the OS the next 7 days. If no, the scheduler keeps timers while the app runs, and the Mac app keeps running when its window is closed (Q10: a menu-bar icon, or the Dock); quitting it stops reminders, and Settings says so.

## Spec draft (moved into `docs/spec/*` with this ADR's acceptance; IDs proposed)

**Times** (data-model.md, filters.md, ui.md, commands.md)
- [DATA-45] The columns of decision 1, their groups, and [DATA-43]'s tolerant reading extended to them (a time without a date reads as no time; a zone that isn't an IANA zone, as the device's; an instant that disagrees, recomputed by repair).
- [DATA-46] Floating do time; fixed due and deadline times with zone and instant; the instant's one writer in core.
- [DATA-47] A time needs its date (decision 3).
- [FILT-22] `now`, `now±Nh`/`Nm`, `next Nh` ranges; comparisons of decision 7, the reference evaluator agreeing with SQL across three zones.
- [UI-98] Times shown 24-hour in the viewing device's zone; the pane's original zone when it differs; chip formats of decision 4.
- [UI-99] Overdue for fixed times; the minute refresh (decision 8).
- [UI-100] Timed before untimed on the same day (decision 9).
- [CMD-21] amended: typed times kept (decision 5); [CMD-57] the date picker's time box (decision 6).

**Recurrence** (data-model.md, a new section in commands.md, ui.md)
- [DATA-17] amended (decision 15), [DATA-18] unchanged, [DATA-19] unchanged.
- [REC-01] The stored shape and its tolerant reader (decision 12).
- [REC-02] Dates repeat, times and zones carried (decision 13).
- [REC-03] The anchor date required, set from the rule when missing (decision 14).
- [REC-04] Next date from schedule: the rule started on the anchor date, its first occurrence after it; a day a month lacks is skipped (decision 15).
- [REC-05] Next date from completion: the rule started on the completing day, its first occurrence after it (decision 15's examples; the full table of cases is the unit test's).
- [REC-06] Other dates keep their distance; what is copied and placed (decision 15).
- [REC-07] The derived id and "only if no row has it" (decision 16), with its two-replica tests: same instance completed on two devices; completed, reopened, completed; completed on A while B edits the repeat.
- [REC-08] Subtasks copied (decision 17).
- [REC-09] Undo, reopen (decision 18). [REC-10] Skip, remove, delete (decision 19). [REC-11] The series' end (COUNT, UNTIL).
- [REC-12] The `repeats` filter field (decision 20).
- [REC-13] The phrases: grammar, the writer's shortest form, round trip (decision 24).
- [REC-14] The repeat picker: typed line, suggestions, builder (decision 23). [REC-15] Quick entry's `every …` (decision 25). [REC-16] Shown: chip, pane, toast (decision 26). [REC-17] The commands, keys and touch paths (decision 22; ADR 173).

**Notifications** (ui.md, [UI-34] and [UI-35] replaced)
- [NOTE-01] What reminds and when (decision 27). [NOTE-02] Per device, asked in Settings, never at start-up (decision 28). [NOTE-03] The web app's words (decision 28). [NOTE-04] The planner and its re-planning moments (decision 29). [NOTE-05] Clicking opens the task. [NOTE-06] The Mac scheduler per the spike (decision 30).

## Build order (each a unit with its review; the full run after each risky one)

1. Times: columns, groups, the instant writer and its repair, readers, import checks, two-replica tests.
2. Times: typed times, the picker's time box, chips, pane, ordering, overdue and the minute refresh.
3. Times: `now` and hours in the filter language (compiler, evaluator, grammar doc).
4. Recurrence engine: the shape and reader, rrule, next-instance creation in the status writer, ids, subtasks, undo, skip, two-replica and chaos tests.
5. Recurrence phrases: parser and writer, round-trip property tests.
6. Recurrence UI: picker (typed, suggestions, builder), pane row, chip, toast, quick entry, phone sheets.
7. Notifications: the spike; the planner; settings; the Mac scheduler; the web app's words.
8. The phase's exit (below).

**Exit:** every Phase 6 spec ID tested; the chaos test with recurring tasks completed on several devices offline converges with one instance each; on the owner's Mac, a reminder arrives at a do time, a deadline's morning and a fixed time set in another zone; the owner uses repeats for a week.

## UI options (rendered for the owner, 2026-11-07)

Shown side by side in `docs/design/phase-6-ui-options.html`: (A) a typed phrase only, Todoist-like; (B) a form only (frequency, interval, days, ends); (C, recommended) type, pick or build: the typed line, suggestions from the task's date, *Custom…* opening the form, which writes the phrase back. Also: the pane's Repeat row, the ↻ chip, the completion toast, the date picker's time box, Settings → Notifications on the Mac and in the web app, and the phone's sheets.

## Questions for the owner (recommendations first)

- **Q1** Date properties stay dates in Phase 6 (recommended), or get times as ADR 035 settled?
- **Q2** 24-hour times (`17:00`, recommended, matching "Sat 3 Oct"), or the device's 12/24-hour preference?
- **Q3** Approve `recurrence` as a whole value (two devices editing one task's repeat at once: the later wins whole; recommended), as §4 rule 2 requires.
- **Q4** Clearing a recurring task's anchor date keeps the repeat, inert until a date is set (recommended), or removes the repeat?
- **Q5** From schedule, a late completion catches up one occurrence at a time (rent for March is still due, recommended), or jumps to the first occurrence on or after today (Todoist's `every`)?
- **Q6** From completion, two devices completing the same instance offline on different days: one device's dates win whole (recommended), acceptable?
- **Q7** The repeat key: `R` (if the Trash's `R` doesn't collide) or `⇧R`?
- **Q8** A due date without a time doesn't remind (recommended), or reminds on its morning like a deadline?
- **Q9** Per-task reminders ("remind me 1 hour before") later, not in Phase 6 (recommended)?
- **Q10** If macOS can't schedule ahead (decision 30), keep the Mac app running in the menu bar when its window closes (recommended), or only remind while it is open?

## Sync impact

New write paths: the time columns (groups whole, instants by repair), the next instance (derived id, insert-if-absent), skip and set-repeat (one task's whole value). Each gets a two-replica test (§4 rule 10) and the chaos test covers recurring completion offline. Nothing writes at start-up but repairs; the scheduler writes nothing synced.

## Consequences

- The largest phase since sync; the build order puts times first because every later part reads them.
- A new dependency (`rrule`), and the Mac app's first Tauri plugin (notifications) with its capability.
- The web app's code paths for notifications are words only; the native iOS build (Phase 7) reuses the planner.

## Revisit if

The spike shows macOS can't remind without the app running and the owner doesn't want it in the menu bar; or rrule.js's size or correctness falls short (then our own occurrence engine, the phrases' grammar being ours already).

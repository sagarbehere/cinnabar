# Phase 6 design critique

Reviewed: ADR 200 (proposed) and `docs/design/phase-6-ui-options.html` at commit `6f6b91d8`, against ADR 035, ADR 199, the spec and the code.

Severity: **blocker** (wrong or unsafe as written) · **must-decide** (a missing decision that would come up mid-build) · **should-fix** · **note**.

## Findings

#### C-01 · blocker · A second device's "same row" overwrites the next instance: edits are lost, a done instance opens again, a deleted one comes back

Decision 16 (ADR 200:48) says two devices that complete the same instance offline "make the same row, which sync merges". For `task_prop` and `task_tag` that is fine, because the row *is* the one value. A task row is not. Here is how it goes wrong:

- A next instance is created with `Tx.insert` (`tx.ts:150`), which writes every column of the row in one Evolu change, so it carries one timestamp (`Db.js:1088`, `sendTimestamp` per change). If device B creates the same id later in time (B was offline and its clock is later), **every column B wrote beats every edit A made to that instance** after creating it. That includes title, notes, dates, `status`/`completed_at` and `isDeleted`.
- Concretely: A completes O, which makes N. A edits N's title, then completes N, which makes N2. B, offline, completes O (B still shows it open), which makes N. When B syncs, N reads open with O's old title. N2 is open too. **That is two open instances of the series, and A's edit is gone.** Completing N again makes nothing, because N2's id exists, so the duplicate stays until someone deletes it.
- Undo meets the same problem with lifecycle columns that don't move together (§4 rule 6). `insert` writes `isDeleted: 0` but not `deleted_at`/`purged_at`/`creation_undone` (`createTaskTx`, `tasks.ts:180–189`). Suppose A completes O and then undoes it, so N is `removedForGood` (`undo-rows.ts:84`, purged + `creation_undone`). B completes O offline. Then N has `isDeleted 0` from B and `purged_at` from A, and `lifecycleOf` reads it as gone (`lifecycle.ts`). **B's completion leaves O done and no live instance on either device: the series has ended and nothing says so.**
- The probe cases "B edits the instance's title while A completes" and "B changes the repeat while A completes" don't merge either. B's edits land on O, which is done now. N was copied from A's older O. **The rename or new rule never reaches the series.** ADR 200 doesn't state what should happen, and REC-07 names the case without an expected result.

The cause is the model: "a new row per occurrence, made on whichever device completes it" turns every occurrence into a race between whole rows. **Resolution (a decision for the owner, before unit 4):**
- **(a) Recommended: the task moves forward, and a copy records the completion** (how Todoist behaves, and the owner named Todoist as the reference). Completing a recurring task writes its date group(s) forward on the same row. It also inserts a *done copy* for the Logbook, whose id is derived from (task id, the occurrence's anchor date), e.g. `task_done:<id>:<YYYY-MM-DD>`, with no repeat.
  - Two devices completing the same occurrence write the same dates (from schedule) and the same copy id. The copy is a history row that nobody edits, so overwriting it with the same values is harmless.
  - Edits made on any device stay on the live row. Ids stay stable for notifications and the Phase 8 agent.
  - Undo reverts a date write plus one created row: both are mechanisms that already exist.
  - The remaining race: B completes an old occurrence after A completed two. B's later date write moves the task back one occurrence. **That shows (the person completes it again, and the copy id merges) and loses nothing.**
  - [DATA-17]/[DATA-18] get rewritten: "the Logbook keeps a done copy". Subtasks are reopened in place, and the copy holds done copies of the subtasks completed with it.
- **(b) Keep instances.** Then ADR 200 must accept, in so many words, "a second device completing an occurrence the first already completed overwrites the next instance with its own copy: edits made meanwhile are lost". The insert must write the whole lifecycle group (`revivedCreation` values), so a later completion isn't swallowed by an earlier undo. Each case above gets a two-replica test with its stated outcome.

#### C-02 · blocker · After an undo, completing again never makes the next instance

Decision 16 makes N "only if no row has that id, live, deleted or purged". Decision 18 has undo remove N with `removedForGood` (purged and `creation_undone`, `undo-rows.ts:84`). So complete → Undo → complete again finds N's purged row and makes nothing. The series ends silently, and this is the most common undo there is (a mistaken X).

The same happens after "delete N, reopen O, complete O" and after "delete N forever". **Resolution:**
- A row with `creation_undone = 1` counts as absent, and the next completion writes it whole again, live (as redo does, with `revivedCreation` and ADR 089's revival rule).
- A next instance in the Trash or deleted forever blocks creation. The toast then says why: "The next one is in the Trash".
- REC-09 gets the test: complete, undo, complete, one live instance.

(Under C-01 (a) this goes away: the done copy's id is fixed by the occurrence, and undo removes only that copy.)

#### C-03 · blocker · The instant repair can make two devices rewrite each other forever, and it corrupts fixed times in zones a device doesn't know

Decision 2 (ADR 200:25) says a stored instant that "disagrees with its date, time and zone (another device, an older tz database) is recomputed by a repair in `maintenance()`". Repairs run after every change, synced ones included (§4 rule 4). Three problems follow:

- **Two tz databases disagree, so the repair never settles.** This is not hypothetical: macOS WebKit uses the system ICU, iOS Safari has its own, and Chromium bundles its own. Zones such as Paraguay (2024), Kazakhstan (2024) or Greenland (2023) changed rules recently. Device A writes X. B computes Y and writes it. A receives Y, computes X and writes it, and so on without end. The sync loop never stops, and `second-start.test.ts`'s promise ("a second start of a sound account writes nothing") fails on one of the devices.
- **A zone the device doesn't know.** [DATA-45] reads such a zone "as the device's". The repair would then recompute the instant in the wrong zone and *write* that wrong instant for every device.
- **A repair working from a stale read mixes two writes.** If the repair writes only `due_at`, from a group it read before another device's newer group arrived, the result is a mix until the repair runs again. If instead it writes the whole group, its later timestamp overwrites the newer edit, and that edit is lost.

**Resolution (replace decision 2's last sentence):**
- "The instant is written only together with its date, time and zone, by the one writer (C-04).
- A repair fills an instant only when it is missing or doesn't read as an instant. It never 'corrects' one that reads, and never when this device doesn't know the zone.
- Display and comparisons use the instant. Date, time and zone are for editing and for recurrence.
- A tz-rule change after a time was set is accepted: the time keeps the instant it was set with until it is edited."

Add a test: two replicas whose instant functions disagree write nothing after a change settles.

#### C-04 · blocker · "A date group always moves whole" isn't true of the code or of mixed versions

Decision 1 and decision 16 rely on `COLUMN_GROUPS` keeping a date group whole. But `Tx.changed` only widens a group to the columns *the caller passed* (`tx.ts:208`: `for (const c of g) if (c in values)`). There are three paths to a mixed group:

- **Any writer that passes `due_date` alone.** A drop rule or command "keeps the time" (decision 3) by not passing it. It writes the date alone, and `due_at` is left naming the old day.
- **A device on an older build.** Evolu quarantines columns it doesn't know (`QuarantineReason.Schema`, `Schema.js:155`), so an old build editing `due_date` writes the date alone. Its "clear the date" leaves a time behind, which comes back when a date is set again later.
- **The repair of C-03.**

**Resolution:**
- One core function, beside the clock's owner (`clock.ts`), builds a whole field group: `{date, time, zone, at}` for due and deadline, `{do_date, do_time}` for do. Every write of a date column goes through it. A type (`DateGroup<F>`, made only there, like `Changed<T>`) or a signature makes a lone date write fail to compile.
- Readers treat a group whose instant doesn't fit its date and time as having no time.
- One two-replica test writes a date alone, as an old build would (`writtenElsewhere`). It checks that the row reads sensibly and that the next write by the app repairs it. The sync harness doesn't model Evolu's quarantine of unknown columns (ADR 049), so that test can't come from the harness alone.

#### C-05 · blocker · Copying the subtree duplicates recurring subtasks every cycle, and the id formula collides

Decision 17 copies "every subtask that isn't deleted, open again", with "ids derived the same way" (`task_next:<id>`). Take a recurring subtask S of a recurring parent P:

- S is completed on its own, which makes S2 = `task_next:S`, a sibling under P.
- P is then completed. Its copy holds a copy of S (done, reopened) and a copy of S2. **That is two instances of S's series.** Every further cycle adds more.
- With the same formula, the copy of S under N is also `task_next:S`, which already exists (it is S2), so it is skipped. Which copies appear then depends on the order of events.

**Resolution:**
- Subtree copies get their own formula, `task_copy:<new parent id>:<subtask id>`.
- A done recurring subtask whose own next instance is in the subtree is not copied: each series' current occurrence is copied once.
- REC-08 gets a test for exactly this tree.

#### C-06 · blocker · "Whose parent isn't completed in the same step" is the wrong rule and can't be decided inside `setStatusesTx`

Decision 15 makes the instance "from the one status writer … for each recurring task that goes open → done whose parent isn't completed in the same step". Two problems:

- **The rule is wrong for a parent that doesn't repeat.** Completing a *non-recurring* parent with "all subtasks" ([TREE-11], `operations/tasks.ts:89–90`) completes a recurring subtask in the same step. The subtask makes no instance, and nothing else carries it, so the series ends without a word.
- **The writer can't see the whole step.** A drop completes each row through `writeStatus` → `completeTaskTx` (`into-view.ts:165`), and then the subtasks in a *later* call (`into-view.ts:217`). When a drop of [S, P] processes S first, S's parent isn't completed yet, so S makes an instance. Then P's copy carries S as well, giving a duplicate. The result depends on the order of the selection.

**Resolution:**
- The rule becomes: "whose nearest recurring ancestor is not completed in this step".
- Next instances are made **once per step, after every status write**, by `makeNextInstancesTx(tx, ctx)`. It reads the step's transitions from `tx.written('task')`, so each completion operation calls it last.
- A guard enforces it: a test listing every caller of `setStatusesTx`, or the step's commit refusing pending completions that were never planned.
- The copy is made from O **as stored before the step** (C-17).

#### C-07 · blocker · The "day" of a fixed time differs between the filter and the display in another zone

A fixed due time stores the setter's date (`due_date = 2026-10-02` for 01:00 in Kolkata). Decision 4 shows it in the viewer's zone: "Thu 20:30" in London. Decision 7 compares "against a day … the day only, as now", which means the *stored* date. So on Thursday in London:

- the row says *Due Thu 20:30*, but Today's `due <= today` leaves it out;
- grouping by due date puts it under Friday;
- the due chip's "today" wording and the overdue marker disagree with the row.

The owner switches between India and elsewhere (ADR 035's context), so this will happen. **Resolution:**
- [FILT-22] and [UI-98] get one rule: "For a field with a fixed time, the day is the viewer's local day of its instant. SQL compares the instant with the clock's day bounds (`clock.dayStart(d)`, `dayStart(d+1)`), the reference evaluator does the same, and chips, groups and sorts use that day too."
- A floating do time keeps its stored date.
- One core function names a timed value's local day, and the three-zone tests cover a fixed time whose day differs between zones.

#### C-08 · must-decide · Reopening a completed occurrence leaves two open instances, and X twice does it by accident

Decision 18: "Reopening (not undo) leaves the next instance." `X` toggles ([CMD-26]), and a completed row lingers in place for 2 s ([CMD-33]). So pressing X twice on a row completes O (making N) and then reopens O. That leaves two open occurrences. Completing O again makes nothing, because N exists. The same happens when a task is dragged out of the Logbook into an open view (`writeStatus` reopens it).

**Resolution (owner):** "Reopening a completed occurrence removes its next instance when that instance is unchanged since it was made (undo's rule, `revert`). If it was changed, it is kept and the toast says 'The next one (Mon 16 Nov) stays'." Under C-01 (a): reopening a done copy makes it an ordinary open task, and the series is untouched.

#### C-09 · must-decide · Inherited dates: groups, anchors, copies and reminders

[DATA-31] lets due and deadline be inherited (and any date field, by a setting, [PROP-17]). ADR 200 doesn't say how inheritance works with the new columns:

1. **The inherited group.** `tasks_v` must inherit date, time, zone and instant as one unit, or a child's own date meets its parent's time. State: "a field's time comes from where its date comes from".
2. **The anchor.** Is it the task's *own* date or the effective one? If the effective date is used, N gets an own date and stops inheriting.
3. **The copy.** "Dates shifted by the anchor's change" (decision 17) applies to own dates only. Inherited ones follow the new parent.
4. **Reminders.** Decision 27 would remind about a parent's deadline once for the parent and once for every subtask inheriting it (20 subtasks, 21 alerts at 09:00).

Recommended:
- (1) a group inherits whole;
- (2) the anchor must be an own date, and setting a repeat on a task whose anchor is inherited writes it as its own;
- (3) own dates only;
- (4) reminders come from own dates only.

Also decision 3 says "a date set by … inheritance keeps the field's time". That contradicts [DATA-45] ("a time without a date reads as no time") and decision 10, so drop "inheritance" from it.

#### C-10 · must-decide · The default anchor, "from deadline", suggestions without a date, and the bulk pane

- **The default anchor isn't stated.** The HTML's `Standup due mon 9:30 every weekday` anchors on due, but decision 25 says "with no date given, the do date becomes the first occurrence". Recommended: "the anchor is do if the task has a do date, else due, else deadline, else do (set to the first occurrence)".
- **`from deadline` on a task with no deadline.** Decision 14 would *create a deadline*: a hard, red date the person never chose. Recommended: refuse, with "This task has no deadline to repeat from".
- **Suggestions with no date** (decision 23: "made from the task's anchor date"). Recommended: from today.
- **The bulk pane with mixed repeats.** State that the row reads "Mixed", that suggestions come from today, and that each task's anchor, and its missing date, is worked out per task.

#### C-11 · must-decide · `now` against untimed dates, minute granularity, inversion, raw SQL and the instant's text form

Decision 7 defines `now` only for fields that have a time. Five things are missing:

- **An untimed date against `now`.** What does `deadline < now` mean for an untimed deadline of today? Recommended: an untimed date is the whole day, so `< now` holds once the day is over, `> now` holds from tomorrow, and `within next 3h` holds when the range touches the day.
- **Where overdue starts.** Decision 8 makes a time overdue "from the minute after it" (17:01), but `deadline < now` is true at 17:00:30. Recommended: `now` is truncated to the minute everywhere (filters, chips, the planner), so the two agree.
- **Inverting `now`.** A drop into a view filtered by `due within next 3h` or `deadline < now` needs [INV-*] rows, presumably uninvertible as [INV-15] is.
- **Raw SQL.** [FILT-19] needs `:now`, or a statement that it isn't offered.
- **The instant's text form.** Fix it as `toISOString()`'s form (`YYYY-MM-DDTHH:MM:SS.sssZ`, the clock's `now()`), so SQL text comparison is correct, and have the reader refuse any other form.

#### C-12 · must-decide · A device on an older build ends a series silently

The owner's devices update separately: the Mac app is rebuilt by hand, and the PWA waits for its update banner (ADR 147). An older build completing a recurring task makes no next instance, and its date edits split groups (C-04). Nothing in ADR 200 handles mixed versions. ADR 199 decision 3 keeps the work away from the owner's devices, but only until the week ends.

**Options (owner):**
- (a) A deploy rule: "set no repeat until every device runs the Phase 6 build", written in `docs/runbooks.md`, with the known limit stated for anyone else running Cinnabar.
- (b) A repair: "a done recurring task with no next instance gets one", deterministic and convergent, but it creates tasks from `maintenance()`.

Recommended: (a). (b) is a new kind of repair and needs its own ADR.

#### C-13 · must-decide · Q5 is posed as a choice between two rules, and the recommendation fits the rarer case

From schedule, "one at a time" (Q5) means a daily habit completed 10 days late takes 10 completions, each landing in the past, to catch up. Daily and weekly habits are most of a todo app's repeats. "Rent" is the exception, and its overdue state already shows. Todoist, the owner's reference, doesn't leave a completed `every` task in the past. Recommended:
- From schedule, the next occurrence is the first one after the anchor that is on or after today. Occurrences passed over count toward COUNT.
- The toast says so: "next Mon 16 Nov (2 skipped)".
- If the owner wants rent's behaviour, it is the "catch up" option. Don't make it the default.

#### C-14 · must-decide · The engine's contract: a closed rule set, a canonical writer, WKST, COUNT, and rules that never match

- **The rule set equals the grammar.** Decision 12's list allows rules the phrases can't write, for example BYSETPOS with several BYDAY ("the last weekday of the month"), YEARLY with BYDAY ordinals, several BYMONTH values, or COUNT together with UNTIL (RFC 5545 forbids both).
  - The round trip (REC-13) only holds if **the reader accepts exactly the rules the grammar can write, and nothing else**. Everything else reads as "can't be read".
  - Make the property test generate rules from that set.
- **"The shortest phrase" isn't well defined.** `every jan 1` and `every year on 1 jan` are equally short. Define a canonical form instead, as [FILT-05]/[FILT-06] do.
- **The stored rule must not depend on DTSTART.** Each instance re-anchors DTSTART, so a rule like `FREQ=MONTHLY` with no BYMONTHDAY drifts whenever an instance is moved by hand, and a 31st anchor skips months.
  - Store every rule explicitly: BYDAY for weekly, BYMONTHDAY or BYDAY+BYSETPOS for monthly, BYMONTH+BYMONTHDAY for yearly. Only INTERVAL keeps a phase.
  - Moving an instance into another week shifts an "every 2 weeks" phase. State this.
- **WKST.** "Every 2 weeks on tue after done" counts weeks by the week start (the example "weeks counted from the completing day's week"). rrule.js defaults to Monday. Write `WKST` into the rule from the [DATA-27] setting when the rule is set, so changing the week start later doesn't move a series.
- **COUNT is never handed to rrule**, because DTSTART moves each time. It is checked against `n` by our code. State this.
- **Rules that never match.** For `every year on 30 feb` or `BYMONTH=2;BYMONTHDAY=30`, rrule.js iterates up to year 9999 before it returns nothing: seconds of work on the main thread. Bound the search (for example, 10 years) and treat "no occurrence" as the end of the series. The writer refuses such rules.
- **29 Feb and the 31st.** RFC 5545 skips them, so "every year on 29 Feb" repeats every four years. Ask the owner (Q-B below). Recommended: keep the RFC's skip, and have the builder offer "the last day of February" or "the last day" and warn about the skip.

#### C-15 · must-decide · `n` inside the whole value makes a skip read, change and write back that value

Q3 approves `recurrence` as a whole value edited "only as a whole by the repeat picker". But skip and every completion's copy also write it (`n + 1`). Suppose A skips (writing the rule with `n = 4`) while B edits the rule (writing `n = 3` and a new rule). Whichever is later wins whole, so either the edit or the count is lost (§4 rule 2). **Resolution (choose one):**
- (a) From schedule, COUNT is turned into UNTIL when it is set, since the last date is known. `n` is kept only for "after done" with COUNT, and the race is documented there.
- (b) Accept the race and test it, with the outcome stated in REC-07.

Under C-01 (a), the copy no longer writes it.

#### C-16 · must-decide · Skip on a from-completion repeat, skip on the last occurrence, and skip against complete

- **From completion:** is the skip counted from the anchor or from today?
- **On the last occurrence (COUNT or UNTIL reached):** does the skip complete the task, delete it, or end the series with the task left as it is? Recommended: it ends the series, the task stays, its repeat is removed, and the toast says "That was the last one".
- **Skip on A while B completes:** O ends up done with the skipped dates, and N is on those dates as well. State the outcome and test it.
- **Keys and touch:** skip has no key of its own. The palette is its keyboard path, and the phone's "⋯" menu its touch path. Say so in REC-17.

#### C-17 · must-decide · What the next instance copies, and from when

- **From when.** If the instance is copied after the step's other writes, a drop into a done view whose rules add a tag (`#archived`) passes that tag to N. Recommended: copy O as stored *before the step*.
- **Date properties.** Are they shifted with the anchor ("the other dates keep their distance") or copied as they are? Recommended: copied as they are, since they are user data.
- **`orphaned` values and unknown multi-select options** ([DATA-12]). Recommended: copy the stored rows as they are.
- **"Only this" on a recurring parent with open subtasks** ([TREE-11]). Do those subtasks stay open under the done O while open copies appear under N? Recommended: they move to N with their ids, and only done subtasks are copied open. This is otherwise a pile-up of open, orphaned work.

#### C-18 · must-decide · The notification settings and their behaviour are undecided

- **The settings conflict.** The HTML shows a switch, "Due dates: Without a time: remind on the morning too (Q8)", and a "Remind me: At a task's do time…" row that is "set here, used by your Mac" from the web app. Decision 27 defines only `reminder_hour` plus the per-device switch. List every setting, with its key, whether it syncs, its default, its reader, and its command and palette title (ADR 173: every action has a command).
- **A deadline with a time** reminds *at* the deadline, which is too late to act on it. Should it also remind on that morning? Ask (Q-C).
- **Missed reminders.** What happens to reminders missed while the Mac slept, or under the timer fallback while the app was closed? Recommended: on waking, those under an hour old are shown as one notification ("3 reminders while away"), and older ones are dropped.
- **Permission denied or revoked** in System Settings: Settings → Notifications says "macOS has notifications off for Cinnabar" and links to System Settings. Reading that state at start-up is a read, not a request.
- **Clicking a notification** for a task completed, deleted or purged since: open the app and show "That task is done", or something similar. Put it in NOTE-05.
- **What the notification says:** title, and the time or date. Note that macOS keeps notification text in its own database, outside Cinnabar's encryption (C-37).

#### C-19 · must-decide · The spike is too narrow and too late

Decision 30 asks one question. To settle the plugin and Q10, the spike must also answer these:

- Can it **cancel and list** scheduled notifications by id?
- Does a scheduled notification **survive a reboot, and an app rebuild or re-sign**? Debug builds without `APPLE_SIGNING_IDENTITY` are ad hoc (ADR 154), and macOS keys notification permission to the signature.
- Does **a click when the app wasn't running** launch it with the task id? On desktop, the official plugin's action and click callbacks are documented for mobile only.
- **Fallback timers.** App Nap and WKWebView timer throttling delay a hidden window's `setTimeout` by minutes, so the timers may need to live in Rust.
- Do the scheduled notifications respect a **zone change**?

Run it **first, in parallel with unit 1**, not as unit 7. Its answer can change the Mac app's lifecycle (the menu bar, Q10), its permissions and its signing, and with them the owner's answer to Q10.

#### C-20 · must-decide · The planner's moments and limits

- Decision 29's re-planning moments leave out **a change of time zone** and **a change of clock or daylight saving** (ADR 073 already notices both for "today"). Floating do times are scheduled as instants, so travelling moves them.
- **Coalesce** re-plans during a sync burst. Sync can deliver 10,000 rows, and re-planning per change runs `tasks_v` each time.
- **The 60 cap** keeps the earliest. While the app isn't running, nothing schedules past the 60th; Settings says so.
- **Stale alerts are expected.** A sleeping Mac fires an OS-scheduled reminder for a task completed on another device. That device can't cancel it until it syncs. State it.
- **Which tasks count.** Say whether an open subtask under a done parent reminds.

#### C-21 · must-decide · The minute refresh misses tasks that should enter a view, and it has no performance bar

Decision 8 refreshes "at the next such minute among the tasks it shows". A view filtered by `deadline within next 3h` gains tasks it *doesn't* show yet, at their instant minus 3 h. A list whose filter names `now` must be re-queried each minute, or at the next boundary over every task.

At 10,000 tasks, a re-query, plus every sidebar count whose view names `now`, plus Today's overdue chip, each minute, must stay under ADR 186's 200 ms. Say that only views naming `now`, or showing timed fixed fields, refresh, and measure it in the built app.

#### C-22 · must-decide · The quick entry and grammar collisions

- **"Every mon" at the end of a title.** [CMD-38] reads pieces backwards from the end. "Water plants every mon" reads `mon` as the do date, then stops at `every`, leaving the title "Water plants every". The `every …` piece must be tried first and must be the longest at the end. `until 31 dec` and `5 times` end in pieces that read as a date and as text. Amend [CMD-38], which the ADR's header lists, but the spec draft leaves out.
- **Row edits.** Does `every …` typed during a row edit ([CMD-44]) set a repeat? Recommended: yes, as every other quick-entry piece does.
- **"At 9".** `at 9` as quick entry's last words ("Table at 4", "Dinner at 8") would set 04:00 or 08:00. Recommended: in quick entry, a time needs am/pm or a colon. A bare hour is read only in the picker's time box. Say how a bare hour reads there: 9 → 09:00, 9pm → 21:00.
- **Chrono and daylight saving.** `readDate` builds a local `Date` (`dates.ts:39`). A time in a DST gap comes back already shifted. Read the hour and minute from chrono's parsed components, not from `.date()`.
- **The year of "until 31 dec"**: the next one, as [CMD-21] reads dates.

#### C-23 · must-decide · Times that don't exist, or happen twice, under daylight saving

ADR 200 doesn't say what 02:30 on a spring-forward day, or 01:30 on a fall-back day, means, either for a fixed instant or for a floating do-time reminder. Recommended: Temporal's `compatible` rule. A time in the gap moves forward by the gap (02:30 → 03:30); a time that happens twice takes the earlier one.

Put it in one function in `clock.ts`, the owner of zone arithmetic (`dayStartIn` already handles a day with no midnight). The planner uses the same function, and the three-zone tests include both days.

#### C-24 · must-decide · The operations' contract (the agent's tools come from these)

ADR 199 wants the agent built with recurrence from the start, but ADR 200 names no operation shapes. State them:
- `updateTasks` and `createTask` patches take `do_time`, `due_time` and `deadline_time`. Core adds the zone (the clock's) and the instant; a caller never sends them.
- `setRepeat(ids, rule | null)` and `skipOccurrence(ids)`, each with a two-replica test (§4 rule 10).
- `DateArgs` for `task.setDoDate` and its siblings gains a time.
- Whether `createTask` takes a repeat. The agent will want it; quick entry sets one.

These are contract changes that every layer moves with (lesson 2).

#### C-25 · must-decide · The home time zone ([DATA-42])

ADR 199 decision 2 asks this ADR to say whether recurrence needs the home zone earlier. ADR 200 is silent. Recommended: state "No. 'The day of completing' and 'the zone a time is set in' are the clock's (`ctx.clock`), so the agent's home-zone clock in Phase 8 applies them without change."

#### C-26 · should-fix · Decision 8's "overdue" doesn't name which marker

"Overdue" in the spec is the red chip for a do date before today ([UI-08], [VIEW-10]); a due date turns its own chip red ([UI-12]). Decision 8's "a do time never makes a task overdue (a do date is when to start)" reads as if it changes [VIEW-10]. It doesn't, and that should be plain.

Rewrite decision 8: "A fixed due or deadline time turns its chip red from its minute ([UI-12]). The Overdue chip stays as [UI-08] says: a do date before today, whatever its time." It is consistent with ADR 035 decision 5.

#### C-27 · should-fix · Clearing a date must clear the whole group; "a time needs its date" has a hidden case

Decision 3 says clearing a date clears its time, but only a writer of the whole group (C-04) guarantees it. Also, "setting a time on a field without a date sets the date to today": in bulk, some tasks get today and others keep their date. Say so, and say that a fixed time already passed today is overdue at once.

#### C-28 · should-fix · Gaps in the spec draft and the drawing

- [CMD-38] is amended (decision 5 changes "a time right after a date phrase stays in the title") but is missing from the draft.
- New areas `REC` and `NOTE` need the spec's front matter (`areas:`), or IDs in existing areas.
- The data model's old "Recurrence (Phase 6)" shape (`rrule`, `mode`) must be replaced, not left beside the new one.
- The HTML's web-app text promises "the native app (Phase 7)". UI text shouldn't name phases or promise future work. The ADR's own iPhone line ("…the iPhone app, Phase 7") has the same problem.
- The HTML pane says "(set there)", while decision 4 says "12:30 in Kolkata". Pick one wording.

#### C-29 · should-fix · The toast, the cursor and the linger for several completions

- The toast for several completed tasks, some recurring, is unspecified. Recommended: "Completed 3 tasks · 2 repeat", with no dates.
- Where the cursor goes when O lingers and N appears just below it: recommended, it stays on O.
- What a press of X on the lingering O does (C-08).
- That N is drawn at once while O lingers: [CMD-33] and [UI-46] get a sentence on it.

#### C-30 · should-fix · Completing many recurring tasks at once is slow

`createTaskTx` reads the parent, the depth and the position for each task (`tasks.ts:175–178`). A subtree copy reads children, tags, values and options per task. Completing 500 selected recurring tasks, or a branch of them, repeats B-85's and B-96's per-row queries.

Design the creation path in batch from the start, reading ahead per `IN_CHUNK`, and add a measured case at 10,000 tasks (completing 1,000 recurring tasks in one step) to the perf suite. Grouping by the local day of instants (C-07) runs `Intl` once per row, so cache its formatter (`clock.ts` already does).

#### C-31 · should-fix · Import checks for the new columns

[EXP-09] must list the new checks. Recommended:
- A `recurrence` the reader can't read is refused, as writes refuse it.
- A time without its date is refused.
- An unknown zone is refused.
- An instant that doesn't fit its date, time and zone is *accepted* (another device's tz database, C-03).
- State that an import never makes instances (it writes rows, not completions).

#### C-32 · should-fix · The tests named don't cover the outcomes that matter

- REC-07 names three cases with no expected results. Add the outcomes for:
  - complete on A and edit the title on B;
  - complete on A and remove the repeat on B;
  - complete on A and delete on B;
  - skip on A and complete on B;
  - undo on A after B's sync;
  - complete, undo, complete (C-02);
  - reopen and complete (C-08);
  - two tz databases (C-03);
  - a date written alone (C-04).
- The chaos test's "one instance each" needs a way to name a series. No column links instances, so the test must track the derived ids itself.
- The exit gets numbers for C-21 and C-30, at 10,000 tasks in the built app.

#### C-33 · should-fix · "Deleting an instance ends the series" is wrong for done instances, and a race goes untested

Deleting an old *done* occurrence from the Logbook ends nothing. Say "deleting the open occurrence ends the series".

Deleting on A while B completes the same occurrence leaves O deleted and done, and N live, so the series continues. State this and test it.

#### C-34 · note · rrule.js

Its last release was in 2023. It needs `core-npm-allowlist` in `.dependency-cruiser.cjs` and [SYNC-01]'s list widened (an ADR line). Its value here is small: C-14 limits the rule set to what the grammar writes, and DTSTART-free normal forms plus our own COUNT leave it only the occurrence arithmetic. Spike its size and correctness against a hand-written engine on the property-test cases before unit 4, as "Revisit if" already allows.

#### C-35 · note · Q2 and Q7 can be settled now

Q7: the Trash's `R` is offered only when a Trash row is selected (`trash.ts:17`, `when: trashed(ctx) !== null`). Decide R for lists if `keymaps.test` and `keyboard-reach.test` allow two commands on one key in different contexts; otherwise ⇧R. Say which in the ADR, not "at build".

#### C-36 · note · A fixed time set while travelling keeps the travel zone, also for its repeats

ADR 035 accepted this. For a recurring due time it means a stand-up set in London stays at London's 09:30 forever. The pane's zone line shows it. Worth one sentence in REC-02 so the owner isn't surprised.

#### C-37 · note · Notification text leaves the encrypted store

macOS stores notification content in its own database. For an end-to-end-encrypted app, say in NOTE-01 that a reminder shows the task's title, and that turning notifications on puts titles there.

#### C-38 · note · Two Macs both notify

Each Mac with "Notify on this device" on shows every reminder. That is expected, since each device opts in, but say it in Settings' help line.

## Questions to add for the owner

- **Q-A (C-01)** What is a recurring task: one task whose dates move forward, with a done copy kept in the Logbook (recommended: offline completions merge, edits survive, ids stay put), or a new task per occurrence (as drafted: a second device's completion can overwrite the next one and lose edits)?
- **Q-B (C-14)** "Every month on the 31st" and "every year on 29 Feb": skip the months or years that lack the day, as RFC 5545 does (recommended, with the builder offering "the last day" and warning), or move to the last day?
- **Q-C (C-18)** A deadline with a time: remind at the time only (as drafted), or on its morning too (recommended: a reminder at the deadline itself comes too late to act)?
- **Q-D (C-08)** Reopening a completed occurrence: remove its next one if untouched (recommended), or keep both open (as drafted)?
- **Q-E (C-12)** Older builds: a deploy rule, "no repeats until every device has the Phase 6 build" (recommended), or a repair that makes missing next instances?
- **Q-F (C-13)** Replaces Q5's framing. From schedule, completing late jumps to the next occurrence on or after today and says how many were skipped (recommended, since habits are the common case), or catches up one at a time?
- **Q-G (C-18)** Missed reminders on waking: one summary notification for those under an hour old (recommended), each one, or none?
- **Q-H (C-22)** In quick entry, does a time need am/pm or a colon ("at 9am", "at 9:00"; recommended, so "Table at 4" stays a title), or does a bare "at 9" count?
- **Q-I (C-17)** "Complete only this" on a recurring parent with open subtasks: move them to the next occurrence (recommended), or leave them under the done one and put open copies under the next?
- **Q-J (C-37)** Notifications show the task's title (recommended; the note on encryption in Settings), or only "A task is due"?

Revise Q3 (C-15: `n` makes skip a write of the whole value) and Q6 (under the drafted model it is the whole row that one device wins, not only the dates, and edits made meanwhile are lost).

## Changes to the build order and spikes

1. **Before unit 1:**
   - Answer Q-A. It decides units 4, 6 and the exit.
   - Start the notification spike (C-19) at once, beside unit 1. Its result can change the app's lifecycle and Q10.
2. **Unit 1 grows** to include:
   - the group writer and its type (C-04);
   - group inheritance in `tasks_v` (C-09);
   - the local-day rule for fixed times (C-07);
   - the DST rule (C-23);
   - the instant's text form (C-11);
   - the narrowed repair (C-03).

   Units 2 and 3 both depend on these, so the first unit should settle them. Run the full run after it.
3. **Units 2 and 3 share `now`'s rules** (C-11: truncation, untimed days). Put the comparison function in core in unit 2, before the overdue chips use it, and let unit 3 only add the syntax.
4. **Before unit 4:**
   - Spike the engine: rrule.js against a hand-written engine, on the closed rule set (C-14, C-34).
   - Unit 5's grammar defines that set. Write the grammar and the canonical writer (units 4 and 5 swapped, or merged) **before** the engine, so the reader, writer and engine accept the same rules from the first commit.
5. **Split unit 4:**
   - (4a) the step-end creation hook and every completion entry point (C-06), with the sweep and full run;
   - (4b) subtree copying (C-05);
   - (4c) undo, reopen and skip (C-02, C-08, C-16);
   - (4d) the two-replica outcomes (C-32).

   Each is risky enough for its own review.
6. **Perf measurements** (C-21, C-30) belong to units 2 and 4, not the exit.
7. **The deploy rule** (C-12) goes into `docs/runbooks.md` with unit 4, before any build with repeats reaches a second device.

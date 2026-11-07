# Phase 6 design critique, round 2

Reviewed: ADR 200 (proposed, revised) and `docs/design/phase-6-ui-options.html` at commit `0ce7be0c`, against round 1 (`2026-11-07-phase-6-design-critique.md`, C-01–C-38), ADR 035, 157, 199, the spec and the code.

Severity: **blocker** (wrong or unsafe as written) · **must-decide** (a missing decision that would come up mid-build) · **should-fix** · **note**. Decision numbers are ADR 200's.

## Unresolved from round 1

Resolved in full: C-03, C-07, C-09, C-10, C-12, C-13, C-16, C-18, C-19, C-20, C-22, C-24, C-25, C-27, C-31, C-33, C-34, C-36, C-37, C-38. C-01 and C-08 are resolved by the model change, but the new model brings back part of each problem (D-04, D-05, D-06). The rest:

- **C-02, half.** Decision 25 says the copy "is written whole and live even over a row … whose creation was undone (ADR 089's revival rule)". The revival rule is `revivalOf` (`lifecycle.ts:45–48`), applied only in `Tx.changed`. `changed` returns the values unchanged when the row didn't exist on this device (`tx.ts:203`), and `Tx.insert` adds only `isDeleted: 0` (`tx.ts:153`). So on a device that never had the row, the copy carries no `deleted_at`, `purged_at` or `creation_undone`. That is exactly C-01's second bullet, which is still open across devices (D-03).
- **C-04, half.** The group writer and its brand are adopted. Two parts are still open:
  - The writer's zone contradicts decisions 17 and 21 (D-08).
  - A `do_time` left behind by an older build's "clear the date" (C-04's second bullet) isn't handled. Decision 6 covers only instants, and a writer that "keeps the time" would bring the stale `do_time` back (D-16).
  - Decision 6's "doesn't fit" check brings C-03 back in another form (D-09).
- **C-05, half.** The subtree is now reset, not copied, but C-05's id formula wasn't taken. `task_done:<subtask id>:<parent's occurrence date>` collides with a recurring subtask's own copy `task_done:<S>:<S's anchor date>`. The reset also reaches done copies (D-02).
- **C-06, half.** The step-end function is adopted, but as written it conflicts with ADR 157 (D-01). Its home, `inTx`, can't import it (D-11). C-06's guard ("a test listing every caller of `setStatusesTx`") is dropped, without saying why.
- **C-11, half.** Only `<`, `>` and `within` are defined for an untimed date against `now`. `<=`, `>=`, `=`, `!=` are not, nor how SQL compares a floating do time with `now`. Decisions 11 and 12 also disagree on the minute (D-10).
- **C-14, half.** C-14 asked to state that moving an occurrence into another week shifts an "every 2 weeks" phase. This isn't stated (decision 23 says nothing about hand-moved anchors).
- **C-15, half.** The count moved to its own column, so a rule edit no longer races a completion over the whole JSON value. Two things are still open:
  - `repeat_done` is now a read-modify-write counter.
  - Whether `setRepeat` resets it isn't said.
  - Neither of C-15's two options (COUNT turned into UNTIL, or a stated and tested race) was taken (D-07).
- **C-17, half.** "From the task as stored before the step" now protects the copy, not the series: a drop rule's writes land on the live row, which *is* the series (D-04). Copying orphaned values and unknown multi-select options "as stored" (C-17's third bullet) isn't stated; decision 25 says only "own property values".
- **C-21, half.** Sidebar counts of views whose filter names `now` aren't covered by decision 13 ("a list whose filter names `now`").
- **C-23, half.** The rule is adopted, but C-23 asked that the three-zone tests include both daylight-saving days. Neither the build order nor the exit names them.
- **C-26, half.** Decision 12 ("red from its minute") and decision 11 ("past from 17:01") disagree (D-10).
- **C-28, half.** Two parts are still open:
  - The data model's old "Recurrence (Phase 6)" section (`data-model.md:173–175`: `rrule`, `mode`, "evaluated with rrule.js") and the `recurrence` column's description ("RRULE + mode", `data-model.md:32`) aren't named as replaced.
  - The HTML's date picker suggests "tomorrow at 9" in the line, which decision 9 says stays text (a bare hour reads only in the time box).
- **C-29, half.** Decision 38 says "the cursor staying on it". That contradicts [CMD-33] ("the selection moves on at once", `commands.md:82`) and [UI-48] (`ui.md:51`), and [UI-48] isn't in the "Amends" list. Decisions 27 and 38 name different lingers (D-05).
- **C-30, half.** "Design the creation path in batch from the start" isn't in the ADR. Only the measurement (unit 5d) is. The copies are written through `Tx.insert` or `upsert` per row, plus their tags and values per row, which is B-85's shape.
- **C-32, half.** Decision 26 lists outcomes, but two of them aren't what the code does (D-06, D-12), and several cases are missing (D-12). The test of "two tz databases" (C-03) isn't named in unit 1's list.
- **C-35, unresolved.** Q7 still defers the choice of `R` to "if the key tests refuse". The registry already allows one key in two contexts: `commandForKeys` takes the first available command whose `when` holds (`registry.ts:340–342`), and `commands.test.ts:408–411` shows `R` runs nothing outside a selected Trash row. Settle it now: `R` in lists, with `when` excluding the Trash.

## New findings

#### D-01 · blocker · The step-end advance breaks ADR 157's one-write rule on ordinary paths

Decision 24 says the status writer "doesn't write *done* on a task whose repeat reads". The subtree reset then "reopens the task's done subtasks in place". But the status writer still writes *done* on every **non-recurring** task in the step, so three ordinary paths write a column twice with different values, and `Tx.write` throws ("One step wrote task.status … twice", `tx.ts:129–131`; ADR 157 decision 1):

1. **Complete all ([TREE-11]) on a recurring parent with a checklist.** `completeTasks` passes the parent and its open subtasks to one `setStatusesTx` (`operations/tasks.ts:89–90`). The subtasks are written `done`. Then the reset writes them `open`, and the step throws. This is the main use of a recurring parent with subtasks ("Weekly review" with steps).
2. **A drop of [S, P]**, where S is a plain subtask of recurring P, into a view that completes (the Logbook: `status → done`, `views.md:31`). `finishChangesTx` writes S `done` (`into-view.ts:94, 165`). The reset then reopens S, and the step throws. The same happens with "Complete all" on a drop (`into-view.ts:217`). This is C-06's ordering problem in a new form: the writer can't know, when it writes S, that P will be advanced.
3. **A drop whose rules set a date and complete** (for example, a view `status = done and do = today`). `writeOwn` writes `do_date = today` (`into-view.ts:107–109`). Then the advance writes the next `do_date`, and the step throws.

ADR 157's "Revisit if" says such a composition must be named, and ADR 200 doesn't name it. **Resolution (wording for decision 24):**
- "`setStatusesTx` writes no completion. It records every open → done transition the step asks for in the `Tx` (`tx.completions()`). The step-end function is the one writer of a completion's columns. For each recorded task, it writes `done` (a plain task, or a series that has ended), advances it (a recurring task whose repeat reads and has its anchor), or, for a task whose nearest recurring ancestor is advanced in this step, writes nothing and gives it a done copy under the ancestor's copy.
- A drop's other writes to a recurring task completed by the same drop follow D-04. A date a drop rule sets on such a task is refused before anything is written ("A repeating task's date moves when it is completed"), never thrown."

Also sweep every reader that lays `tx.written('task')` over stored rows and expects to see `status = done` within the step (`siblingsOf`, `completionQuestion`, the drop's `results`), since the deferral hides it from them. Add a `Tx` test for each of the three cases above.

#### D-02 · blocker · Done copies are done subtasks: the next reset reopens the history, and subtask copy ids collide

Decision 25 puts a done copy under "the same parent". So the copies of a recurring **subtask** S of P are done children of P. When P is completed, decision 24 "reopens the task's done subtasks in place" and "the done copy holds done copies of the subtasks completed in this cycle". So:

- every past copy of S under P is **reopened** into an open "Water plants" (the history becomes open work, one per past occurrence);
- P's copy gets copies of those copies (`task_done:<copy id>:<date>`).

The subtask formula collides as well. S, recurring, is completed alone on Mon 9 Nov, which gives `task_done:S:2026-11-09` under P. Later P (occurrence Mon 9 Nov) is completed together with S, and decision 24 resets S with P's subtree, which gives a subtask copy `task_done:S:2026-11-09` under P's copy. **That is the same id:** the second write moves the first copy and overwrites its `completed_at`, so one Logbook entry is lost.

**Resolution:**
- "Rows with `repeat_of` set are never reset or copied by an ancestor's advance; they stay where they are."
- Subtask copies take their id from the parent copy: `task_done_sub:<parent copy id>:<subtask id>` (C-05's formula). A subtask copy's id then can't meet a series' own copy.
- REC tests: a recurring subtask completed alone twice, then its recurring parent completed with "all". Expected: one live S, two own copies untouched, one parent copy holding one copy of S.

#### D-03 · blocker · The copy's insert leaves lifecycle columns behind across devices, and claims rows it didn't create

- **Mixed lifecycle.** A completes Mon, then undoes it, so the copy is `removedForGood`: `isDeleted 1`, `deleted_at`, `purged_at`, `creation_undone 1` (`undo-rows.ts:83`, `lifecycle.ts:24–27`). B, offline, completes Mon, and its `insert` writes `isDeleted 0` only (`tx.ts:153`). After sync, `purged_at` is still A's, so `lifecycleOf` reads the row as gone (`lifecycle.ts:54–57`). B's dates have moved forward, but **no copy exists anywhere**: B's completion leaves no history. The repair `settledLifecycle` keeps it gone (`lifecycle.ts:94`).
- **"Created" when it wasn't.** `Tx.insert` records the row as created without reading it (`tx.ts:152`). If the copy already exists on this device (B's copy synced first, or the anchor date was moved back to a completed date), A's step marks it created. A's undo then removes it for good (`undo-rows.ts:83`), even though B made it.

**Resolution (decision 25):**
- "A copy is written with `upsert` (which reads the row, so 'created' is true only when no row existed) and always with `revivedCreation('task')` in its values (`isDeleted 0, deleted_at null, purged_at null, creation_undone null`), on every device, whether the row existed or not."
- The two-replica test: complete, undo on A; complete offline on B; sync. Expected: one live copy.

D-06 covers whether a copy the person deleted should come back.

#### D-04 · must-decide · A drop that completes a recurring task writes its rules onto the series, not onto the copy

Under the first draft, "copy O as stored before the step" kept a drop's `#archived` off the *next instance*. Now the live row is the series, and the drop's other writes land on it: `writeOwn` writes tags, values, flags and the parent before `writeStatus` (`into-view.ts:92–94`). So dropping "Water plants" on a view `status = done and #archived`:

- adds `#archived` to the **live series** forever, so it may vanish from views that exclude `#archived`;
- leaves the copy without the tag, so the copy doesn't show in the view it was dropped on;
- shows a drop toast for a task that never arrives there.

A drop onto a project's "done" view moves the series into that project in the same way. **Options:**
- **(a)** For a recurring task that a drop completes, the rules' other writes go to the copy: the series only advances. Recommended, because what was dropped "lands" there.
- **(b)** Such a drop is refused for a recurring task ("Complete it instead").
- **(c)** As drafted, with the effect stated.

Under (a), `afterRules` is applied to the copy's planned row, and the drop's result says "Completed “Water plants” · next Wed 11 Nov".

#### D-05 · must-decide · `X` on a recurring task: double advances, two lingers, and a cursor that contradicts [CMD-33]

- **The task doesn't leave the view.** In a project, All tasks, or any view without a date filter, the task matches before and after. Nothing lingers: the row only moves to its new date's place. The selection stays on it ([UI-48] applies only when a task leaves), so **`X X X` advances the same task three times**: three copies, three occurrences gone. [CMD-33]'s promise that `X X X` "completes a run of tasks" breaks.
- **Which linger.** Decision 27 says "lingering from its own completion ([CMD-33])": 2 s, checked circle, keys pass over it. Decision 38 says "it lingers as a leaving task does ([UI-46])": 5 s, dimmed, ring, "→ destination". The two don't agree.
- **Decision 38's "the cursor staying on it"** contradicts [CMD-33] ("the selection moves on at once", `commands.md:82`). Decision 27's "`X` on a lingering task undoes it" is unreachable by key if the cursor moves on, and it breaks `X X X` if the cursor stays.
- **"Undoes that completion"** isn't defined when another command came after it (the undo stack is LIFO, [CMD-15]).

**Recommended wording (replacing 27's second sentence and 38's last):**
- "Completing a recurring task holds its row for 2 s at its old place with a checked circle, as [CMD-33] does for a completed task, in every view, whether or not the task still matches. The selection moves on at once. Then the row takes its new date's place, or leaves.
- A click on the held row's checkbox (not `X`) reverts that step's change set (`revert`), as for a plain task."

[UI-48] is amended to match.

#### D-06 · must-decide · Copies are editable and reopenable, so "nobody edits it" is false

Decision 25 relies on "writing it twice with the same values is harmless". But:

- **Decision 27 itself offers reopening a copy.** The Logbook lets you rename one, tag it or delete it, like any task. A late completion of the same occurrence from another device rewrites every column it carries with a later timestamp: the copy goes back to done, its title back, its `completed_at` replaced. That is C-01's failure, narrowed to copies.
- **Two writes are never the same values.** `completed_at` is each device's step time, and `order_key` comes from each device's siblings, so "the same copy" is two writes that differ.
- **Reopening a copy** (`X` in the Logbook, or a drag out) makes a second open "Water plants" beside the live series, which is C-08's two open tasks by another route.
- **A copy deleted on purpose** (Trash, or Delete forever) comes back on a late completion. Decision 25 says it is revived "over a row … that was deleted", and a purged row coming back contradicts [DATA-37] ("gone for good").

**Decide:**
1. **Deliberate deletes:** revive only a row whose `creation_undone` is set; a copy in the Trash or deleted forever is left alone on this device. Recommended. Across devices, the later write still wins, and that is stated.
2. **Edits:** state the race: "an edit to a copy, or its reopening, made while another device's completion of the same occurrence is still on its way, is lost". Recommended over making copies read-only.
3. **Reopening a copy:** an ordinary open task, plus a toast "“Water plants” still repeats · next Wed" (recommended). Or undo the series to that occurrence.

#### D-07 · must-decide · `repeat_done` is a read-modify-write counter; its meaning under sync and rule edits is unstated

The advance reads `repeat_done` and writes it plus N. Two devices advancing from the same value both write n+1, while A's two completions plus B's one write n+2 and n+1. §4 rule 2 forbids this unless its consistency is argued. It can be argued, and the ADR should say so:

- Since one `tx.update` is one Evolu change with one timestamp, the counter and the dates written in that update win or lose together. COUNT then counts the occurrences the winning dates have passed.
- That holds only if the advance writes every date group **and** `repeat_done` in **one** `update` of the row, which decision 24 doesn't require.

Not covered at all:
- Does `setRepeat` reset `repeat_done`? If it does, A's completion racing B's rule change leaves B's rule with A's count when A's write is later. If it doesn't, a new "5 times" rule starts part-used.
- `removeRepeat` and the count.

**Resolution:**
- Decision 24: "the date groups and `repeat_done` are written in one update of the task".
- Decision 19: "`setRepeat` writes `recurrence` and `repeat_done = 0` together (a column group); the race with a completion on another device is accepted: the new rule may start with the completed count".
- Q3 asks for the owner's approval of the counter (§4 rule 2), as it does for the whole value.

#### D-08 · must-decide · Which zone the group writer writes: "the clock's" (decision 2) vs "keeps that zone" (decisions 17, 21)

`dateGroup(field, date, time | null, clock)` takes the zone from the clock. But decision 21 says the advance keeps a fixed time's zone, and decision 17 says repeats keep the travel zone. ADR 035 settled point 2 says a rule or command that sets a date "keeps the time". The writer can't do any of these as written.

Undecided: the person in Kolkata changes only the **date** of a 09:30 due set in London, through the picker or a drop rule. Does it stay 09:30 London, or become 09:30 Kolkata? **Recommended:**
- `dateGroup(field, date, time, zone)`, where the zone is the stored one whenever the time is kept (a date-only change, a rule, the advance);
- the clock's zone only when a person types or picks a time.

State it in decision 2 and in [DATA-46].

#### D-09 · should-fix · Decision 6's "an instant that doesn't fit its date and time reads as no time" brings C-03 back

Checking fit means recomputing the instant from date, time and zone, which is exactly the computation two tz databases disagree on (C-03). On a device whose ICU differs (a zone whose rules changed recently), every time in that zone **disappears**, while another device shows it. **Resolution:**
- "Fits" means the instant is within 14 hours (the widest UTC offset) of the date and time read as UTC.
- A date-only write from an older build moves the date by at least a day, so it is still caught. A tz-rule difference never is.
- Unit 1's two-replica test with disagreeing instant functions checks that both devices show the time.

#### D-10 · should-fix · `now`: undefined operators, floating comparisons, and the minute

- **Untimed dates.** Decision 11 defines `<`, `>` and `within` for an untimed date against `now`. Define the rest from one interval, the day `[dayStart(D), dayStart(D+1))`:
  - `D < now` ⇔ end ≤ now; `D > now` ⇔ start > now;
  - `D <= now` ⇔ start ≤ now; `D >= now` ⇔ end > now;
  - `D = now` ⇔ start ≤ now < end; `!=` is its negation.
  - Each is the negation of its opposite, so the [INV]/evaluator round trip holds.
- **Floating do times.** ADR 035 decision 2 compares a floating do time as local wall-clock text. Restate it in [FILT-22]: "`do < now` compares (`do_date`, `do_time`) with the clock's (today, HH:MM); no instant is computed in SQL".
- **The minute.** Decision 12 has the chip red "from its minute" (17:00), while decision 11 and the HTML ("turns red at the next minute") say 17:01. Write "from the minute after it" in decision 12.

#### D-11 · should-fix · Where `advanceRecurringTx` can live, and how its result reaches the toast and the agent

- `inTx` is in `tx.ts`, which `tasks.ts` imports. Calling the advance from `inTx` makes a cycle, which `.dependency-cruiser.cjs:70–73` (`no-circular`) refuses.
- `inTx(ctx, fn)` has no `Schema`.

Name the mechanism. Either:
- a step-end hook on `CoreContext` that `inTx` runs, with core's wiring registering it; or
- `inTx` moved above `tasks.ts`, and repairs, seed and `testing.ts` checked to go through it.

The result needs a channel too. The toast needs the next date, the skipped count and "the last one". [CMD-33]'s hold needs the advanced ids. `completeTasks` returns `{ completed, subtasks }`, which [AGENT-11] reads as "every id it completed" (`operations/tasks.ts:70–74`). Change `Completed` to carry `advanced: { id, next, skipped, ended }[]`, so old callers don't compile (lesson 2). The step-end function also writes `done` for an ended series, outside `setStatusesTx`, the "one rule" its comment names (`tasks.ts:126, 134–138`). Move that comment's claim to the step-end function (D-01).

#### D-12 · should-fix · Decision 26: two outcomes aren't true of the code, and the outcomes that matter most are missing

- **"Both complete the same occurrence (from schedule): the same dates, the same copy."** That is true only on the same day. Decision 23's "on or after today" makes the next date depend on the completing day: a daily task completed Tuesday on A and Thursday on B gives Wed and Thu. The skipped counts differ as well. Write: "the same copy; the later device's dates and count".
- **"Undo on A after B synced … reverts only what still holds A's values; the copy stays if B's write is the later."** `revert` compares values and ignores `updated_by` (`undo-rows.ts:34–39`, [CMD-15]). After B's identical advance, the task row holds A's values, so **A's undo moves the task back** and lowers the count. B's copy is kept only because its `completed_at` differs. State this outcome (the occurrence open again beside its copy; completing it again merges) and test it.
- **Missing:**
  - B edits the anchor date or a time while A completes. Whole groups mean either B's edit is lost or the task moves back an occurrence.
  - B sets a different rule while A completes (D-07).
  - B completes a subtask while A's reset reopens it. If B's write is later, S stays done into the new cycle and the next advance copies it as done.
  - A undoes, and B's completion arrives (D-03).
  - A deletes or edits a copy, and B's late completion arrives (D-06).
  - An older build completes while a Phase 6 build advances. Merged: done at the *next* date, with a copy. State that the series ends there, as decision 32 says.
- Q6's "nothing lost" isn't true either. Completing an occurrence again rewrites its copy's `completed_at` (and edits made to it, D-06).

#### D-13 · should-fix · "The subtasks completed in this cycle" and their completion times

No column records when a cycle began.
- **Which subtasks:** say it as "every done subtask that isn't a copy (D-02)", since the previous reset reopened all of them.
- **Their times:** decision 25 gives a copy "`completed_at` the step's time". For subtask copies, this throws away when each step was actually done. Copy each subtask's own `completed_at`.

#### D-14 · should-fix · Placing each copy "just before the live task" grows its order key every cycle

Every completion inserts between the previous copy and the same fixed neighbour, the live task. `keyBetween` then shortens the gap each time, and keys grow without bound for a daily task (about a character every few completions). Order keys are compared on every sibling read, and [TREE-05] requires them readable. **Resolution:** "a copy is appended last among its siblings" (`keyBetween(last, null)`, which stays short). Copies are done, and the Logbook sorts by `completed_at`.

#### D-15 · should-fix · Notifications: details that would come up mid-build

- **A click on a reminder for an occurrence already completed elsewhere.** The task isn't done or deleted, only moved to a later date, so decision 44's toast doesn't apply. The notification must carry its occurrence's instant. Then: "Already completed · next Wed 11 Nov".
- **Missed reminders ([UI-109]).** Decision 43's "one summary" is possible only with the fallback's timers. Under OS scheduling, macOS delivers missed ones itself, and the app never sees them. Say which scheduler each half applies to.
- **`reminder_hour` vs "09:00".** Decision 39 names an hour, while the HTML shows "09:00". Pick an hour (0–23) or HH:MM, and give its reader and its check.
- **What reminds for a recurring task.** Only the live occurrence reminds: a daily 09:00 task left undone has no reminder the next day (Todoist behaves the same). State it in [UI-105].
- **The HTML's phone task screen.** Its "⋯" menu gains only *Skip this one*. Decision 33 also puts *Remove repeat* there (its touch path, ADR 173).

#### D-16 · should-fix · A `do_time` left without its date comes back

An older build clearing `do_date` leaves `do_time` (C-04's second bullet). Decision 7's reader treats it as no time, but a writer that "keeps the time" (the picker, a rule, the advance) reads the stored `do_time` and writes it back with the new date. **Resolution:** "The time kept is the time as read (a time without its date reads as none), never the stored column."

#### D-17 · note · A recurring subtask reset with its ancestor's subtree drifts off its own rule

Decision 24 shifts a recurring subtask by the **ancestor's** delta. For example, every-Monday S under a monthly P moves by about 30 days and lands on a Wednesday. Its `repeat_done` isn't counted. State both effects, and that S's next completion realigns it ("the first occurrence after the anchor").

There is a second case. "A recurring subtask under a non-recurring parent completed with *all subtasks* advances on its own" leaves an open task under a done parent in the Logbook's branch. [TREE-11] allows that, but say it in [DATA-56].

#### D-18 · note · The anchor falls back to an inherited date

Clearing an own due date on a task whose parent has one leaves the row showing a due date (inherited) and ↻. Completing it then "completes as a plain task" with the toast "No due date to repeat from". The toast is next to a visible due date, which reads as a contradiction. Recommended toast: "No due date of its own to repeat from". Alternatively, the repeat row says "inert: set its own date".

#### D-19 · note · [TREE-11]'s question every cycle

A recurring parent with a checklist asks "Complete … and its 2 open subtasks?" at every completion, since the reset leaves every subtask open. That is reasonable: the choice decides what the copy records. Say so in [UI-104], so it isn't "fixed" mid-build.

#### D-20 · note · COUNT counts skipped occurrences

A "daily, 5 times" task completed 10 days late ends at once ("That was the last one"), having been done once. This is consistent with decision 23, but it surprises. Add one line to Q5.

#### D-21 · note · The minute refresh re-queries to recolour a chip

A shown due time passing changes only a chip's colour, which a reactive minute in ui `logic/` can redraw without a re-query. Keep the re-query for lists and counts whose filter names `now`. That is cheaper at 10,000 tasks.

#### D-22 · note · Import and the copy formula

- **Copy ids can't be checked from their own columns.** [EXP-09] checks rows "under the id the app gives it" from each row's own columns (`ids.ts:14–25`). A copy's id comes from `repeat_of` and an occurrence date the copy doesn't store as such, because its dates are editable. Say that copies are exempt, or store `repeat_date`.
- **New checks.** Add these to decision 30: `repeat_done` must be a non-negative integer, and `repeat_of` must name a task in the file or be accepted dangling.

## Questions to add or change

- **Q3 (change):** add "and `repeat_done`, a count written only with the dates, reset by a new rule: two devices may count from the same value (D-07)". Recommended: accept, with the outcome tested.
- **Q6 (change):** drop "nothing lost". A late completion rewrites the copy's `completed_at` and edits made to it (D-06, D-12).
- **Q7 (change):** settle it as `R` (C-35). Keep `⇧R` only if a test is shown to refuse.
- **Q-K (new, D-04):** a drop that completes a recurring task. Its rules go to the done copy, and the series only moves (recommended), or the drop is refused, or as drafted.
- **Q-L (new, D-05):** completing a recurring task holds the row 2 s at its old place with a checked circle in every view, the selection moving on (recommended), or it moves at once.
- **Q-M (new, D-06):** a copy deleted on purpose isn't brought back on this device (recommended). Edits to a copy racing a late completion are lost (recommended: accept and say so). Reopening a copy makes an ordinary task, with "still repeats" in the toast (recommended).
- **Q-N (new, D-08):** changing only the date of a fixed time keeps the zone it was set in (recommended), or takes this device's.
- **Q5 (extend, D-20):** with COUNT, skipped occurrences count toward it (recommended, as RFC 5545), or only completions do.

Recommendations checked and sound as written: Q-A, Q1, Q2, Q4 (with D-18's wording), Q8, Q-C, Q9, Q10, Q-B, Q-E, Q-G, Q-H, Q-J.

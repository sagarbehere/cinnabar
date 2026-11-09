# Scoped review, 2026-11-09, second (ADR 170)

Reviewed up to: `bf7f549`

**The sweep** (`perf:sweep`, ADR 186 decision 4): the author ran it alone on an idle Mac, on `bf7f549`. It **passed** in 27.3 min in both arrangements (desktop, 125 commands; phone, 128). The longest main-thread tasks were all commands excused as writing every task. The longest was *Empty trash* at scale, at 511 ms. No command is over the line, so the sweep raises no finding. The full run (`verify:commit`) on `2fdd7d6` passed every stage but `perf:browser`. Its two failures were the tests' own set-up after Today got its new section. `bf7f549` fixed them, and a rerun on an idle Mac passed: Today's first open took 131 ms in Chromium and 132 ms in WebKit, against a budget of 150.

Range: `a09da6a..bf7f549`. The product commits:
- 32cb599, e35e2c2: review notes on a5bfa30 (`minuteStart`, `nextMinuteStart`, `localDayTime`, timers stopped on unmount), and the minute tick's measurement at 10,000 tasks ([UI-100]).
- 4d50372, 931bb3a, e39cbb6, 0087342, ba97515: ADR 201, the dates as chips you choose ([PROP-13], [PROP-14], [UI-08], [UI-21]), and the dates kept on chosen lists ([PROP-28]). Decision 2 was amended with the owner, so the dates are read in rather than written.
- 4f24a10: timed first in a date sort ([UI-101], `sort-values.ts`).
- dad6576, e5399a9, a5218e7, 9b0fdb4, 2fdd7d6, bf7f549: ADR 203, "Times first" in a view sorted by hand ([VIEW-20], D115, D116), and their review passes.
- 5121eab: R-391, R-392 and R-394.

The concepts reviewed, each searched across the repo:
- **A fixed time's local day and time:** `localDayTime`, `localIsoDate`, `localTimeOfDay`, `viewedDay`, `shownDate`, `groupValueOf`, `sortReader`.
- **The minute:** `minuteStart`, `nextMinuteStart`, `minuteAfter`, `dueState`'s `overdueFrom`, `createMinute`/`useMinute`/`chipTone`, `whileShown`'s `everyMs`, and the today tick.
- **The date chips:** the catalogue's `chip.look`, `BuiltinChip.builtin`, `chipOrder`, `chipChoices`, ui's `BUILTIN_CHIPS`, `doChip`, `dueChip`, `deadlineChip` and `previewChipLine`.
- **The kept dates:**
  - `withKeptDates`, `KEPT_DATES`, `loadViews`, `loadStoredViews`, `getView`.
  - The mark: `chipDatesKey`, `markChipDatesTx`, `viewsWithChipDates`.
  - Every writer of `chip_props`: `createView`, `updateView`, `resetView`, `restoreBuiltinViews`, `seedNewAccount`, the property rename and `viewRepairPatch`.
  - Export and import of the mark rows.
- **The "At a time" section:**
  - The sort's `times`, `readSort`, `timesFirst`, `sortProblems`.
  - Layout: `timeSection`, `sectionTime`, `compareSectionTimes`, `TIME_SECTION_FIELDS` and `owned` (`__from = id`). The linger's `lingeringTimes`.
  - Rows: `buildRows`/`timeSectionRows` and `DrawnRow.timed`.
  - Moves: `drawnTimedAll`, `drawnNeighbour`, `drawnAboveAll`, `indentMoves`, the move keys' `when`, `dropTasks`.
  - Ui and app: `listDropAt`/`siblingsHere`/`afterSibling`, the drag hint, the entry row's `afterTask` and Tab, the view editor's switch, and the preview.

Read first:
- The backlog. Its one change in the range is B-123 leaving with ba97515, which names it, so nothing below is in it.
- The newest report's findings. R-391–R-394 are fixed and still hold:
  - `keptZones` reads `previewRowEdit`'s `ownTimes`.
  - One `inZone` serves the tint, the line, the time box and the pane.
  - `OpenPickerState` is a union by kind, and the throw is gone.
  - D112 is logged.
  - `WRITTEN_TIMES` and `NOT_TIMES` are read by both `dates.test.ts` and `quick-entry.test.ts`.
- The commit reviews of dad6576 through 2fdd7d6 (`.git/cinnabar/reviews/`). What they closed (F1–F5, N1–N6, D1–D6, E1) is not repeated here.

Checked and sound, not findings:
- Every writer of `chip_props` either goes through `updateView`/`createView`, which mark the view, or writes the default chips (`resetView`, the seeds). The property rename now reads `loadStoredViews`.
- Export and import carry the mark rows with the views, as setting rows whose key `codecOf` reads.
- An unknown `times` is a sort problem (`sortProblems`) that reads as manual.
- Older builds read `{ kind: 'manual', times }` as manual.
- A dragged task whose descendant shows only in the section can be offered "Nest under" that descendant. Core refuses it ("A task can’t be moved into its own subtree."), as it already does in a flat view. That is not new.

#### R-395 A fixed time's local day has two readers: groups ask `viewedDay`, while sorts, chips and the section ask `shownDate`, and each one's comment says it is the one
- **Severity:** minor (priority 1).
- **Evidence:**
  - `packages/core/src/sort-values.ts:26`: `groupValueOf` reads `viewedDay(r.group_value, r.group_at, timeZone)`. This is `viewedDay`'s only caller outside tests.
  - `packages/core/src/sort-values.ts:47` (`sortReader`'s `valuesOf`), ui's `rowChips` and `timeSection` (via the sort values) read `shownDate`, which reads `localDayTime` (`shown-date.ts:30`).
  - `packages/core/src/clock.ts:41` says of `viewedDay`: "Sorts, groups and chips ask this one function". That stopped being true with 4f24a10 and a5bfa30. `shown-date.ts:30` says "the day sorts and groups use (`viewedDay`'s)". `sort-values.ts:2` says "so a sort, a group and a chip agree".
  - The two readers differ on a stored date that isn't an ISO date but has an instant that reads: something sync or an import can store (lesson 6). `viewedDay` gives the instant's local day, so the row is grouped there. `shownDate` returns null (`shown-date.ts:22`), so the same row sorts as empty (last) and shows no chip.
  - `viewed-day.test.ts` checks only well-formed rows, by example.
- **Canonical approach:**
  - `shownDate` is the one reader of a date as shown (owners.md, "A date as shown").
  - `groupValueOf` takes `shownDate({ [field]: group_value, [at]: group_at }, field, timeZone)?.day`, keeping the stored value for a date with no instant, as now.
  - `viewedDay` goes. If it is kept, it becomes `shownDate`'s day.
  - Then the three comments are true.
  - `localIsoDate` and `localTimeOfDay` stay for instants that aren't a date's (`created_at`, status times).
- **Guard:**
  - A `sort-values.test.ts` case over the real query (`queryOutlineMarked` with a `groupField` and the same sort field). It includes a row with a malformed `due_date` and a readable `due_at`, and checks that `group_value` equals the sort value's `day`, or that both are empty.
  - Once `viewedDay` has no caller, knip removes it.
- **Status:** fixed: a date's group is `shownDate`'s day (`groupValueOf` takes the field); `viewedDay` is gone; `sort-values.test.ts` holds the two readers alike on a date that isn't one (880ff85, and its review's F2).

#### R-396 ADR 203 decision 5 says a drop beside a section row goes into that row's parent's place; [TREE-06] and the code make it a child of the row under the pointer, and no D-number records the reading
- **Severity:** minor (priority 5; CLAUDE.md rule 9). An accepted ADR and the spec describe different behaviour.
- **Evidence:**
  - `docs/adr/203-times-first-in-a-view-sorted-by-hand.md:17`: "a drop beside a row of the section is a drop “inside” that row's parent's place, never between them". That makes the dropped task a sibling of the section task, under the section task's parent.
  - `docs/spec/hierarchy.md:21` ([TREE-06]): "a drop beside a row of that section is a drop into it". The code does that: `packages/ui/src/logic/drag.ts:99-105` returns `{ targetId: hovered, placement: 'inside', parentId: hovered }`. `drag.test.ts`'s "between two section rows" case expects the dropped task under `standup`, the section task.
  - The two readings give different trees. Drop "Call" between the 09:30 and 12:00 rows: the ADR's words make Call a sibling of the 09:30 task, while the code makes it the 09:30 task's subtask.
  - The delegated decisions log (D112–D116) and the commit reviews of a5218e7 and 9b0fdb4 don't mention it.
- **Canonical approach:** ask the owner which one is meant.
  - If it is the code's reading, the most likely since it is [TREE-06]'s "child of" in a sorted view, log a D-number and amend decision 5's words with it.
  - If it is the ADR's, `siblingsHere`'s "by time" branch targets the hovered row's parent. Both `dropTasks` and the drag hint follow `ListDrop`.
- **Guard:** the reviewer item already in `docs/reviews/commit-review.md` (a spec change that departs from an accepted ADR cites its decision).
- **Status:** fixed: ADR 203 decision 5 says a drop on or beside a section row makes the task a child of the row under the pointer, as [TREE-06] and the code do: D118.

#### R-397 ADR 203's "Where this lives" names functions and files the build didn't use, and the owner map's row omits the section's ui and app halves
- **Severity:** minor (priority 4: comments and docs that no longer describe the code).
- **Evidence:**
  - `docs/adr/203-times-first-in-a-view-sorted-by-hand.md:29` names:
    - "`ordersByHand` asked per task". It isn't: `ordersByHand` is per view, and a section task is told apart by `drawnTimedAll` (`packages/core/src/drawn.ts:12`).
    - "the section, `timedFirst`". No such function exists; it is `timeSection` (`display.ts:149`) with `sectionTime`/`compareSectionTimes` (`time-section.ts`).
    - "`packages/core/src/tasks.ts`" for the move keys and the drop placement. They are in `drawn.ts`, `indent-moves.ts`, `operations/tasks.ts:119` (`dropTasks`) and `commands/tasks.ts:147`.
    - "`apps/app/src/drag.ts`". The drop rule is ui's `packages/ui/src/logic/drag.ts` (`siblingsHere`, `afterSibling`); the app's file only passes `ids` and words the hint.
    - It doesn't name `time-section.ts` at all.
  - `docs/owners.md`'s "At a time" row names `time-section.ts`, `sorting.ts`, `drawn.ts`, `display.ts` and ui `rows.ts`. It leaves out the drop's half in ui `drag.ts` (`siblingsHere`) and the entry row's section rules in `apps/app/src/state/entry.ts:77-82, 149`. Its guard column names `time-section.test.ts` only, though `drag.test.ts` and `entry.test.ts` hold the section's other rules.
  - `docs:check`'s path rule can't see this, because `packages/core/src/tasks.ts` exists.
- **Canonical approach:**
  - Rewrite the ADR's "Where this lives" with what was built. Allowed: it is a pointer, not a decision.
  - Add `siblingsHere`/`listDropAt` (ui `logic/drag.ts`) and `entry.ts`'s `afterTask` to the owners row, with `drag.test.ts` and `entry.test.ts` as its guards.
- **Guard:** a reviewer item, since no check can see a name that exists but is the wrong one. The commit review's "ADR and owners map name what was built" question covers it.
- **Status:** fixed: ADR 203's "Where this lives" names what was built; the owner map's row names the drop line, the entry row and their tests.

#### R-398 "This task is drawn in the section" is decided four ways: core's `drawnTimedAll` (first row), ui's drag (any row) and two inline checks in the entry row, one through a cast the type doesn't need
- **Severity:** minor (priorities 1 and 3). The forms agree today only because the section is drawn first.
- **Evidence:**
  - `packages/core/src/drawn.ts:12` `drawnTimedAll`: a task whose *first* drawn row is `timed`. The move keys' `when` (`commands/tasks.ts:147`), `indentMoves` (`indent-moves.ts:28`) and `dropTasks` (`operations/tasks.ts:126-127`) read it.
  - `packages/ui/src/logic/drag.ts:87`: `rows.some((r) => timedRow(r) && r.kind === 'task' && o.ids.has(r.id))`, meaning *any* row of a dragged id is timed. The `r.kind === 'task'` repeats what `timedRow` already checked.
  - `dropTasks`' comment (`operations/tasks.ts:123-125`) and `siblingsHere`'s (`drag.ts:82`) each call this "the one rule", but the dragged-task half is written in both layers.
  - `apps/app/src/state/entry.ts:79`: `(rows[drawnAt] as { timed?: true }).timed`. `ListRow`'s task arm already has `timed?: true` (`packages/ui/src/logic/rows.ts:14`), so the cast only works around the lost narrowing of an index access. `entry.ts:149` reads `r.timed` directly.
  - `ListRow` is a `DrawnRow` (core's `drawn.ts:3`: "The app's rows are these as they are"), and ui may import core. So ui can call `drawnTimedAll(rows)`.
- **Canonical approach:**
  - Core's `drawnTimedAll` is the one answer to "is this task a section task". `siblingsHere` takes `drawnTimedAll(rows)` (or is handed it) and checks `ids` against it. Then the dragged half of the drop rule is the same function in ui and in core's write.
  - `timedRow` stays for "is this row a section row" (the gap's neighbours), which is a different question.
  - `entry.ts:79` binds the row (`const r = rows[drawnAt]`) and narrows it, with no cast.
- **Guard:** the reuse itself, plus a `drag.test.ts` case that reads `drawnTimedAll` on the same rows. Lesson 3's jscpd can't see a one-line predicate.
- **Status:** fixed: core's `drawnTimedAll` is the one answer; ui's drop line asks it; the entry row narrows without a cast.

#### R-399 A date's day and time as shown has four shapes, and the section reads its sort values through a cast
- **Severity:** minor (priority 4: one concept, several types; a cast where a type could say it).
- **Evidence:**
  - `packages/core/src/shown-date.ts:8` `ShownDate` (`day`, `time`, `elsewhere`).
  - `packages/core/src/sort-values.ts:10` `DaySortValue` (`day`, `time`), not exported.
  - `packages/core/src/time-section.ts:7` `type Shown = { day: IsoDate; time: string | null } | null | undefined`.
  - `packages/core/src/overdue.ts:18` `dueState(due: { day: string; time: string | null }, …)`.
  - `packages/core/src/display.ts:162`: `m.sort_values?.[i] as Parameters<typeof sectionTime>[0]`. `SortValue` is `SqlValue | DaySortValue`, so nothing says a date field's value is a day. A change to `sortReader`'s values for a date would still compile there.
- **Canonical approach:**
  - One exported `DayTime = Pick<ShownDate, 'day' | 'time'>` in `shown-date.ts`.
  - `DaySortValue` is it, and `sectionTime` and `dueState` take it.
  - `sort-values.ts` exports its `isDay` guard (or a `dayValueOf(values, i): DayTime | null`), so `timeSection` narrows instead of casting.
- **Guard:** the types. With the cast gone, `timeSection` fails to compile if the date sort value changes shape.
- **Status:** fixed: one `DayTime` (`shown-date.ts`) for a sort value, the section, `ShownDate` and `dueState`; `isDay` guards the section's read.

#### R-400 A collapsed parent's subtask at a time today still shows in the "At a time" section; [VIEW-20] doesn't say so, and no test pins it
- **Severity:** minor (priority 5: the code does something the spec doesn't describe).
- **Evidence:**
  - `packages/ui/src/logic/rows.ts:60-64`: `buildRows` takes the section's items out and draws them with `timeSectionRows`, which never reads `o.collapsed`. Only `treeRows` hides what is below a collapsed row (`rows.ts:87-101`).
  - So a subtask at 10:00 under a collapsed parent is hidden in the tree but listed in the section, with the parent's "↳" hint.
  - [VIEW-20] (`docs/spec/views.md:20`) and ADR 203 decision 3 say each such task is shown "once, flat", but say nothing about collapse. Collapsing (`→ ←`, [CMD-55]) hides a task's subtasks everywhere else in the list.
  - `time-section.test.ts`, `rows.test.ts` and `times-first.spec.ts` have no collapsed case.
- **Canonical approach:**
  - The reading the code gives is probably the one wanted: an appointment is not hidden by folding its project. Confirm it with the owner, or under the delegation with a D-number.
  - Add one clause to [VIEW-20] ("collapsing a parent doesn't hide its tasks in the section").
  - If the owner wants the other reading, `timeSectionRows` skips a task with a collapsed ancestor, using `breadcrumbIds` against `o.collapsed`.
- **Guard:** a `rows.test.ts` case naming [VIEW-20]: a section item under a collapsed ancestor, and the rows it gives.
- **Status:** fixed: D117: a collapsed parent doesn't hide its timed subtask from the section; [VIEW-20] says so; `rows.test.ts`.

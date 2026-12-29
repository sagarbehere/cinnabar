# Design review: ADR 266, a drop into a date group sets that day

Reviewed against the code at 3adbe961 (read only). Paths are relative to the repo root.

## Blocker

**B1. A date group is the day the date is *shown* on, not the stored date, so "set the date to the group's day" and "already in the group" are both wrong for a timed due date or deadline.**
- Evidence: `groupReader` keys a date row by `shownDate(...).day` (packages/core/src/sort-values.ts:54-66). `shownDate` puts a fixed time on its instant's *local* day (packages/core/src/shown-date.ts:55-60). `editedGroup` keeps the stored time and zone when only the date changes (packages/core/src/date-group.ts:146-151). `decide` compares the stored own value with the group key (packages/core/src/group-drop.ts:108-110, fed by `ownValueOf`, own-values.ts:59-62).
- Case: in Stockholm, a task is due 31 Dec at 18:00 New York time. It is shown in, and grouped under, Fri 1 Jan (00:00 local). Two things go wrong:
  - Dropped into Fri 1 Jan: `decide` compares "2026-12-31" with "2027-01-01", so it writes due 1 Jan 18:00 NY, which shows as **Sat 2 Jan**. The task leaves the group it is already in.
  - Dropped into Thu 31 Dec: it writes 31 Dec, which is no change. The task stays under Fri, and the toast says "Due date → Thu 31 Dec".
- The same mismatch hits `groupValueAfter` (the hint), the toast's day, and an inherited timed group passed down by a new parent.
- Fix to the ADR text. Replace decision 3's first clause with: "A task's day is its date as shown ([DATA-48], the day `groupReader` groups by). A drop moves a task's own date of the field by the days between the day it shows on (as the move leaves it) and the group's day, keeping its time and zone ([DATA-46]), so it shows on that day. A task without an own date takes the group's day as a date alone. Whether a task is already in the group is judged by its shown day, as the list judges it."
- Add a core test with a due time in another zone across midnight.

## Should-fix

**S1. The contract change is not stated, and the "What exists" paragraph overstates reuse.**
- `GroupDrop` is property-shaped: `property: PropertyDef`, and the write goes through `setPropertyValuesTx` (group-drop.ts:17-21, 128-129).
- `EntryGroupValue` is `{ key: PropKey; option }`. `withGroupOption` writes into `props` (group-drop.ts:132-167; new-task-in-view.ts:211), but a new task's dates travel in `dates` (new-task-in-view.ts:200-207).
- `sayingStep`'s `held` and `choiceGroupName` are choice-only (commands/tasks.ts:331-336).
- Fix: add a "Where this lives" section, as ADR 212 has, covering:
  - `GroupDrop` becomes a union (`{ kind: 'property', … } | { kind: 'date', field: DateField, day: IsoDate | null }`), so old callers don't compile (CLAUDE.md rule 3).
  - `groupDropOf` accepts a date grouping and checks `isIsoDate(group)`.
  - `writeGroupValue` writes a date through `updateTasksTx`.
  - The entry row's value applies to `dates`, not `props`.
  - The app's `headingDrops` (apps/app/src/drag.ts:126-130) widens to "grouped by a field". `emptyHeadingsOf` stays choice-only.
  - The spec lines that change: [TREE-06], [VIEW-18], [CMD-29], and [UI-68] for the summary line.

**S2. "Today when grouped" is wrong (decision 2).**
- Today is grouped by top-level task, sorted by hand with times first (packages/core/src/views.ts:100-105). Upcoming is the only built-in view grouped by a date (views.ts:110-114).
- Fix: "a view grouped by a date and sorted by fields (Upcoming, or one's own)".

**S3. Decision 7 misses three interactions on a new task.**
- (a) **A time typed alone.** "call Bob 5pm" typed in the Fri group: [DATA-47] dates a lone time today (date-group.ts:147), so the task lands in Today. Fix: "a time typed alone takes the group's day as its date".
- (b) **A repeat typed.** "every Mon" typed in the Fri group: [DATA-53] moves the anchor to its first occurrence, which is another group. Fix: say the typed repeat's first occurrence wins, and that the summary line shows it.
- (c) **"No value" with a view rule that gives a date.** Say a view grouped by do date whose rule gives a date (Today-like). A task made under "No value" takes the rule's day and lands in another group. That is exactly the surprise decision 7 says it removes. Fix: either "under 'No value' the group's none wins over the rule's date where the view's filter still holds the task ([DATA-63]'s one check), else the rule's day, and the summary line says it", or say plainly that it lands in the rule's day.
- Also state that a do date from the group processes the task ([DATA-63]: created processed).

**S4. The "No value" toast for an inherited date is undesigned.**
- Decision 4 says "the toast says so", but the current unchanged words are "Already in No value: nothing changed." (commands/tasks.ts:331-336). For a task that still inherits a due date, that statement is false.
- Fix: give the words, e.g. "Due date is passed down from “Plan trip”: nothing changed." The choice drop has the same gap, so fix both in one unit (rule 3).

**S5. The consequences for repeating tasks are not stated.**
- The ADR's "as D moves it, nothing more" is accurate: `task.setDoDate` → `updateSelection` → `updateTasks` → `updateTasksTx` → `editedGroups` (commands/tasks.ts:216-230; commands/selection-update.ts:8-12; core/src/tasks.ts:243-262). No series logic runs; only the anchor's date moves.
- But the visible results should be in Consequences:
  - [DATA-54]: the next occurrence is the first after the *new* anchor date. "Every Fri" dragged to Thu and completed on Thu comes back on the Friday it was dragged off.
  - The series' other own dates don't move.
  - Dropped under "No value" on the anchor's field, the anchor date is cleared and the repeat goes inert ([DATA-53]), as D's Clear does. Say whether that is wanted, or refuse it with words.

**S6. A date drop is a decision ([DATA-63]).**
- `updateTasksTx` records the do date change (`tx.decide`, core/src/tasks.ts:259-260), so a do-date drop clears an Inbox task's `inbox`. A choice drop never did.
- [DATA-63]'s "what a view asks for" check covers a drop onto a view and a new task, not a list drop.
- Fix: say the drop processes the task, and decide whether the view check applies to a list drop in a view whose filter needs `inbox`.

**S7. Dragging several days' tasks at once nests them instead of moving them.**
- `otherGroupAt` returns nothing when *any* dragged task is drawn in the hovered group (packages/ui/src/logic/drag.ts:197-198).
- Case: select one task from Thu and one from Fri, drop on a Thu row in Upcoming. Both are nested under that row, the accident B-176 removed.
- With dates, selecting across days is the common multi-select.
- Fix: decide "another group" by all the dragged tasks (any task not drawn in that group), and fix it for choices too, in the same unit.

**S8. The sync section should name the expected outcomes.**
- Each device writes the whole date group (§4 rule 6, `dateGroup`, date-group.ts:28-37), so the later group wins whole.
- The test must assert:
  - a drop on A against a time edit on B gives one device's whole group (date, time, zone, instant), never a mix, and the instant fits;
  - two drops to different days: the later wins;
  - a drop against a completion of the same series ([DATA-59]: later group wins, the task one occurrence back or the drop lost; the done copy stays).
- Name `dropTasks` and `task.dropOnGroup`'s date path in `tests/sync/operations.test.ts`.

## Notes

- **N1. A task leaving the view is already handled.** `task.dropOnGroup` and `task.dropOnTask` are `lingers: true` (commands/tasks.ts:326, 347; [CMD-33]). A task that no longer matches stays briefly and goes, with the toast. Upcoming can't hit this (`do > today`, and only drawn days take a drop), but a view of one's own can (e.g. `(do = today & #work) | …`). Say so in Consequences.
- **N2. Wording.**
  - Chips say "Do Thu" or "Do Tomorrow" (ui/src/logic/format.ts:203-209). Toasts say `formatDayDate`'s "Thu 31 Dec" (commands/change-words.ts:16-17). Write "as a toast says a date", not "as a chip says it".
  - The heading's title, used by the hint, is "Thu 31 Dec · Tomorrow" (`formatGroupDate`, format.ts:198-201, a ui helper). "Already in …" is built in core, so it can't use that helper: name a core day name (`formatDayDate`) and accept the missing " · Tomorrow", or move the word.
- **N3. The "At a set time" section ([VIEW-20]).**
  - Its rows have no group (rows.ts `groupOfKey`), and Upcoming, sorted by fields, has no section.
  - In a view sorted by hand, grouped by a date, with times first, a section task dropped among a day's rows is 'by time' (ui drag.ts:110-113). So it nests under the hovered row *and* takes the day.
  - State it, or make a section task's drop into another day's rows set the day alone.
- **N4. A dimmed context parent ([FILT-14]) dragged to another day** takes the day as its own (it had none) and starts matching the view. Its subtasks keep their days. Say it.
- **N5. A dragged parent's subtasks with their own dates stay where they are** (D doesn't shift them either). "Move this project to Thursday" won't move its steps. Say it in Consequences.
- **N6. Held rows ([CMD-61]) are covered.** `overAt` refuses held rows (apps/app/src/drag.ts:146-151) once `headingDrops` covers dates. Done tasks and done copies take a date as D gives one. Nothing new.
- **N7.** "Amends ADR 074": which decision is amended isn't named.

## Factual claims checked

| Claim | Verdict |
|---|---|
| Upcoming is sorted by a field, so a drag only nests | True (views.ts:80, 113; ui drag.ts:225-236) |
| Date groups keyed `YYYY-MM-DD`, '' for "No value" | True, but the key is the *shown* day (B1) |
| `ListDrop.group` reports the group | True (ui drag.ts:152-154) |
| `groupDropOf` and `headingDrops` answer only for a choice | True (grouping.ts:106-109; app drag.ts:126-130) |
| D's write is `updateTasks`, keeping time and zone | True (commands/tasks.ts:216-230; date-group.ts:146-151) |
| The drop writes "as D does" | True for the columns; not for the day chosen (B1) or [DATA-63] (S6) |
| Due date and deadline inherit by default, do date doesn't | True ([DATA-31]) |
| `entryGroupOption` exists for reuse | Choice-only, and writes `props` (S1) |
| "Today when grouped" | Wrong (S2) |
| "the toast says so" (decision 4) | No such words exist (S4) |

## User journeys (move "Send invoice" from Fri 1 Jan to Thu 31 Dec)

| Path | Now | After |
|---|---|---|
| Mac, mouse | Click the row, open the do-date chip or the pane's date row, pick 31 Dec: about 3-4 clicks. A drag nests it by accident. | Drag onto the Thu heading or a Thu row: 1 gesture, with Undo. Only days already shown. |
| Mac, keyboard | `D`, type "thu", Enter: 3 steps | Unchanged |
| Phone | Tap the row, open the date, pick the day: 3 taps | Long press, drag to Thu (scrolling if far), release: 1 gesture. Only shown days. |
| Several tasks from different days | `D` on the selection: 3 steps | Heading drop: 1 gesture. A row drop in a group one of them is in nests them (S7). |

## Does "a date group is a group like a choice's" hold?

Mostly, but dates differ in six ways the ADR should state:
1. The group is the shown day, not the stored value (B1).
2. A date carries a time and zone, and for a series an anchor (S5).
3. Setting a do date is a decision that processes the Inbox (S6).
4. Days are endless, so there are no empty groups (stated).
5. "No value" often conflicts with a view's date filter or rule (S3c, N1).
6. Inheritance passes the whole group, time included (B1's inherited case).

Add these as a short "Where dates differ" paragraph after the principle.

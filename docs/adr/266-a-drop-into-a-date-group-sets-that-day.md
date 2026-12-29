# 266. A drop into a date group sets that day

- Status: **accepted (by owner, 2026-12-29, in conversation)**: "Yes", to the design as written after its review, with its two marked choices (a typed repeat wins over the group's day; a "No value" drop on a repeat's anchor allowed). Asked by the owner ("Do it now", asking that a task dragged from Upcoming's Fri 1 Jan group to its Thu 31 Dec group take that day; reviewed independently the same day, `docs/reviews/2026-12-29-adr-266-design-review.md`)
- Date: 2026-12-29
- Amends: ADR 212 (decision 4's last sentence, "Date groups are unchanged by this ADR"; decision 5; the amendment's point (c)), ADR 074 (decision 1: a view grouped by a built-in date now takes a drop that sets the day)
- Relates to: [VIEW-18], [TREE-06], [CMD-29], [DATA-31], [DATA-46], [DATA-47], [DATA-53], [DATA-54], [DATA-63], [PROP-17], [DROP-09], [DROP-10], [DROP-11], [UI-26], [UI-68], ADR 173, ADR 229

## Context

The owner, 2026-12-29, in Upcoming (grouped by do date, sorted by do date): dragging "Send invoice to Aaron" from the Fri 1 Jan group to the Thu 31 Dec group does nothing useful. Upcoming is sorted by a field, so a drag there can only nest a task ([TREE-06]); nothing gives it the day it was dropped on.

ADR 212 made a drop into a choice property's group set that value (decision 4), with the owner's two choices for a view sorted by fields: a drop on a group's heading sets the value alone, and (B-176, its point 13) so does a drop on another group's row, where it would otherwise nest. A new task made in a group takes the group's value (decision 5). It left date groups out on purpose ("whether they should follow is its own question, if wanted"). This is that question. Upcoming is the only built-in view grouped by a date; a person's own view may be grouped by do date, due date or deadline.

What exists: the layout groups a task by the **day its date is shown on** (`groupReader`, `shownDate().day`: a do date is floating, so its stored day; a due date or deadline with a fixed time is shown on its instant's day here, [DATA-48]); each date group's key is that day (`YYYY-MM-DD`, '' for "No value"); the list's drop reports the group it lands in (`ListDrop.group`); core decides a group drop (`group-drop.ts`: `groupDropOf`, `intoGroup`, `writeGroupValue`, `entryGroupOption`, `withGroupOption`) and the commands `task.dropOnGroup` and `task.dropOnTask` carry it; but `groupDropOf` and the app's `headingDrops` answer only for a choice property, so a date group's drop falls through to [TREE-06]. The `D` picker sets a date through `updateTasks` (`updateTasksTx`, `editedGroups`), which keeps a task's time and zone when only the date changes ([DATA-46]) and records a do date as a decision ([DATA-63]: it takes a task out of the Inbox). Do date, due date and deadline inherit as any property does when marked so ([DATA-31], [PROP-17]; by default due date and deadline do, do date doesn't).

## Decision

**The principle.** A date group is a group like a choice property's: what ADR 212 and its amendment say a drop into a group, and a new task made in one, does, a date group does too, the group's day standing for the option. Only where dates differ is decided here (below, "Where dates differ").

1. **A drop into another date group puts the dropped tasks on that group's day**, by ADR 212 decision 4's rule: decided from the day each task will be shown on after the move (its own date, else what its new parent passes down when the field is inherited, [PROP-17]); only a task that wouldn't then be in the group is written; several tasks each are ([DROP-11]); one step with the move, undone in one ([DROP-10]); a task already in the group is left alone, judged by the day it is shown on.
2. **Where it lands, as for a choice group.** Sorted by fields (Upcoming): a drop on a date group's heading, or on a row of another date group, sets the day alone; the task keeps its parent and the sort places it. Sorted by hand: a drop between a group's rows sets the day and places the task where it was dropped. **"Another group" is judged by all the dragged tasks** (a group is theirs only when every one of them is drawn in it), so tasks picked from Thu and Fri and dropped on a Thu row move to Thu rather than nesting under that row; this fixes choice groups too (today one dragged task in the group is enough to nest them all).
3. **The day is written as the `D` picker writes a date** (`updateTasks`): a task with its own date of the grouped field is **moved by the days between the day it is shown on and the group's day**, its time of day and zone kept ([DATA-46]), so it lands in the group it was dropped in even when its fixed time is shown on another day here; a task with none of its own (an inherited one, or none) gets the group's day as its own date, with no time. Like `D`, a do date set this way processes the task ([DATA-63]: it leaves the Inbox), and a drop that takes a task out of the view lets it linger and leave, as any drop does ([CMD-33]).
4. **"No value" clears.** Dropped under "No value" (no do date, say), a task's own date of that field is cleared when that leaves it none, as for a choice, and as `D`'s *Clear* does: on a repeating task's anchor field this leaves the repeat inert ([DATA-53]), as *Clear* does. One that would still inherit a date (a due date from its parent) is left alone, and the toast says why (decision 6).
5. **Only days already shown take a drop.** Date groups keep hiding empty days while dragging (ADR 212's amendment (a): days are endless). To move a task to a day no task holds, `D` picks any day. A past day's group (Yesterday, an overdue day) takes a drop, as `D` takes a past date.
6. **The words**, by [UI-72] and ADR 229, as for a choice, the day as a toast writes it: "Do date → Thu 31 Dec · Undo", "Due date cleared"; a drop that changes nothing, "Already in Thu 31 Dec: nothing changed."; a "No value" drop that clears nothing because the date is passed down, "Due date comes from “Plan trip”: nothing changed." (and for a choice, "Priority comes from “Plan trip”: nothing changed.", replacing today's "Already in No value", which is wrong for it); the drag's hint "Move into Thu 31 Dec", then "only its date changes; the sort places it" (sorted by fields), or the date the task will hold (sorted by hand).
7. **A new task made in a date group takes that day** (ADR 212 decision 5 for dates): the entry row opened inside a date group (`N` on a task there, `⇧Enter` after one) makes a task whose own date of the grouped field is the group's day, over a view's add rule for that field, unless a date of that field is typed with its title, or it would inherit that day from its parent. A time typed alone ("call Bob 5pm") takes the group's day as its date, not today ([DATA-47]'s rule for a lone time, with the group's day in place of today). A repeat typed with it ("every Mon") puts the task on the repeat's first occurrence ([DATA-53]), which may be another group: what is typed wins. Made under "No value", it takes no date from the group, and a view's rule for that field still applies, as for a choice. The summary line says the day it will take before Enter ([UI-68]). A do date from the group processes the task ([DATA-63]).
8. **Every path.** On the phone a long press lifts a row ([UI-26]) and drops the same way. The keyboard's way to the same change is `D` (and the due date's and deadline's pickers), which exists (ADR 173). The agent moves tasks by parent, not by group, and is unchanged.

## Where dates differ

- **The day shown, not the date stored** (decisions 1 and 3): a fixed time is shown on its instant's day here, so a drop moves the date by days rather than writing the group's day over it.
- **Time and zone** stay with the date (decision 3).
- **A repeating task**: only its anchor's date moves, as with `D`. "Every Fri" dropped on Thu and completed on Thu comes back on the Friday it was moved off ([DATA-54]: the next occurrence after the anchor); its other own dates don't move.
- **The Inbox**: a do date processes a task ([DATA-63]); a choice never did.
- **Endless days**: no empty groups while dragging (decision 5).
- **"No value" and the view's rules**: a view grouped by a date often filters or adds by that date, so a task cleared there, or made there, may leave or land elsewhere (decisions 3, 7); it lingers and leaves as any drop does.

## Where this lives

- **Core** (`group-drop.ts`): `GroupDrop` becomes a union, a property's `{ kind: 'property', property, value }` or a date's `{ kind: 'date', field, day, inherited }`, so every caller is made to handle both (lesson 2); `groupDropOf` answers a date grouping; `intoGroup` decides by the day shown (`shownDate`), ancestors first as now; `writeGroupValue` writes a date by `updateTasksTx`, moving each task's own date by days, else setting the day; `entryGroupOption` and `withGroupOption` give a new task its date through the plan's dates (`plannedTask`, `planNewTask`), not its property values. The toast's words (`groupDropText`) and the "already" and "passed down" words, in core.
- **ui** (`logic/drag.ts`): `otherGroupAt` judges by every dragged task (decision 2).
- **The app** (`drag.ts`): `headingDrops` answers a date grouping too; `emptyHeadingsOf` stays a choice's only (decision 5); `valueHint` words a date.
- **Spec**: [VIEW-18] (a date group's drop and new task), [TREE-06] (its drop rule, "another group" by all dragged tasks), [CMD-29] (a new task in a date group), [UI-72] (the words).
- **Tests**: a unit test per decision at core and ui; an end-to-end test of the owner's case (Upcoming, Fri → Thu, by heading and by row, Undo); a two-replica test (below).

## Sync impact

Nothing new in kind: the drop writes the grouped field's date group through `updateTasksTx`, the `D` picker's write, every column of the group together (§4 rules 1 and 6). The step that joins it to a move is ADR 212's (`dropTasks`, `task.dropOnGroup`). The two-replica tests (§4 rule 10) and what they expect: a task dropped into a day on one device while the other edits its title keeps both; while the other sets its time, the later write wins the whole date group, never one device's date with the other's time; dropped into different days on two devices, the later drop's day wins; a series dropped on one device while the other completes its occurrence follows [DATA-59] as a `D` edit against a completion does.

## Consequences

- The Fri → Thu drag in Upcoming works as the owner tried it, with Undo: one drag on a Mac or by a long press on the phone, where it took three or four steps through `D`.
- A drop on another day's row in a view sorted by fields no longer nests the task under that row (as B-176 made it for choices). Nesting stays possible in a view sorted by hand, by `Tab` and *Move to…*, and in any view not grouped.
- A task can't be dropped on a day no task holds yet (decision 5); `D` covers it.
- Choice groups gain decision 2's "by all the dragged tasks" and decision 6's "comes from" words.

## Not chosen

- **Writing the group's day over the stored date**: wrong for a fixed time shown on another day (the review's B1).
- **Empty days drawn while dragging** (a week ahead, say): which days, and how many, has no good answer; `D` already picks any day.
- **Setting the date only in Upcoming**: one rule for every view grouped by a date, as for every view grouped by a choice.
- **Leaving decision 7 out**: a task made in a date group would land in another (the view's add rule's day), the surprise ADR 212 decision 5 removed for choices.
- **Refusing a "No value" drop on a repeat's anchor**: `D`'s *Clear* allows it, and the repeat goes inert visibly; one rule.

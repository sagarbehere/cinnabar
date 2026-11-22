# 203. Times first in a view sorted by hand

- Status: **accepted (by owner, 2026-11-09, in conversation)**: "I accept all as proposed. Let's proceed. Let's make sure that the time section can be sorted either asc or desc" (the three choices as recommended: a section of its own, do and due times, a switch per view; the section's direction added by the owner). Amended 2026-11-22 (by owner, in conversation): the section is headed "At a set time", the rest below it "Any time", and the "↳" sits between the checkbox and the title (see the amendment below).
- Date: 2026-11-09
- Builds on: ADR 200 (times of day; decision 14's "timed first" in date sorts, [UI-101]), [VIEW-11] (a view's sort), [TREE-06] and [CMD-09] (moves among siblings in a view sorted by hand)

## Context

Today is sorted by hand and grouped by top-level task, so [UI-101]'s "timed before untimed" (which orders a view sorted by a date) doesn't apply there; the owner asked that tasks with a time today come first in Today. A view sorted by hand shows the tree's own order (`order_key` among siblings), shared by every view sorted by hand: putting timed tasks first by moving them would move them in Anytime and every branch view too, and keeping a person's rearrangement of them in Today alone would need an order of Today's own (a new synced store of positions per view; not this decision). So the order is worked out as the list is read, and nothing is stored but the switch.

## Decision

1. **A switch on a view sorted by hand: "Times first"**, earliest first or latest first. It is part of the view's sort, `{ kind: 'manual', times: 'asc' | 'desc' }` (absent: off), so it is the sort's whole value (ADR 084 decision 2) and a sort this version can't read reads as manual, as before. The view editor shows it under the sort when the sort is *Manual*: a checkbox "Times first" and, when ticked, *Earliest first* or *Latest first*. New views have it off; the built-in Today seed has it on, earliest first. A field sort has no such switch (it already puts times first within a day, [UI-101]).
2. **Which tasks are at a time:** an open task the view matches whose do date or due date, as shown ([DATA-48]: a due time on its instant's local day, a do time as stored), is today and has a time. Its time there is the earlier of the two. A deadline's time doesn't count: a deadline is a limit, not an appointment.
3. **Where they show:** first, in a section of their own headed "At a time" ("At a set time" since the amendment of 2026-11-22, with the rest headed "Any time"), before the view's other rows (and before its groups by top-level task), by their time in the switch's direction, equal times in the tree's order. Each such task is shown there once, flat, with a muted line naming its parent ([FILT-15]'s "↳"), and not again among the rows below; a subtask of it that matches without a time of its own is shown below as usual, under its parent shown dimmed as context. A time that has passed keeps its place; its due chip turns red as [UI-99] says.
4. **Everything else is as before:** the other rows keep the tree's order and the view's grouping, and move as they do now.
5. **Moving a task at a time:** its time decides its place, so it moves only by its parent, as a task does in a sorted view ([TREE-06]): ⌥↑ ⌥↓ ([CMD-09]) aren't offered for it, a drag of it changes only its parent, and a drop on a row of the section or beside one makes the dropped task a child of the row under the pointer, as a drop in a sorted view does ([TREE-06]; D118, the reading chosen under the owner's delegation, R-396), never a sibling between section rows. To move it in the section, change its time. Its stored order is untouched, so with its time removed it is back where it was among its siblings.
6. **Nothing new is stored but the switch.** The section is worked out each time the list is laid out (core's `displayOutline`), from the same values a date sort reads (`sortReader`), so devices can't disagree about it and it writes nothing.
7. **The time on its row** shows as the chips the view shows do: a due time on the due chip; a do time only if the view shows Do date's chip (ADR 201). No chip setting is overridden.

## Amendment (2026-11-22): the headings' words, and a heading for the rest

**Accepted (by owner, 2026-11-22, in conversation)**: the owner saw three tasks with only a date sitting under "At a time" in Today, and decided:
1. The section's heading reads **"At a set time"**.
2. The rest of the view below it gets a heading of its own, **"Any time"**, so untimed tasks no longer read as part of the section; in Today the view's title supplies "today" (a first thought, "Any time today" when every task there is dated by today, was dropped the same day for the plain words). It is drawn only while the section is and the rest has rows, worked out as the list is laid out (nothing written), as the section is; its words live with the section's (`packages/ui/src/logic/rows.ts`).
3. The "↳" of a row with a parent ([FILT-15]) sits between its checkbox and its title, so the checkboxes line up down the list.

## Consequences

- A task in the section shows there even under a collapsed parent (D117): collapse folds the tree, not the times.
- Only a task's own do and due times count, not ones it inherits (D116): a parent due at 17:00 is listed there once, its subtasks below it as context.
- An account made before this keeps its Today as stored (sorted by hand, without the switch): the switch is turned on in Today's editor, or by *Reset view to default* (D115).
- Phone and desktop alike; the agent, which has no list, works in the stored order (`ordersByHand` without a view).

## Where this lives

`packages/core/src/sorting.ts` (the sort's `times`, `timesFirst`); `packages/core/src/time-section.ts` (`sectionTime`, `compareSectionTimes`); `packages/core/src/display.ts` (the section's layout, `timeSection`); `packages/core/src/drawn.ts` (`drawnTimedAll`: a section row bounds the drawn-row moves); `packages/core/src/indent-moves.ts` and `operations/tasks.ts` (Indent and a drop of a section task); `packages/core/src/views.ts` (Today's seed); `packages/ui/src/logic/rows.ts` (the heading and the section's rows); `packages/ui/src/logic/drag.ts` (the drop line beside the section, `siblingsHere`); `apps/app/src/state/entry.ts` (the entry row after a section task); `apps/app/src/state/linger.ts` (a leaving task keeps its time); the view editor's Layout section (R-397).

## Sync impact

None beyond a view's sort, an approved whole value (ADR 084 decision 2) that may now hold `times`. An older build reads `{ kind: 'manual', times: … }` as manual (its reader takes `kind` and ignores the rest), so it shows the view by hand without the section, and a save there writes the sort without `times`: covered by ADR 200's deploy rule.

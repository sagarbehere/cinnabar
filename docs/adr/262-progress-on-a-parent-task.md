# 262. Progress on a parent task: how much of the work below it is done

- Status: **accepted (by owner, 2026-12-18 and 2026-12-19, in conversation: "I agree with principles 1-4"; "The renders showing x/y and progress bar look good. Let's go with that")**
- Date: 2026-12-18
- Amends: — (extends [UI-10]'s open-subtasks chip; nothing stored)

## Context

B-266 (the owner, 2026-12-15): the biggest gap in using the task tree as Area → Vision → Goal → Project is seeing how far a parent's work has got. Today a parent shows [UI-10]'s chip, how many tasks below it are open, at every level. The owner chose it for 0.12.0 (2026-12-18), with a question: whether a setting chooses between today's count and progress, defaulting to today's.

Rendered (2026-12-18, the app in WebKit, light and dark, the Mac and the iPhone, a tree like the owner's: Health → Run a half marathon → Training plan → its tasks; `~/cinnabar-renders/2026-12-18-progress-on-a-parent/`): (a) "done/total" in place of today's count; (b) today's count with a progress ring beside it; (c) the rows as today, progress in the task's details.

## Decision

Settled by the owner (2026-12-18, "I agree with principles 1-4"):

1. **What counts: every task below, at every level**, the same tasks [UI-10]'s chip counts: progress is how many of them are done of all of them, and the open ones are exactly today's number.
2. **A repeating task counts as one task, open, always:** it never ends done (it moves to its next date), and the done copies its completions leave ([DATA-57]) don't count, so a habit under a project never inflates its progress.
3. **The Trash never counts; a task in Someday counts as open:** it is part of the work, only not now.
4. **Computed, never stored:** read in the list's query at any size (ADR 186), as the open count is; nothing new syncs, so no older app meets anything new.

5. **Done tasks count whether or not the view shows them**, as the open count counts tasks the view hides (the owner asked, 2026-12-18): progress is the parent's work, not the view's; counted only from what a view shows, a view of open tasks would always read "0/n", and one project would read differently in different views. Its tooltip says so, as [UI-10]'s does: "4 of 9 done, at all levels".
6. **The look: "4/9" with a small bar before it**, filling with the share done, where today's open count is (`Progress on a parent - a with a bar.png`): a ring hides the exact number when a parent has many tasks below it.

7. **A per-view choice** between today's open count and progress, defaulting to today's count: a Projects view wants progress, Today the count, as each view chooses its badge's count (ADR 248).

Built after its implementation plan's independent review, for 0.12.0.

## Where this lives

Core's open-subtask count (the list's query and `view-counts`) gains the done count beside it; ui draws the chosen look; the spec's [UI-10] (and [UI-05] for the details' row, with (c)). Written before the code once the open points are settled.

## Sync impact

None: it writes nothing.

## Consequences

A parent says how far its work has got, in the terms the open count already uses. A goal whose projects hold most of its tasks is weighed by those tasks, not by its projects (principle 1).

## Revisit if

The owner wants a goal's progress by its direct children (its projects) rather than by all the work below.

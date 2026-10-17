# 044. Completing a parent asks about its subtasks; a view of a finished branch says so

- Status: accepted (by owner, 2026-10-01, in conversation); Consequences amended by 077 (core needs the choice); decision 4 amended by [131](131-a-drop-that-completes-asks.md) (a drop and "Move to…" ask too)
- Date: 2026-10-01
- Amends: ADR 036 decision 1 (completing a task with open subtasks asks first, so `X X X` pauses there), [TREE-11] (how it asks), [VIEW-05] and [PROP-12] (what a pinned task's view shows once the task is done or deleted).

## Context

[TREE-11] has always said that completing a task with open subtasks asks "Complete all N subtasks?", but the app never asked: core supported "only this one", while every way of completing in the UI completed the whole branch, with "Completed “Plan trip” and 4 subtasks · Undo". The owner found this on 2026-10-01 and chose that it should ask.

The same conversation asked what happens to a view made by "Pin as view" ([VIEW-05], filter `open & under:<task>`) when its task is completed or deleted. Nothing happens: the view stays in the sidebar, empty, with no sign why. After "Delete forever" it can never show anything again. The owner found that awkward and accepted the proposal below.

## Decision

1. **Completing tasks that have open subtasks asks first, in a small dialog.** One task: "Complete “Plan trip” and its 4 open subtasks?" with **Complete all** (the default), **Only this one** and **Cancel**. Several selected tasks, any of them with open subtasks: one question for all of them, "Complete 3 tasks and their 7 open subtasks?" with **Complete all**, **Only these** and **Cancel**.
2. **Keys:** Enter = Complete all, `O` = Only this one / Only these, Esc = Cancel. Each button shows its key.
3. **It asks only when there are open subtasks.** A task without them completes at once, as before, so `X X X` over plain tasks doesn't wait. Reopening never asks.
4. **Everywhere, the same way:** the row's checkbox, `X` and `⌘.`, the detail pane's checkbox, the multi-selection pane's Complete, and the palette all run `task.toggleComplete`, which asks. Views that keep showing done tasks (All tasks) ask too: the question is about the subtasks, not the view.
5. **Whichever choice, one Undo takes it back**, as before.
6. No "don't ask again" setting for now.
7. **A view's branch task.** A view whose filter names one task with `under:` (or `under_or_self:`), as "Pin as view" makes, follows that task:
   - **done:** the sidebar shows the view muted with a small ✓; opening it shows "“Plan trip” is done." with **Unpin from sidebar** and **Delete view**;
   - **in the Trash:** muted with a small trash icon; opening it shows "“Plan trip” is in the Trash." with **Restore**, **Unpin from sidebar** and **Delete view**;
   - **deleted forever:** the view needs repair ([PROP-12]); opening it shows "The task this view showed was deleted forever." with **Delete view**.
8. **Views are never deleted or unpinned on their own.** Reopening or restoring the task makes the view look normal again, with nothing to undo; a sync from the other device can't bring back a view that something deleted behind the owner's back.

## Consequences

- `task.toggleComplete` asks through the UI (a new `UiActions` call) and runs again with the choice; without a UI (core tests, a future agent) it completes the whole branch, as before. *(Amended by ADR 077: core needs the choice; without one, completing writes nothing and names the open subtasks.)*
- A new dialog component in `packages/ui`, and a notice above the list for a view whose branch task is finished.
- "Restore" from that notice is a command of its own (`view.restoreTask`), since the Trash's Restore acts on the Trash's selection.
- Views naming several tasks with `under:` don't follow any of them (what a "finished" view means there isn't obvious; no view the app makes has more than one).

## Revisit if

The dialog gets in the way in daily use (then: a "don't ask again" setting, or asking only from the checkbox), or views naming several branches become common.

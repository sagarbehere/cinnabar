# 131. A drop or "Move to…" that completes tasks asks about their open subtasks, as completing does

- Status: **accepted (by owner, 2026-10-16, in conversation)**: Q43 (a) of `docs/reviews/2026-10-16-decisions.md` (the recommendation).
- Date: 2026-10-17
- Amends: ADR 044 decision 4 (a drop and "Move to…" are ways of completing too); [TREE-11], [DROP-01]

## Context

[TREE-11] says completing a task with open subtasks asks first, and core holds the rule (`completeTasks` returns `needsChoice`, ADR 077). A view whose rule sets `status → done` (the Logbook, or any view whose filter needs done tasks) completed a dropped task through a plain field write, so dragging a parent with open subtasks onto the Logbook completed the parent alone, silently (R-95). The owner chose (a): a drop is a way of completing, and asks as `X` does.

## Decision

1. **A view's rule that changes `status` asks the completion's own question and writes with its writers:** whether to ask is `completionQuestion` (`packages/core/src/tasks.ts`), which `completeTasks` asks too, and the writes are `completeTaskTx` and `reopenTaskTx` (reopening never asks, [TREE-11]). One owner for [TREE-11] and [CMD-26] on every path. (Corrected 2026-10-21, Q81 of `docs/reviews/2026-10-20-decisions.md`: this said "through `completeTasks`", but a drop must decide for every dropped task before it writes anything, decision 2, which a call of the operation can't.)
2. **A drop or "Move to…" onto such a view, with open subtasks and no choice, writes nothing** and returns the choice, as `completeTasks` does; the app asks ADR 044's question ("Complete all N subtasks?"), and the answer runs the same drop again on the same tasks, with the choice.
3. **The question carries the command it answers:** the app's question holds the command and arguments to run again with `subtasks`, in place of always `task.toggleComplete`, so one question serves completing and dropping.

## Sync impact

None: the same writes the completion operations already make.

## Consequences

- Dropping a parent with open subtasks onto the Logbook asks; "Complete all" completes the branch, "Only this task" the parent alone.
- [DROP-01] and [TREE-11] name the drop.

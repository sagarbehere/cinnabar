---
areas: [TREE]
phase: 1
---

# Hierarchy and ordering

Tasks nest through `parent_id`, up to 256 levels deep ([TREE-01]). A task and everything under it is a *branch*; there is no separate project type (ADR 007).

## Moving

- **[TREE-01]** A task may have up to 256 tasks above it (`MAX_DEPTH`): far beyond any real list, and the depth every read of the tree follows ([TREE-08]). A write that would put a task deeper (a move, an indent, a drop, "Move to…", a new subtask, an import) is refused with "Tasks can be nested at most 256 levels deep." and changes nothing; a move that leaves a branch no deeper than it was (a reorder, an outdent) is never refused. A deeper tree that arrives by sync is read as [TREE-08] says. Restoring from the Trash, undo and redo are unchecked: they put back rows as a command left them, and a redo after the tree above has grown deeper can leave a task past the limit, read as [TREE-08] says (Q80).
- **[TREE-02]** Moving a task moves its whole subtree with it.
- **[TREE-03]** Moving a task into its own subtree (itself or any descendant as the new parent) is rejected.
- **[TREE-04]** Changing a task's parent is always allowed (subject to [TREE-03]), whatever the view's sort.
- **[TREE-15]** Moving a task under a different parent clears its own values for inherited *yes/no* fields ([DATA-31]), so it and its subtasks take the new branch's values; filing an Inbox capture under a task that isn't in the Inbox takes it out. Moving a task to the top level keeps what it had: its effective yes/no values become its own. A task in or below a parent loop that sync made and the repair hasn't fixed yet, or deeper than the walk's limit, inherits nothing ([TREE-08]), so it keeps only its own values. Dates and other values are never changed by a move; only what the task inherits changes (OQ-17). Reordering among the same siblings changes nothing. This applies to drags, "Move to…", indent and outdent. A move a view's rules make keeps the yes/no values those rules set, written once with the move ([DROP-01], ADR 158). (phase 3)

## Sibling order

- **[TREE-05]** Sibling order is given by `order_key`, a fractional index (`fractional-indexing` package), with ties broken by id. Keys are unique with high probability: each new key carries a suffix derived from its task's id, so two devices adding tasks at the same spot get different keys (ADR 081). Inserting between two siblings never rewrites other siblings' keys, except that an insert between two siblings with the same key first gives the later ones new keys, keeping their order. A key the library can't read (another version's, or a damaged file's) counts as missing when a key is made next to it, as an empty one does: the new key goes beside the readable ones, and the unreadable key is kept as it is, never rewritten; the same holds for views, sidebar groups and properties (Q44, ADR 124).
- **[TREE-06]** Reordering among siblings is only allowed when the view's sort is `manual`, and not for a task shown in its "At a time" section ([VIEW-20]: its time decides its place). In any other sort, or for such a task, a drag only changes the parent (the drop line snaps to "child of"), and a drop beside a row of that section is a drop into it, never between its rows. The operations decide this from the view they are given; a caller without a view (the agent) works in the stored order, as by hand (R-218). Several tasks dragged together keep their order, the order the list draws them in, whatever the view's sort (ADR 166); a selected subtask of a selected task moves with it (ADR 081). (phase 3)
- **[TREE-07]** A task reparented without an explicit position is appended as the last child.

## Cycle safety under sync

Concurrent reparenting on two devices can produce a cycle that neither device created alone.

- **[TREE-08]** On read, the recursive CTE detects cycles (depth cap plus visited set) and never loops or errors. Whatever asks for a task's ancestors reads them this way: a task in or below a loop, or deeper than the cap, has none, so several tasks selected there move each on its own ([TREE-02]).
- **[TREE-09]** A detected cycle, among live tasks or tasks in the Trash (two devices make one there by moving tasks under each other while one deletes the branch, which the Trash would then list nowhere, ADR 169), is repaired deterministically: the task with the lowest id in the cycle is moved to the top level, last, and nothing else about it changes (the write is signed `repair`, [DATA-09]); several cycles are repaired in the order of those ids. A warning is logged, and a toast on the device that made the repair says so, naming only live tasks: "Moved “Plan trip” to the top level to fix a conflict between devices.", or for several, "Moved 2 tasks to the top level to fix conflicts between devices: “Plan trip”, “Pack”." (ADR 086)
- **[TREE-10]** Two replicas that concurrently reparent into a cycle converge, after sync and repair, to the same acyclic tree.

## Completing

- **[TREE-11]** Completing tasks that have open subtasks asks first, in a small dialog (ADR 044). One task: "Complete “Plan trip” and its 4 open subtasks?" with **Complete all** (the default, Enter), **Only this one** (`O`) and **Cancel** (Esc). Several selected tasks, any of them with open subtasks: one question, "Complete 3 tasks and their 7 open subtasks?" with **Complete all**, **Only these** (`O`) and **Cancel**. Each button shows its key. Tasks without open subtasks complete at once, without asking; reopening never asks. A subtask added on another device while its parent is being completed stays open, as after Only this one: an open subtask under a done task is a normal state (ADR 087, Q32). Core holds the rule (ADR 077): completing tasks that have open subtasks, without a choice, writes nothing and names them, so the app asks and the agent chooses through `complete_task`'s `subtasks` argument ([AGENT-11]); nothing completes a branch by default. It asks the same way wherever a task is completed (the row's checkbox, `X`, `⌘.`, the detail pane, the multi-selection pane, the palette, and a drop or "Move to…" onto a view whose rule completes tasks, such as the Logbook, [DROP-01]; ADR 131), in every view, and either choice is one undo step ([CMD-33]). A task and one of its subtasks completed together, with "all", complete once each, with the other open subtasks below them (R-317). (phase 3)
- **[TREE-12]** Completing the last open child does not auto-complete its parent.

## Deleting

- **[TREE-13]** Deleting a task soft-deletes its whole subtree and moves it to the Trash, recording one `deleted_at` for all of it ([DATA-37], ADR 033), and anything another device adds to the branch meanwhile ([TREE-18]).
- **[TREE-14]** Deleting shows an Undo toast; Undo restores the whole subtree in one step.
- **[TREE-16]** Restoring a task from the Trash brings back it and the subtasks deleted with it (the same `deleted_at`), in one undoable step. If its parent is live, it returns to its old place under it; otherwise (the parent is in the Trash or gone for good) it comes back as a top-level task in the Inbox. Subtasks deleted earlier on their own stay in the Trash. Apart from that, nothing about the task changes. (phase 3)
- **[TREE-18]** A live task whose parent row exists and is in the Trash or deleted forever (it was added or moved there on another device after the parent was deleted there) is moved to the Trash with the parent's `deleted_at` (under a parent gone for good without one, the time of the repair, ADR 090), never deleted forever, and its live subtasks with it, signed `repair` ([DATA-09]). So it is part of the parent's branch in the Trash and comes back with it ([TREE-16]); under a parent deleted forever, it is a row of its own and restores to the Inbox. A task whose parent row hasn't arrived yet is left alone. The device that repairs says so in a toast: "“Book hotel” was added to “Plan trip” on another device after it was deleted. It’s in the Trash with it.", or for several, "3 tasks were added on another device to tasks that had been deleted. They’re in the Trash with them." (ADR 087, Q32) (phase 3)
- **[TREE-17]** "Delete forever" on a task in the Trash sets `purged_at` on it and the subtasks deleted with it, in one undoable step; "Empty trash" does so for every task in the Trash. A task deleted forever is never shown again, anywhere, and can't be restored once the Undo is gone. (phase 3)

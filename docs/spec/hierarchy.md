---
areas: [TREE]
phase: 1
---

# Hierarchy and ordering

Tasks nest to arbitrary depth through `parent_id`. A "project" is just a task with children.

## Moving

- **[TREE-01]** Nesting depth is unlimited.
- **[TREE-02]** Moving a task moves its whole subtree with it.
- **[TREE-03]** Moving a task into its own subtree (itself or any descendant as the new parent) is rejected.
- **[TREE-04]** Changing a task's parent is always allowed (subject to [TREE-03]), whatever the view's sort.

## Sibling order

- **[TREE-05]** Sibling order is given by `order_key`, a fractional index (`fractional-indexing` package). Inserting between two siblings never rewrites other siblings' keys.
- **[TREE-06]** Reordering among siblings is only allowed when the view's sort is `manual`. In any other sort, a drag only changes the parent (the drop line snaps to "child of"). (phase 3)
- **[TREE-07]** A task reparented without an explicit position is appended as the last child.

## Cycle safety under sync

Concurrent reparenting on two devices can produce a cycle that neither device created alone.

- **[TREE-08]** On read, the recursive CTE detects cycles (depth cap plus visited set) and never loops or errors.
- **[TREE-09]** A detected cycle is repaired deterministically: the task with the lowest id in the cycle is re-parented to its last known non-cyclic parent, or to top level if there is none. A warning is logged.
- **[TREE-10]** Two simulated replicas that concurrently reparent into a cycle converge, after sync and repair, to the same acyclic tree.

## Completing

- **[TREE-11]** Completing a task that has open children asks "Complete all N subtasks?" with the options Yes / Only this one. The default is Yes (complete all).
- **[TREE-12]** Completing the last open child does not auto-complete its parent.

## Deleting

- **[TREE-13]** Deleting a task soft-deletes its whole subtree.
- **[TREE-14]** Deleting shows an Undo toast; Undo restores the whole subtree in one step.

The Logbook has no trash view in v1; JSON export is the escape hatch.

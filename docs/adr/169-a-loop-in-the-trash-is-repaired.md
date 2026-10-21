# 169. A loop in the Trash is repaired as a live one is (the chaos test, [TREE-09])

- Status: **accepted (by owner's delegation, 2026-10-20)**, D28 of `docs/reviews/2026-10-20-delegated-decisions.md`
- Date: 2026-10-21
- Amends: ADR 086 (which tasks a cycle repair reads)

## Context

`npm run test:chaos` at Phase 4's exit (2026-10-21, on 3f7de0c) failed once in seed 8: after every device's repairs, three stored tasks still formed a parent loop. `repairCycles` reads live tasks only. Two devices can make a loop in the Trash: one moves X under Y, the other moves Y under X and deletes X's branch, which there holds Y; merged, X and Y are in the Trash with one `deleted_at`, each the other's parent. Reproduced on two replicas (`tests/sync/convergence.test.ts`). The Trash lists a branch by its top, a task whose parent wasn't deleted with it ([UI-63], `listTrash`); in a loop no task is a top, so both are in the Trash and listed nowhere: neither restored nor deleted forever but by *Empty trash*.

## Decision

1. **`repairCycles` reads every task that isn't deleted for good**, live or in the Trash, and repairs each loop as [TREE-09] says: the lowest id to the top level, last, signed `repair`, the loops in the order of those ids. A task in the Trash keeps its `deleted_at` and stays there; its branch is then listed with it as the top.
2. **A loop of live tasks and tasks in the Trash** is one loop: the lowest id moves to the top level, live or not. When that task is in the Trash, a live task left under it is one under a deleted parent, which [TREE-18]'s repair sends to the Trash (review F2 of ebeb906).
3. **A task deleted for good is left as it is:** nothing reads it (no list, no walk, no restore), and a live task under one is [TREE-18]'s. The chaos test checks for loops among tasks not deleted for good (review F1).
4. **The toast names only live tasks** (`CycleRepair.inTrash`): a move in the Trash isn't one the person sees. The warning is logged for both.

## Where this lives

`packages/core/src/cycles.ts` (`repairCycles`, `cycleRepairText`); `maintenance.ts` (`repairToast`). Spec: [TREE-09]. Tests: `cycles.test.ts`, `tests/sync/convergence.test.ts`.

## Sync impact

A repair writes `parent_id` and `order_key` (one lifecycle group, §4 rule 6) of a task in the Trash; every replica with the same rows writes the same values ([TREE-10]), as for a live loop. Nothing else of the row changes.

## Consequences

The chaos test's check (no loop among tasks not deleted for good) holds. A restore of such a branch brings it back acyclic.

## Revisit if

—

# 086. A parent cycle is repaired by moving the lowest-id task to the top level, with a toast (R-47)

- Status: accepted (by owner, 2026-10-01, in conversation: Q25 of `docs/reviews/2026-10-01-decisions.md`, its toast a separate yes; and 2026-10-12, in conversation: one toast naming every task a pass moved). Decision 5 amended by [ADR 087](087-invariants-under-sync.md): the repair is signed `repair`; amended by ADR 169 (a loop in the Trash is repaired too); amended by ADR 181 (the start's repairs and their toast come in the job after the start)
- Date: 2026-10-12
- Amends: [TREE-09] (`docs/spec/hierarchy.md`)

## Context

Two devices can each make a legal move that together make a loop: the Mac moves A under B while the phone, offline, moves B under A. [TREE-08] keeps readers safe (the projection caps depth and gives such tasks no depth, so they show nowhere), and [TREE-09] repairs the loop in `maintenance()` (ADR 057).

[TREE-09] promised "its last known non-cyclic parent", found from the column's history (`columnHistory`), which only the SQLite test stand-in keeps. On Evolu, the app's storage, the history was always empty, so every repair went to the top level, and the spec said otherwise (R-47). The repair also read its rows in no stated order, wrote `parent_id` alone (not with `order_key`, against §4 rule 6), and told the user nothing.

The owner chose Q25's option 2 (2026-10-01): top level, predictable, the same on every device; the history goes.

## Decision

1. **The task with the lowest id in a cycle moves to the top level** ([TREE-09] reworded). Nothing else about it changes: the move writes its position (`parent_id` and `order_key` together, §4 rule 6), last among the top-level tasks, and none of its fields. Its flags aren't rebased as a user's move rebases them ([TREE-04]): inside a loop the task showed nowhere, so there is nothing to keep it looking like.
2. **Deterministic order.** The repair reads live tasks ordered by id and repairs the cycles in order of the task each one moves (its lowest id), in one transaction, so two loops repaired in one pass get distinct keys in the same order on every device ([TREE-10]). A top-level parent can't make a new loop, so one pass ends the repair.
3. **`columnHistory` leaves the adapter**, and with it the SQLite stand-in's change log, which existed only for it.
4. **A toast says so**, on the device whose `maintenance()` made the repair (at start or after a change), and a warning is logged as now: "Moved “Plan trip” to the top level to fix a conflict between devices." Core words it (`docs/architecture.md` §1, wording a spec ID defines); the app shows it.
   - **Several in one pass** (the owner, 2026-10-12): one toast, "Moved 2 tasks to the top level to fix conflicts between devices: “Plan trip”, “Pack”." (a loop needs two devices offline at once, so more than one is rarer still).
5. **Signed as today** (`updated_by` = this device). Q25 is also covered by N2 (repairs sign with the reserved label `repair`), which ADR 082 decision 3 left for the "Invariants under sync" ADR, which the owner reads first; that ADR changes this repair's signature with the others.

### What makes each rule true

- Decisions 1–2: `repairCycles` (`packages/core/src/cycles.ts`) reads `ORDER BY id`, sorts the repairs by task, and writes each through one `inTx` with `taskPositionKey(tx, ctx, { parent: null, position: 'last', id })`, which lays the transaction's earlier writes over the stored siblings (`siblingsOf`, ADR 081). Tests: `packages/core/src/cycles.test.ts` (the lowest id goes to the top level, last, with its other columns unchanged; two loops in one pass get distinct keys in id order; a second pass finds nothing), `tests/sync/convergence.test.ts` ([TREE-10] on two Evolu replicas, and two loops repaired independently on both replicas converging to the same parents and keys; it passes on the old code too, since on Evolu the old repair already went to the top level, so it guards convergence, not the change).
- Decision 3: the method is gone from `StorageAdapter` (`packages/storage/src/adapter.ts`), so nothing can call it; the stand-in's `_changes` table and its test go. So that no adapter can again have a behaviour the other lacks, `packages/storage/src/contract.test.ts` stops compiling if the interface gains an optional member.
- Decision 4: `CycleRepair` carries the task's title; `cycleRepairText(repairs)` in `cycles.ts` words the toast (tests in `cycles.test.ts`); the store shows it after `startAccount` and after the change job's `maintenance()` (`apps/app/src/store.ts`). End to end: `tests/e2e/sync-repair.spec.ts` makes a loop through `syncedChange()` and sees the task at the top level and the toast.
- Decision 5: unchanged code (`inTx` signs with `ctx.device`).

## Where this lives

- `packages/core/src/cycles.ts` (the "Repairs after sync or import" row of `docs/architecture.md` §1), `packages/core/src/maintenance.ts` (its report), `packages/storage/src/adapter.ts` and `sqlite-adapter.ts` (the method and the log go), `apps/app/src/store.ts` (shows the toast). Core decides; the app only shows (§2).
- Spec: [TREE-09] reworded. Searched for [TREE-09] and [TREE-10] in tests and code: `cycles.test.ts`'s history case and "works without column history" go (they test what this removes); `maintenance.test.ts` keeps its checks; `storage.test.ts`'s history test goes with the method; `ordering.ts:151`'s comment stays true.

## Sync impact

The repair writes `parent_id: null` and a new `order_key` on one task per loop. Every device that sees the loop before another's repair arrives writes the same `parent_id`; the keys it computes depend on the top-level tasks it holds, so two devices may write different keys, and last-writer-wins keeps one of them (both are the task's place among the top-level tasks; no twin, since a key carries the task's id, ADR 081).

## Consequences

- A task caught in a loop lands at the top level, not back where it was; the toast says so.
- The stand-in no longer logs every column write, so it is a little faster.

## Revisit if

Loops turn out to happen in daily use (then restoring the previous parent could be worth a column of its own, Q25's option 3).

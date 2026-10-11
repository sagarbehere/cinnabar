# 082. A task's lifecycle columns move together (R-48)

- Status: accepted in advance by owner, 2026-10-11, on Claude's recommendation (the owner: "proceed as per your recommendations"; R-48's canonical fix from the architecture review, which the owner went with on 2026-10-01); to be reviewed
- Date: 2026-10-12
- Amends: [DATA-37] (the invariant, and which state wins in a mix)

## Context

R-48. A task's place in its lifecycle is three synced columns: `isDeleted`, `deleted_at`, `purged_at` ([DATA-37]). Read in the code on 2026-10-12:

- **Each transition writes part of the set.** Deleting writes `isDeleted` and `deleted_at` (`deleteTaskTx`, `packages/core/src/tasks.ts`); restoring writes `isDeleted: 0` and `deleted_at: null` (`restoreTask`, `operations/trash.ts`); purging writes only `purged_at` (`purgeTask`, `emptyTrash`). Evolu merges column by column, so a restore on one device and a purge on another, concurrently, keep both: `isDeleted = 0` with `purged_at` set.
- **Readers disagree about that mix.** `tasks_v` and about twenty task queries in core ask `isDeleted IS NOT 1`, so they show it; `loadSchema`'s task states call it gone (purged first); export drops it (`purged_at IS NULL`). The Trash lists `isDeleted = 1 AND purged_at IS NULL`, so it isn't there either: a task that is visible and deleted forever at once.
- ADR 080 gave the lifecycle write sets an owner, `packages/core/src/lifecycle.ts` (`removedForGood`, `revived`), for undo.

## Decision

1. **Every transition writes all three columns**, from `lifecycle.ts`, with one timestamp, so the later of two concurrent transitions wins all three and the row is always in one state (`docs/architecture.md` §4 rule 6):
   - to the Trash: `trashed(at)` = `isDeleted: 1`, `deleted_at: at`, `purged_at: null`;
   - out of it: `revived` = `isDeleted: 0`, `deleted_at: null`, `purged_at: null`;
   - deleted forever: `purged(deletedAt, at)` = `isDeleted: 1`, the `deleted_at` it already has (the branch's identity, [TREE-16]), `purged_at: at`;
   - an undone creation: `removedForGood(at)` (ADR 080).
   A purge writes `deleted_at` again with the value it holds; §4 rule 6 (the set moves together) wins over rule 1 (only what changed) here, because the point is that the purge's timestamp covers every column.
2. **One precedence for readers: gone for good, then in the Trash, then live.** A task is gone for good when `purged_at` is set, whatever `isDeleted` says; in the Trash when `isDeleted = 1` and it isn't gone; live otherwise. Every reader of a task's lifecycle in core asks `lifecycle.ts`: SQL through `taskIs(state, alias)` (a fragment, for `tasks_v` and every task query), code through `lifecycleOf(row)`. So that no reader can test a raw column by mistake, the other tables' "not deleted" comes from there too: `notDeleted(alias)` in SQL and `isLiveRow(table, row)` in code (an import's counts), and nothing else in core tests `isDeleted` (review F1, F2). So a mix that slipped in (from an older version, an import, or a write made before this) reads the same everywhere: gone (§4 rule 3, a tolerant reader).
3. **No repair yet.** A mixed row reads as gone everywhere, so it does no harm. Making the stored row consistent is a repair in `maintenance()`, signed `repair` (N2); that signature is permanent once synced, so it waits for the "Invariants under sync" ADR with R-51 and R-54 (the owner reads it first).

### What makes each rule true

- Decision 1: the four write sets are the only lifecycle writes in core: `deleteTaskTx`, `restoreTask`, `purgeTask`, `emptyTrash` and `revert` use them, and the signature `lifecycle-write` (in `scripts/arch/signatures.ts`) counts any other `deleted_at:` or `purged_at:` written outside `lifecycle.ts`, at zero. Tests: `packages/core/src/trash.test.ts` (each transition's stored set, through `storedRows`, the §4 exception); `tests/sync/lifecycle.test.ts` (two replicas restore and purge one task concurrently: both end in the same single state, and the export agrees with what is shown).
- Decision 2: `taskIs`, `lifecycleOf`, `notDeleted` and `isLiveRow` are the only definitions; the signature `lifecycle-read` counts any test of `purged_at` or `isDeleted` (`IS`, `IS NOT`, `=`, `!==`, …) outside `lifecycle.ts`, at zero, with let-through cases for a write of `isDeleted` and a column name. Tests: `packages/core/src/trash.test.ts` (a task written visible and purged at once is in no list, not in the Trash, not in an export, not a sibling, not in Settings → Tags' or a property's counts, and its state is gone).

## Where this lives

- `packages/core/src/lifecycle.ts` (its row in `docs/architecture.md` §1 grows), `packages/core/src/tasks.ts`, `operations/trash.ts`, `tasks-view.ts`, `query.ts`, `export.ts`, `ordering.ts`, and the other task queries in core. All core (§2).
- Spec: [DATA-37] (`docs/spec/data-model.md`). Searched for [DATA-37], [TREE-13], [TREE-16] and [TREE-17] in tests and code: the existing Trash tests keep their checks; none asserted a partial set.

## Sync impact

Deleting now also writes `purged_at: null`, restoring writes `purged_at: null`, and purging writes `isDeleted` and `deleted_at` again: one or two more columns per transition, each the value the row should hold. Two devices making different transitions concurrently converge on the later one, entirely.

## Consequences

- Visible-and-purged can no longer be written by this version; if it arrives, it reads as gone.
- A later repair (decision 3) can make such rows consistent in storage.

## Revisit if

The "Invariants under sync" ADR is written (decision 3).

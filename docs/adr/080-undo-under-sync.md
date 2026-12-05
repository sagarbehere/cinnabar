# 080. Undo under sync (R-52, Q30)

- Status: accepted (by owner: decisions 1–6 on 2026-10-01 in advance, Q30 and Q17 of `docs/reviews/2026-10-01-decisions.md`; the units, the mechanism, decision 5's wording and decision 7, the "creation undone" marker column, on 2026-10-12 in conversation, after reading the overnight summary). Units a and b built; decision 7 built 2026-10-12; amended by ADR 089 (any write that brings a row back clears the mark); amended 2026-12-05 by the owner (a created task added to since is kept, with what was made with it; a completion that moved a series forward is undone whole or not at all, see *Amendment*)
- Date: 2026-10-11
- Amends: ADR 013 (undo applied a stored inverse; it now builds its writes when it runs); ADR 063 (its rule 4, replaced by decision 7, built 2026-10-12)

## Context

R-52 and Q30. Undo keeps, per command, the inverse writes worked out when the command committed (`Tx.inverse()` in `packages/core/src/tx.ts`), and writes them back as they are (`UndoStack.undo` in `packages/core/src/commands/undo.ts`). Read in the code on 2026-10-11:

- **A present bug.** The inverse of a row the command created is `{ isDeleted: 1 }` only. `listTrash` lists every task with `isDeleted = 1 AND purged_at IS NULL` (`packages/core/src/tasks.ts`), so every undone new task, including one undone during its [UI-42] countdown, shows in the Trash as "Deleted earlier", against [UI-63]. An undone import's tasks do too, and they stay in exports ([EXP-05] drops only purged tasks).
- **Under sync.** The inverse writes the old values back whatever the row holds now, so ⌘Z overwrites another device's later edit to the same columns, and it writes back the old `updated_by`, against [DATA-09]. It can also write a lifecycle state no command would (deleted here, purged on the phone, undone here: visible and purged at once, R-48's state).
- The inverse is fixed at commit time, so nothing it writes can depend on the moment of the undo (when a task left, what the row holds then).
- Five core tests undo by writing `set.inverse` to storage themselves, a second way to undo beside the stack.

## Decision

1. **Undo and redo build their writes when they run.** A command's `ChangeSet` records what it did: its forward writes, and for each row it touched, the table, the id, whether the command created it, and the values its columns held before. `revert(ctx, set)` and `reapply(ctx, set)` in `tx.ts` work out and apply the writes at the moment of the undo or redo; `UndoStack.undo`/`redo` take the core context and call them. Nothing else undoes: tests go through `revert` too.
2. **Undoing a creation removes the row for good** (Q30 point 3). A task the command created gets the whole lifecycle set at once, with the undo's time: `isDeleted: 1`, `deleted_at` and `purged_at` (`docs/architecture.md` §4 rule 6, R-48). So it never shows in the Trash, the Trash's count or an export, and any view following it ([VIEW-17]) treats it as deleted forever. A row of another table has no Trash and gets `isDeleted: 1`, as before. Redo brings the row back with the whole set cleared (`isDeleted: 0`, `deleted_at` and `purged_at` null). The lifecycle sets are written in one place, `packages/core/src/lifecycle.ts`, which R-48 extends with the Trash's own transitions and the one precedence its readers share.
3. **Undo skips what changed since** (unit b, after R-48; Q30 points 1, 2, 6 and 7). Per row, the columns the command wrote, minus bookkeeping (`updated_by`), are compared with what the command left, by column group: lifecycle (`isDeleted`, `deleted_at`, `purged_at`), completion (`status`, `completed_at`), position (`parent_id`, `order_key`). A row that still matches is reverted; one that doesn't is kept. A creation is kept if any column it wrote changed since or a subtask was added under it. "Since" is what this device has received when ⌘Z is pressed. A repair's writes count as changes, so undo never undoes a repair. Redo follows the same rule the other way (Q30 point 4).
4. **Undo is signed by this device** (unit b; [DATA-09]): every reverted task row gets this device's `updated_by`, never the label it held before.
5. **What the person is told** (unit b, [CMD-46], Q30 point 5): all reverted, the usual toast; some kept, the toast says how many were kept and why; nothing reverted, the toast says undo couldn't apply, and the entry is dropped so the next ⌘Z undoes the step before. After a partial undo, the redo entry holds only the rows that were reverted. The wording is written in the spec when unit (b) is built.
6. **Existing rows are left as they are.** Tasks whose creation was undone before this change carry `isDeleted: 1` and no `deleted_at`, exactly like tasks deleted before the Trash existed, so nothing can tell them apart; they stay in the Trash as "Deleted earlier", where "Empty trash" removes them.
7. **A marker for "creation undone"** (Q17's merge rule; accepted by the owner, 2026-10-12). Q17 (accepted) says a later merge import treats a row whose creation was undone as missing, and inserts it, so merging a file again after undoing its import works. Decision 2's `purged_at` can't be that marker: a merge would then also bring back tasks deleted forever on purpose, and a view, property, group or tag row has no `purged_at` at all. A true marker is a new synced column on every synced table (for example `creation_undone`, written by `revert` with `isDeleted` and cleared by `reapply`), read only by the merge. The owner chose to build it (2026-10-12); until it is built, ADR 063 rule 4 stands (Redo is the way back). **Built 2026-10-12:** the column is `creation_undone` (yes/no) on every synced table, in the lifecycle column group (`COLUMN_GROUPS`, so undo compares it with the rest); `removedForGood` sets it, `revivedCreation` clears it (redo, and a merge bringing the row back), `creationUndone(row)` reads it, all in `packages/core/src/lifecycle.ts`; `importTable` (`packages/core/src/operations/import.ts`) treats a marked row as missing, writing the file's row over a live lifecycle. Tests: `packages/core/src/export.test.ts` (merge, undo, merge again: the rows are back; undo sets the mark, redo clears it), `tests/sync/undo.test.ts` (a merge undone on one device, the same file merged on the other: both have the rows). ADR 063 rule 4 goes.

### Unit (b), as built (2026-10-12)

- **What a change set records.** For each row a command touched: its table and id, whether the command created it, `after` (each column the command wrote, as it left it) and `original` (the row as it was before, every column). The forward writes stay too, for "did anything change".
- **Undo** (`revert` in `packages/core/src/undo-rows.ts`) reads the rows as stored now and, newest first, puts back each row whose compared columns still hold what the command left: the columns in `after`, minus `updated_by`, widened to their groups (lifecycle, completion, position); a group column the command didn't write must still hold its `original` value. Values compare as stored, a missing value being null. A created row is removed for good (`removedForGood`, at the time of the undo), unless it changed or a live subtask is left under it that this undo isn't removing. Every task row put back gets this device's `updated_by`.
- **Redo** (`reapply`) takes the rows the undo put back, each paired with what it wrote (`UndoneRow`), and does the same the other way: each row that still holds what the undo wrote gets `after` again (a created row with `revived` under it), signed by this device.
- **The stack** (`UndoStack`): after an undo, the redo entry holds only the rows it put back, with what it wrote; if it put back nothing, the step leaves the stack (nothing to redo). Redo likewise.
- **The words** ([CMD-46], decided on Claude's recommendation, to be reviewed): some kept, "Set due date: undone, except 1 task that changed since." (or "2 tasks", or "except what changed since" when only rows of no task were kept); all kept, "Set due date: can’t be undone, it changed since." Redo: "…: redone, …", "…: can’t be redone, …". The label comes first and unquoted because many labels quote a title themselves ("Completed “Book dentist”"). Nothing is said when everything was put back, as before. "Changed since" rather than "on another device": a repair counts too, and the app can't tell who made a change.

### What makes each rule true

- Decision 1: `ChangeSet` no longer holds an inverse to write, so there is nothing to write back blindly; `revert`/`reapply` (`packages/core/src/undo-rows.ts`) are the only functions that turn a recorded change into writes, and `UndoStack` calls them. Tests: `packages/core/src/undo-rows.test.ts`; the core tests that wrote `set.inverse` themselves call `revert`.
- Decision 2: `revert` writes `removedForGood(table, now)` from `lifecycle.ts` for a created row, with `now` from `ctx.clock` at the undo, and `reapply` merges `revived(table)` into the creating write. Tests: `packages/core/src/undo-rows.test.ts` (the written set, its time, redo clearing it, a non-task row); `packages/core/src/commands/commands.test.ts` ([CMD-15] undo a creation: the Trash and the export stay empty; redo: the task is back in both); `tests/sync/undo.test.ts` (undone on one device, the other's Trash stays empty, and redo brings it back there); `tests/e2e/trash.spec.ts` ([UI-63] a new task undone doesn't show in the Trash).
- Decisions 3–5: `revert`/`reapply` in `packages/core/src/undo-rows.ts` are the only code that turns a change set into writes, and they compare before writing (`unchanged`). Tests: `packages/core/src/undo-rows.test.ts` (a row changed since is kept and the rest put back; a group column changed counts; the same value written elsewhere counts as unchanged; a created task with a subtask left stays; `updated_by` is this device's; redo after a partial undo; nothing put back drops the step); `packages/core/src/commands/toasts.test.ts` ([CMD-46] the words); `tests/sync/undo.test.ts` (Q30's two: A sets due Friday, B Monday, A undoes: due stays Monday and A is told; A deletes, B purges, A undoes: the task stays purged); `tests/e2e/toast.spec.ts` (the toast after a change from another device).
- Decision 6: nothing to make true; said so the owner knows why old rows stay.

## Amendment (2026-12-05, the owner: "fix the bugs now", in conversation)

Phase 8's design critique (ADR 250, `docs/reviews/2026-12-05-phase-8-design.md`) found two places where an undo took back more than the step left, against decision 1's "a row changed since is kept":

1. **A created task is kept when anything was added to it since,** not only when its own row changed or a subtask is left under it: a tag, a property value or an option written on it since the step. The rows the step made with a task it keeps (its tags, values, options) stay with it. Before, the undo looked at the task's row alone, so a task tagged on another device was removed with its new tag, and a kept task lost the tags the step had given it.
2. **A completion that moved a series forward is undone whole or not at all** (amends ADR 200 decision 30): the series, its subtasks reset with it and every done copy are one unit; if any of them changed since (the series moved on elsewhere, a copy edited, a rule changed, [DATA-59]), all of it is kept, and the step says it can't be undone ([CMD-46]). Before, the series was kept moved forward while its copy was removed, so the occurrence it counted had no record in the Logbook.

Both are in `revert` (`packages/core/src/undo-rows.ts`), so the app's ⌘Z and, in Phase 8, the agent's undo share them.

## Where this lives

- `packages/core/src/tx.ts` (`ChangeSet`: the rows with `after` and `original`), `packages/core/src/undo-rows.ts` (`revert`, `reapply`, `keptSummary`; unit b moved them out of `tx.ts`), `packages/core/src/commands/undo.ts` (`UndoStack.undo(ctx)`, `redo(ctx)`), `packages/core/src/lifecycle.ts` (new: the lifecycle write sets; a row in `docs/architecture.md` §1). The "Transactions and undo" row of the map names `revert`/`reapply`. All in core (§2): what undo writes is a domain decision.
- Spec: [CMD-15] and [CMD-17] (`docs/spec/commands.md`), [UI-63] (`docs/spec/ui.md`), [DATA-37] (`docs/spec/data-model.md`) for unit (a); [CMD-15], [CMD-17], new [CMD-46] and [DATA-09] for unit (b). Searched for [CMD-15], [CMD-17], [UI-63] and [DATA-37] in tests and code: the existing tests keep their checks (undo of an edit, the Trash's listing, `deleted_at`); none asserted the old `{ isDeleted: 1 }` alone.

## Sync impact

An undone creation writes three lifecycle columns together on the task, instead of one, so another device sees it gone for good, never in its Trash. Redo writes them together too. Unit (b) makes undo an ordinary write of a subset of rows, stamped by this device.

## Consequences

- An undone creation can't be restored from the Trash (it was never meant to be there); Redo brings it back while it is on the stack.
- Undo now needs the core context, not only the storage.
- Unit (b) needs R-48's lifecycle precedence first, so the column groups compare one meaning.

## Revisit if

Decision 7 is decided; or Evolu gains per-row erasure, so an undone creation could be erased instead of marked.

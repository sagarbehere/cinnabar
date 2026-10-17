# 063. An import is one undoable step (R-28 unit 3)

- Status: accepted (by owner, 2026-10-01, Q17 of `docs/reviews/2026-10-01-decisions.md`; the order and the split with R-52 by owner, 2026-10-10, in conversation, ADR 060); amended by ADR 080 (an undone import's tasks are gone for good; rule 4 replaced by its decision 7, built 2026-10-12); amended by ADR 090 (no older export formats or files without `created_at`); amended by ADR 088
- Date: 2026-10-10
- Amends: [EXP-02] (which account counts as empty); adds [EXP-07]

## Context

Q17: `data.import` writes with one `storage.mutate` outside any `Tx` (`packages/core/src/export.ts`), so no inverse is recorded and the undo stack neither covers it nor is cleared. A later ⌘Z can then write an earlier command's old values over imported rows, while its toast names that earlier command. [CMD-16] already says one command is one undo step, so today's import breaks it. The owner chose Q17's option 1: the import is one undoable step, and the stack is kept.

Read in the code on 2026-10-10:
- `importData` already reads the existing rows in chunks of 500 to decide insert, update or skip. `Tx.update`/`upsert` capture originals with one `SELECT` per row (`tx.ts`), which a 2,000-task import must not fall back to (Q17).
- The empty-account check counts every task row, deleted ones included (`SELECT count(*) FROM task`). After an undone import its rows are still there (deleted), so the same file couldn't be imported again into the now-empty account.

## Decision

From Q17:

1. **`data.import` runs through `undoable()`** like every data command: `importDataTx(tx, ctx, file, mode)` holds the rules ([EXP-02], [EXP-03], [EXP-05], [EXP-08]) and its counts, and writes through the `Tx`. Its undo label is [EXP-06]'s text, so the toast says what came in and offers Undo ([EXP-07]). Undo puts back what the import changed and removes what it added; Redo imports it again. The undo stack isn't cleared.
2. **`Tx.upsertKnown(table, id, values, current)`** records the originals of a row the caller has already read (`current`, or none when the row doesn't exist), with no query of its own.
3. **The empty check counts only live tasks** (not deleted): one of Q17's two rules for undone creations, and the one that needs no marker, since an undone import's rows are deleted. So import, Undo, and the same import again into the empty account works.

The split with R-52 (the owner, 2026-10-10):

4. **Q17's other rule waits for R-52** (*replaced 2026-10-12 by ADR 080 decision 7: a merge treats a row whose creation was undone as missing*): a merge treating a row whose creation was undone as missing needs R-52's "creation undone" marker. Until then, a merge of a file right after undoing that same import skips the undone rows (they are newer than the file). Redo is the way back meanwhile.

### What makes each rule true

- Rule 1: `data.import` calls `undoable` (the one way to change data, `docs/architecture.md` §3); `importData`'s direct `storage.mutate` is gone, so import has no write path but the `Tx`. Core tests: import then undo equals the state before, redo equals after; an edit, then a merge over the same row, then undo twice restores first the pre-import row, then the pre-edit value (Q17's tests).
- Rule 2: unit tests of `upsertKnown` (an existing row's columns come back on undo; a new row is deleted; no query is made, counted on the storage).
- Rule 3: the check's query (`isDeleted IS NOT 1`); a core test of import, undo, import again in empty mode.

## Where this lives

- `packages/core/src/export.ts` (`importDataTx`, since ADR 077 the operation `importData` in `packages/core/src/operations/import.ts`; `importProblem`), `packages/core/src/tx.ts` (`upsertKnown`), `packages/core/src/commands/import.ts` (`runImport`, the command's work), `packages/core/src/commands/undoable.ts` (`undoable`, moved out of `defaults.ts`; it takes its label after the work, for a label that depends on the result).
- Spec: [EXP-07] (new, numbered in the decisions file) and [EXP-02] in `docs/spec/data-model.md`. Searched for [EXP-02], [EXP-06] and [CMD-16] in tests and code: the import tests in `packages/core` and `tests/e2e/settings.spec.ts` keep their checks; the E2E import test also checks Undo.

## Sync impact

The import's writes are the same rows as before, now with an inverse kept locally ([CMD-15]); undoing it writes those rows again (deletions and old values), which sync like any undo (Q30's conditional inverse is R-52's).

## Consequences

- An import by mistake (the wrong file, someone else's export) can be undone.
- Undoing a large import writes as many rows as it imported.
- R-52 completes Q17 for merges.

## Revisit if

R-52 lands (rule 4 goes), or an import grows beyond what the inverse can hold in memory.

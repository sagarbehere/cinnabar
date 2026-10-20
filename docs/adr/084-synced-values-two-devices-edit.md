# 084. Synced values that two devices edit: changed columns only, a row per independent value (R-50, Q27, Q28)

- Status: accepted (by owner: decisions 1–4 on 2026-10-01 in conversation, Q27 and Q28 of `docs/reviews/2026-10-01-decisions.md`; their mechanism, and decisions 5 and 6 as written, on 2026-10-12 in conversation, after reading the overnight summary). Decisions 1–6 built (5 on 2026-10-12; 6, the `task_option` table, by ADR 087 unit f); amended by ADR 087 (decision 6's build), ADR 090 (the old inherited-fields map is no longer read); decision 2 amended by ADR 126 (the mechanism: an edit sends only the fields it changed); decision 1 amended by ADR 157 (a value written twice in one step, changed and changed back included, is refused); decision 4 amended by ADR 158 (a typed option on a new task, on every creation path)
- Date: 2026-10-12
- Amends: ADR 014 (G6: which concurrent edits may lose); [CMD-44] (a typed option adds to what the task shows), [DATA-31]

## Context

R-50, Q27, Q28. Evolu merges column by column, the later write winning. Read in the code on 2026-10-12:

- **Whole-row writes.** `updateView` (`packages/core/src/operations/views.ts`) writes every view column on each save, so a save on one device writes back the old name or pin another device changed. The same shape is possible in any `tx.update` that passes values it didn't change; ADR 069 fixed the key rename by hand, and ADR 077 unit (d) the tag toggle, each at its call site.
- **The inherited-fields setting** is one JSON map: `setInherited` reads it, changes one key and writes the whole map back (`packages/core/src/settings.ts`), so two devices switching different fields keep one switch.
- **Multi-select values** are one JSON list per task in `task_prop.value`; adding on one device and removing on another loses one (tags got a row each for this reason, [DATA-24]).
- **Adding an option to an inherited value** disagrees by path: a drop or add rule and the picker add to the value the task shows (inherited ones included), the row edit adds to the task's own value only (so the inherited options vanish, as [CMD-44] says today), and a new task's add rule adds to the typed value only.

## Decision

1. **Every update writes only the columns it changes** (Q27 B, `docs/architecture.md` §4 rule 1). `Tx.update` and `Tx.upsert` compare each value with what the row holds (as read, with the step's earlier writes over it) and leave out the ones that are the same; an update that changes nothing writes nothing. Columns that move together (§4 rule 6: lifecycle, completion, position) are written whole when any of them changes, so a purge still writes `deleted_at` (ADR 082). This is in `Tx`, so every operation gets it, instead of each call site comparing for itself. `updated_by` is written only along with a change.
2. **View settings, option lists and filters: the later edit wins** (Q27 C). Each is edited as one thing in one editor; decision 1 already keeps a rename and a re-filter made on two devices apart.
3. **An option removed on one device while set on another** shows as an unknown option (needs repair) rather than breaking: R-51's, with Q29.
4. **Adding an option writes what the task shows plus the new one** (Q28 (i)), on every path: the picker (`changeOption`), a drop or add rule (`applyChangesTx`), a new task's add rule (`createTaskInViewTx`), the row edit (`previewRowEdit`) and the agent (through those operations). [CMD-44] and [DATA-31] say so. The task then holds its own value and stops following its parent's for that property, as setting any value does.
5. **One setting row per inherited field** (accepted as written by the owner, 2026-10-12; built 2026-10-12) (Q27 A). Id `settingId('inherited:<field>')`, value `true`/`false`; the reader fell back to the old map for a field with no row yet, and the map is never written again (ADR 090: the old map is no longer read). Permanent once synced.
6. **One row per chosen option of a multi-select** (accepted as written by the owner, 2026-10-12; to build) (Q28 A), a table `task_option` (`task_id`, `property_id`, `option_id`, `isDeleted`), id `task_option:<task>:<property>:<option>` like `task_tag`; `tasks_v` builds the list from the live rows; an empty own set means "not set, so inherit"; existing JSON values move to rows once, by a repair (needs the `repair` signature, N2); select ↔ multi-select ([PROP-08]) converts between the forms. Permanent once synced; its one-time move of existing values is a repair, so it is built with the "Invariants under sync" ADR (the `repair` signature, N2).

### What makes each rule true

- Decision 1: `Tx.changed` (under `update`, `upsert` and `upsertKnown`) filters the values against `Tx`'s view of the row (`capture` reads it once; the pending writes lie over it) and widens to `COLUMN_GROUPS` (in `tx.ts`, which `undo-rows.ts` imports, so undo compares the same groups). Tests: `packages/core/src/tx.test.ts` (an unchanged column isn't written; nothing changed writes nothing; a group is written whole; a touch; an unchanged upsert; an upsert that revives a deleted row; `upsertKnown`); `tests/sync/views.test.ts` (one device renames a view while the other changes its filter: both survive).
- Decision 5: `setInherited` (`packages/core/src/operations/settings.ts`) writes only the row `inheritedKey(field)`; `inheritedFields` (`packages/core/src/settings.ts`) reads every field's row and the old map in one query, a field's row winning over the map, the map over the default, and nothing writes the map. Tests: `packages/core/src/settings.test.ts` (the rows, the fallback, the map untouched), `tests/sync/settings.test.ts` (two devices switch different fields at once: both survive; it fails on the old map).
- Decision 4: each path computes the new list from the shown value (`inheritedLists` in `packages/core/src/own-values.ts` for the row edit). Tests: `packages/core/src/row-edit.test.ts` (the preview with an inherited value, and one test that runs the row edit, a new subtask's add rule and the picker on one inherited value).

## Where this lives

- Since R-85 (2026-10-17, Q46, the owner's option 1): `Tx` signs every write to a signed table itself (`signed`, from the table catalogue's `isSigned`), and `tx.touch` signs a row alone; no call site writes `updated_by` (signature `hand-signed-write`).

- `packages/core/src/tx.ts` (`COLUMN_GROUPS`, `changed`), `packages/core/src/undo-rows.ts` (imports the groups), `packages/core/src/own-values.ts` (`inheritedLists`), `packages/core/src/row-edit.ts`, `packages/core/src/views.ts` (`createTaskInViewTx`; a rule's flag write through `setFlagTx`), `packages/ui/src/logic/quick-entry.ts` (`RowOwn.inherited`). Core (§2), and ui passing core's value through.
- Spec: [CMD-44] (`docs/spec/commands.md`), [DATA-31] (`docs/spec/data-model.md`). Searched for [CMD-44] and [DATA-31] in tests: the row-edit tests that added to the own value with an inherited one present change to the new rule.

## Sync impact

Saves write fewer columns, so concurrent edits to different columns of one row both survive. Adding an option to an inherited value writes the shown list as the task's own (as the picker and drops already did).

## Consequences

- A save that changes nothing writes nothing (and makes no undo step).
- Decisions 5 and 6 are built: inherited-field switches no longer collide, and two devices editing one task's multi-select at once both keep their edits (`task_option`, ADR 087 unit f).

## Revisit if

The owner reads decisions 5 and 6 (then build them); or a write needs to restate an unchanged value on purpose (then it belongs in a column group).

## Built later (R-120, 2026-10-17)

`Tx.update` refuses a row it can't read (neither stored nor written earlier in the same step) with a `CoreError`, where storage would otherwise make a partial row of only the given columns; a write that may create a row uses `upsert`. The owner's Q66 (a) (`docs/reviews/2026-10-16-decisions.md`): `capture` already reads the row, so the check costs nothing, and Phase 4's agent passes ids from outside.

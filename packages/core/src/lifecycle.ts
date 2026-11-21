// A row's lifecycle, written as one set of columns ([DATA-37], `docs/architecture.md` §4 rule 6):
// a task is live, in the Trash, or gone for good. Every transition writes all three columns, so two
// devices writing different transitions end in one state, and every reader asks this module which
// state a row is in, so a mix that slipped in reads the same everywhere (ADR 080, ADR 082).
import type { Row, TableName } from '@cinnabar/storage/adapter';
import { hasTrash } from './tables';

/** Where a task is in its lifecycle. */
export type Lifecycle = 'live' | 'trash' | 'gone';

/** [TREE-13] A task moved to the Trash at `at` (one `at` for a branch). */
export const trashed = (at: string): Row => ({ isDeleted: 1, deleted_at: at, purged_at: null });

/** [TREE-17] A task in the Trash deleted forever at `at`; it keeps its `deleted_at`, the branch's identity ([TREE-16]). */
export const purged = (deletedAt: string | null, at: string): Row => ({
  isDeleted: 1,
  deleted_at: deletedAt,
  purged_at: at,
});

/**
 * Marks a row whose creation was undone, on every synced table, so a merge import treats it as
 * missing and brings it back ([EXP-05], ADR 080 decision 7). Only undo writes it; redo and that
 * merge clear it.
 */
export const CREATION_UNDONE = 'creation_undone';

/** A row gone for good at `at`, its creation undone: never shown, in the Trash or anywhere else (ADR 080). */
export function removedForGood(table: TableName, at: string): Row {
  return { ...(hasTrash(table) ? purged(at, at) : { isDeleted: 1 }), [CREATION_UNDONE]: 1 };
}

/** A row of a table without a Trash, deleted ([DATA-04]): a task goes to the Trash instead (`trashed`, `purged`), so its type refuses `task` (R-84). */
export const deleted = (_table: Exclude<TableName, 'task'>): Row => ({ isDeleted: 1 });

/** [TREE-16] A row live again, with nothing left of an earlier removal (a restore, a redone creation). */
export function revived(table: TableName): Row {
  return hasTrash(table) ? { isDeleted: 0, deleted_at: null, purged_at: null } : { isDeleted: 0 };
}

/** A row whose creation was undone, live again: a redo, or a merge import bringing it back ([EXP-05], ADR 080). */
export const revivedCreation = (table: TableName): Row => ({ ...revived(table), [CREATION_UNDONE]: null });

/**
 * [EXP-05] What a write to a row adds when it brings back a row whose creation was undone: the cleared
 * mark, so the row is the person's again and a merge treats it like any other (ADR 089). `row` is the
 * row as it stands, `values` the write; nothing when the write leaves the row deleted or names the mark.
 */
export function revivalOf(row: Row, values: Row): Row {
  const live = 'isDeleted' in values && values.isDeleted !== 1;
  return live && creationUndone(row) && !(CREATION_UNDONE in values) ? { [CREATION_UNDONE]: null } : {};
}

/** Whether a stored row's creation was undone. */
export const creationUndone = (row: Row): boolean => row[CREATION_UNDONE] === 1;

/** [DATA-37] Which state a task row is in: gone for good when purged, whatever `isDeleted` says; then in the Trash; else live (ADR 082). */
export function lifecycleOf(row: { isDeleted?: unknown; purged_at?: unknown }): Lifecycle {
  if (row.purged_at != null) return 'gone';
  return row.isDeleted === 1 ? 'trash' : 'live';
}

/**
 * [DATA-37] The SQL condition for a task row in `state`, with the same precedence as `lifecycleOf`;
 * `alias` is the row's table alias (`t`), or none.
 */
export function taskIs(state: Lifecycle, alias?: string): string {
  const a = alias ? `${alias}.` : '';
  if (state === 'gone') return `${a}purged_at IS NOT NULL`;
  return state === 'trash'
    ? `${a}isDeleted = 1 AND ${a}purged_at IS NULL`
    : `${a}isDeleted IS NOT 1 AND ${a}purged_at IS NULL`;
}

/**
 * The SQL condition for a row that isn't deleted, in a table without a Trash (views, properties, a
 * task's tags and values, settings, sidebar groups); `alias` as for `taskIs`. Never for `task`: a
 * task row that isn't deleted may still be gone for good, so ask `taskIs('live')`.
 */
export const notDeleted = (alias?: string): string => `${alias ? `${alias}.` : ''}isDeleted IS NOT 1`;

/** Whether a row of `table` (as stored or exported) is live: a task by `lifecycleOf`, any other row by `isDeleted`. */
export const isLiveRow = (table: TableName, row: Row): boolean =>
  hasTrash(table) ? lifecycleOf(row) === 'live' : row.isDeleted !== 1;

/**
 * [DATA-37] The SQL condition for a task row whose lifecycle columns disagree with the state it reads
 * as (ADR 082 decision 3): purged but not marked deleted, live with a `deleted_at`, or in the Trash
 * without one (ADR 090: there are no rows from before the Trash had times).
 */
export const lifecycleMixed = (): string =>
  `(purged_at IS NOT NULL AND isDeleted IS NOT 1) OR (isDeleted IS NOT 1 AND purged_at IS NULL AND deleted_at IS NOT NULL) OR (isDeleted = 1 AND purged_at IS NULL AND deleted_at IS NULL)`;

/**
 * [DATA-37] The write that settles a mixed task row in the state every reader already shows it in,
 * keeping every stored time (ADR 087 decision 4); a row in the Trash without a time gets `at`, the
 * time of the repair (ADR 090). Null when the row isn't mixed.
 */
export function settledLifecycle(
  row: { isDeleted?: unknown; deleted_at?: unknown; purged_at?: unknown },
  at: string,
): Row | null {
  const state = lifecycleOf(row);
  if (state === 'gone' && row.isDeleted !== 1)
    return purged((row.deleted_at as string | null) ?? null, row.purged_at as string);
  if (state === 'live' && row.deleted_at != null) return revived('task');
  if (state === 'trash' && row.deleted_at == null) return trashed(at);
  return null;
}

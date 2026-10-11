// A row's lifecycle, written as one set of columns ([DATA-37], `docs/architecture.md` §4 rule 6):
// a task is live, in the Trash, or gone for good. Every transition writes all three columns, so two
// devices writing different transitions end in one state, and every reader asks this module which
// state a row is in, so a mix that slipped in reads the same everywhere (ADR 080, ADR 082).
import type { Row, TableName } from '@cinnabar/storage/adapter';

/** Where a task is in its lifecycle. */
export type Lifecycle = 'live' | 'trash' | 'gone';

/** The tables whose rows have a Trash ([DATA-37]): the others have only `isDeleted`. */
const WITH_TRASH: ReadonlySet<TableName> = new Set(['task']);

/** [TREE-13] A task moved to the Trash at `at` (one `at` for a branch). */
export const trashed = (at: string): Row => ({ isDeleted: 1, deleted_at: at, purged_at: null });

/** [TREE-17] A task in the Trash deleted forever at `at`; it keeps its `deleted_at`, the branch's identity ([TREE-16]). */
export const purged = (deletedAt: string | null, at: string): Row => ({ isDeleted: 1, deleted_at: deletedAt, purged_at: at });

/** A row gone for good at `at`: never shown, in the Trash or anywhere else (an undone creation, ADR 080). */
export function removedForGood(table: TableName, at: string): Row {
  return WITH_TRASH.has(table) ? purged(at, at) : { isDeleted: 1 };
}

/** [TREE-16] A row live again, with nothing left of an earlier removal (a restore, a redone creation). */
export function revived(table: TableName): Row {
  return WITH_TRASH.has(table) ? { isDeleted: 0, deleted_at: null, purged_at: null } : { isDeleted: 0 };
}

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
  return state === 'trash' ? `${a}isDeleted = 1 AND ${a}purged_at IS NULL` : `${a}isDeleted IS NOT 1 AND ${a}purged_at IS NULL`;
}

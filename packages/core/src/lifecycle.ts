// A row's lifecycle, written as one set of columns ([DATA-37], `docs/architecture.md` §4 rule 6):
// a task is live, in the Trash, or gone for good, and every transition writes all three columns, so
// two devices writing different transitions can't leave a mix of them.
import type { Row, TableName } from '@cinnabar/storage/adapter';

/** The tables whose rows have a Trash ([DATA-37]): the others have only `isDeleted`. */
const WITH_TRASH: ReadonlySet<TableName> = new Set(['task']);

/** A row gone for good at `at`: never shown, in the Trash or anywhere else (ADR 080). */
export function removedForGood(table: TableName, at: string): Row {
  return WITH_TRASH.has(table) ? { isDeleted: 1, deleted_at: at, purged_at: at } : { isDeleted: 1 };
}

/** A row live again, with nothing left of an earlier removal (ADR 080). */
export function revived(table: TableName): Row {
  return WITH_TRASH.has(table) ? { isDeleted: 0, deleted_at: null, purged_at: null } : { isDeleted: 0 };
}

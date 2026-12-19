// [DATA-57] [DATA-56] How a row is known to be a done copy (ADR 200 decision 25), as SQL and as code, read once: a copy
// names its series in `repeat_of` (a text); a series' own occurrence is a copy that names no subtask in `copy_of` (a
// subtask's copy names the subtask it was made from). `done-copy.ts` writes copies; it imports `ids.ts` and `query.ts`,
// which read this, so the reading is a module of its own, importing nothing.

type AnyRow = Readonly<Record<string, unknown>>;

const col = (column: string, alias?: string) => (alias ? `${alias}.${column}` : column);

/** SQL: whether a `task` row is a done copy, a series' or a subtask's (`alias`, the table's). */
export const isCopySql = (alias?: string): string => `typeof(${col('repeat_of', alias)}) = 'text'`;

/** Whether a row (stored, or as `tasks_v` reads it) is a done copy, a series' or a subtask's. */
export const isCopyRow = <R extends AnyRow>(row: R): row is R & { repeat_of: string } =>
  typeof row.repeat_of === 'string';

/** SQL: whether a `task` row is a series' own occurrence: a copy that names no subtask. */
export const ownOccurrenceSql = (alias?: string): string =>
  `${isCopySql(alias)} AND typeof(${col('copy_of', alias)}) IS NOT 'text'`;

/** Whether a row is a series' own occurrence: a copy that names no subtask. */
export const isOwnOccurrence = (row: AnyRow): row is AnyRow & { repeat_of: string } =>
  isCopyRow(row) && typeof row.copy_of !== 'string';

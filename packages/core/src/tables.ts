// The facts core keeps about each synced table (R-58): one record, so the type checker refuses a new
// table until it is described here, and every list of tables is derived from it. `tables.test.ts`
// holds each fact to the storage's schema.
import type { Row, StorageAdapter, TableName } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME } from './app-info';
import { CoreError } from './errors';

interface TableFacts {
  /** [DATA-37] Its rows have a Trash (`deleted_at`, `purged_at`); the others have only `isDeleted`. */
  trash: boolean;
  /** [DATA-09] Its rows carry `updated_by`. */
  signed: boolean;
  /** [DATA-57] Its rows belong to one task (`task_id`): a task's tags, values and options, which a done copy takes. */
  ofTask: boolean;
}

/** Every synced table, in export and import order: a row comes after the rows it refers to ([EXP-01]). */
const TABLES: Record<TableName, TableFacts> = {
  property_def: { trash: false, signed: false, ofTask: false },
  sidebar_group: { trash: false, signed: false, ofTask: false },
  view: { trash: false, signed: false, ofTask: false },
  setting: { trash: false, signed: false, ofTask: false },
  task: { trash: true, signed: true, ofTask: false },
  task_tag: { trash: false, signed: false, ofTask: true },
  task_prop: { trash: false, signed: false, ofTask: true },
  task_option: { trash: false, signed: false, ofTask: true },
};

/** [EXP-01] Every synced table, in the order an export writes and an import reads them. */
export const SYNCED_TABLES = Object.keys(TABLES) as readonly TableName[];

/** [DATA-37] Whether the table's rows have a Trash. */
export const hasTrash = (table: TableName): boolean => TABLES[table].trash;

/** [DATA-57] A table of a task's own rows, by name: `tables.test.ts` holds it to `TASK_ROW_TABLES`. */
// arch-exception(task-option-table): the names of a task's own tables, a type held to the catalogue by tables.test.ts; it reads and writes no option
export type TaskRowTable = 'task_tag' | 'task_prop' | 'task_option';

/** [DATA-57] The tables whose rows belong to one task: its tags, values and options. */
export const TASK_ROW_TABLES = SYNCED_TABLES.filter((t) => TABLES[t].ofTask) as readonly TaskRowTable[];

/** [DATA-09] Whether the table's rows carry `updated_by`. */
export const isSigned = (table: TableName): boolean => TABLES[table].signed;

/**
 * The device a row from elsewhere is signed with, unless a test names another (ADR 120): here, beside the signed tables,
 * so the end-to-end helpers read it without core's test support (`testing.ts` re-exports it).
 */
export const OTHER_DEVICE = 'other-device';

/** A stored or exported row's values a write may name: all but its id and the columns the storage keeps itself (ADR 057). */
function writableValues(storage: Pick<StorageAdapter, 'columns'>, row: Row): Row {
  const out: Row = {};
  for (const [c, v] of Object.entries(row)) if (c !== 'id' && !storage.columns.managed.includes(c)) out[c] = v;
  return out;
}

/**
 * [DATA-23] The columns of a stored or exported row this version doesn't know that hold a value, as `table.column`
 * (the storage's own columns aside): newer data.
 */
export function newerColumns(
  storage: Pick<StorageAdapter, 'columns' | 'isKnown'>,
  table: TableName,
  row: Row,
): string[] {
  return Object.entries(writableValues(storage, row))
    .filter(([c, v]) => v !== null && !storage.isKnown(table, c))
    .map(([c]) => `${table}.${c}`);
}

/**
 * [DATA-23] A whole row carried into a write (a done copy, an import): its writable values, but a column this version
 * doesn't know, left out where it holds null. One holding a value is newer data, which no copy drops: refused, in words.
 */
export function copiedValues(storage: Pick<StorageAdapter, 'columns' | 'isKnown'>, table: TableName, row: Row): Row {
  const newer = newerColumns(storage, table, row);
  if (newer.length)
    throw new CoreError(
      `This task holds data from a newer version of ${APP_DISPLAY_NAME} (fields this version doesn’t know: ${newer.join(', ')}). Update the app, then try again.`,
    );
  const out: Row = {};
  for (const [c, v] of Object.entries(writableValues(storage, row))) if (storage.isKnown(table, c)) out[c] = v;
  return out;
}

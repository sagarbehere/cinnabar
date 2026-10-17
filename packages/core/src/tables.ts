// The facts core keeps about each synced table (R-58): one record, so the type checker refuses a new
// table until it is described here, and every list of tables is derived from it. `tables.test.ts`
// holds each fact to the storage's schema.
import type { TableName } from '@cinnabar/storage/adapter';

interface TableFacts {
  /** [DATA-37] Its rows have a Trash (`deleted_at`, `purged_at`); the others have only `isDeleted`. */
  trash: boolean;
  /** [DATA-09] Its rows carry `updated_by`. */
  signed: boolean;
}

/** Every synced table, in export and import order: a row comes after the rows it refers to ([EXP-01]). */
const TABLES: Record<TableName, TableFacts> = {
  property_def: { trash: false, signed: false },
  sidebar_group: { trash: false, signed: false },
  view: { trash: false, signed: false },
  setting: { trash: false, signed: false },
  task: { trash: true, signed: true },
  task_tag: { trash: false, signed: false },
  task_prop: { trash: false, signed: false },
  task_option: { trash: false, signed: false },
};

/** [EXP-01] Every synced table, in the order an export writes and an import reads them. */
export const SYNCED_TABLES = Object.keys(TABLES) as readonly TableName[];

/** [DATA-37] Whether the table's rows have a Trash. */
export const hasTrash = (table: TableName): boolean => TABLES[table].trash;

/** [DATA-09] Whether the table's rows carry `updated_by`. */
export const isSigned = (table: TableName): boolean => TABLES[table].signed;

// Deterministic ids (`docs/architecture.md` §4 rule 8, R-55): rows every device must write under the
// same id, from the same inputs. Each formula is permanent once synced: changing one splits a row
// into two across devices, so `ids.test.ts` pins every formula to fixed ids. Nothing else derives an
// id from a string (signature `id-formula`).
import type { PropId } from '@cinnabar/filter';
import type { Row, StorageAdapter, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { isCopyRow } from './done-copy-read';

/** [DATA-57] [DATA-56] The key of a done copy's id: its series and the occurrence's date, and for a subtask's copy the subtask. */
const doneCopyKey = (seriesId: string, date: string, of: string | null) =>
  of === null ? `task_done:${seriesId}:${date}` : `task_done_sub:${seriesId}:${date}:${of}`;

/**
 * [EXP-09] R-248: the formulas a row of each table is kept one per key by, from the row's own columns. The app's id
 * functions below write through them and the import checks each row against them (`formulaIdOf`), so the two can't
 * drift: a row under another id is refused, since the app's next write of that key would make a second row.
 */
const FORMULAS = {
  task_prop: (r: Row) => `task_prop:${String(r.task_id)}:${String(r.property_id)}`,
  task_tag: (r: Row) => `task_tag:${String(r.task_id)}:${String(r.tag)}`,
  task_option: (r: Row) => `task_option:${String(r.task_id)}:${String(r.property_id)}:${String(r.option_id)}`,
  setting: (r: Row) => `setting:${String(r.key)}`,
  // [DATA-57] [DATA-56] a done copy: one per series and occurrence, by its `repeat_of` and `repeat_date`, and a subtask's
  // per subtask, by its `copy_of` (ADR 200 decision 25); a task that isn't a copy has none
  task: (r: Row) =>
    isCopyRow(r)
      ? doneCopyKey(r.repeat_of, String(r.repeat_date), typeof r.copy_of === 'string' ? r.copy_of : null)
      : undefined,
} satisfies Partial<Record<TableName, (row: Row) => string | undefined>>;
type FormulaTable = Exclude<keyof typeof FORMULAS, 'task'>;
const rowId = (ctx: Pick<CoreContext, 'storage'>, table: FormulaTable, row: Row) =>
  ctx.storage.idFromString(FORMULAS[table](row));

/** The tables whose rows `FORMULAS` keeps one per key (a task, only a done copy). */
export const ROW_FORMULAS: Partial<Record<TableName, (row: Row) => string | undefined>> = FORMULAS;

/** The id `FORMULAS` gives a row of `table`; none for a table without a formula, or a row it doesn't key (a task that isn't a copy). */
export function formulaIdOf(ctx: Pick<CoreContext, 'storage'>, table: TableName, row: Row): string | undefined {
  const key = ROW_FORMULAS[table]?.(row);
  return key === undefined ? undefined : ctx.storage.idFromString(key);
}

/** [DATA-57] The done copy of series `seriesId`'s occurrence on `date` (the anchor's stored date); [DATA-56] with `of`, subtask `of`'s copy in it. */
export const doneCopyId = (
  ctx: Pick<CoreContext, 'storage'>,
  seriesId: string,
  date: string,
  of: string | null = null,
) => ctx.storage.idFromString(doneCopyKey(seriesId, date, of));

/** [DATA-21] A task's value for one property: one row per (task, property). */
export const taskPropId = (ctx: Pick<CoreContext, 'storage'>, taskId: string, propertyId: PropId) =>
  rowId(ctx, 'task_prop', { task_id: taskId, property_id: propertyId });

/** [DATA-25] One tag on a task: one row per (task, tag). */
export const taskTagId = (ctx: Pick<CoreContext, 'storage'>, taskId: string, tag: string) =>
  rowId(ctx, 'task_tag', { task_id: taskId, tag });

/** [DATA-40] One chosen option of a multi-select on a task: one row per (task, property, option). */
export const taskOptionId = (ctx: Pick<CoreContext, 'storage'>, taskId: string, propertyId: PropId, optionId: string) =>
  // arch-exception(task-option-table): the id formula of the table's rows, which every writer of them uses; no read or write of what an option means
  rowId(ctx, 'task_option', { task_id: taskId, property_id: propertyId, option_id: optionId });

/** [DATA-27] A synced setting: one row per key. */
export const settingId = (ctx: CoreContext, key: string) => rowId(ctx, 'setting', { key });

/** [VIEW-02] A built-in view, the same on every device (ADR 083). */
export const builtinViewId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`builtin_view:${key}`);

/** The n-th row of a dev or test dataset (`@cinnabar/core/seed`, ADR 050): the same ids on every run. */
export const seedRowId = (storage: Pick<StorageAdapter, 'idFromString'>, dataset: string, n: number) =>
  storage.idFromString(`seed:${dataset}:${n}`);

// Deterministic ids (`docs/architecture.md` §4 rule 8, R-55): rows every device must write under the
// same id, from the same inputs. Each formula is permanent once synced: changing one splits a row
// into two across devices, so `ids.test.ts` pins every formula to fixed ids. Nothing else derives an
// id from a string (signature `id-formula`).
import type { PropId } from '@cinnabar/filter';
import type { Row, StorageAdapter, TableName } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';

// Each formula's text, once: the id functions below and `formulaIdOf` both build from these (R-248).
const propText = (taskId: string, propertyId: string) => `task_prop:${taskId}:${propertyId}`;
const tagText = (taskId: string, tag: string) => `task_tag:${taskId}:${tag}`;
const optionText = (taskId: string, propertyId: string, optionId: string) => `task_option:${taskId}:${propertyId}:${optionId}`;
const settingText = (key: string) => `setting:${key}`;

/** [DATA-21] A task's value for one property: one row per (task, property). */
export const taskPropId = (ctx: CoreContext, taskId: string, propertyId: PropId) => ctx.storage.idFromString(propText(taskId, propertyId));

/** [DATA-25] One tag on a task: one row per (task, tag). */
export const taskTagId = (ctx: CoreContext, taskId: string, tag: string) => ctx.storage.idFromString(tagText(taskId, tag));

/** [DATA-40] One chosen option of a multi-select on a task: one row per (task, property, option). */
export const taskOptionId = (ctx: CoreContext, taskId: string, propertyId: PropId, optionId: string) =>
  ctx.storage.idFromString(optionText(taskId, propertyId, optionId));

/** [DATA-27] A synced setting: one row per key. */
export const settingId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(settingText(key));

/**
 * [EXP-09] R-248: the formulas a row of each table is kept one per key by, from the row's own columns: the id the app
 * gives such a row. The import refuses a row under another id, which the app's next write of that key would double.
 */
export const ROW_FORMULAS: Partial<Record<TableName, (row: Row) => string>> = {
  task_prop: (r) => propText(String(r.task_id), String(r.property_id)),
  task_tag: (r) => tagText(String(r.task_id), String(r.tag)),
  task_option: (r) => optionText(String(r.task_id), String(r.property_id), String(r.option_id)),
  setting: (r) => settingText(String(r.key)),
};

/** The id `ROW_FORMULAS` gives a row of `table`; none for a table without a formula. */
export function formulaIdOf(ctx: CoreContext, table: TableName, row: Row): string | undefined {
  const text = ROW_FORMULAS[table]?.(row);
  return text === undefined ? undefined : ctx.storage.idFromString(text);
}

/** [VIEW-02] A built-in view, the same on every device (ADR 083). */
export const builtinViewId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`builtin_view:${key}`);

/** The n-th row of a dev or test dataset (`@cinnabar/core/seed`, ADR 050): the same ids on every run. */
export const seedRowId = (storage: Pick<StorageAdapter, 'idFromString'>, dataset: string, n: number) => storage.idFromString(`seed:${dataset}:${n}`);

// Deterministic ids (`docs/architecture.md` §4 rule 8, R-55): rows every device must write under the
// same id, from the same inputs. Each formula is permanent once synced: changing one splits a row
// into two across devices, so `ids.test.ts` pins every formula to fixed ids. Nothing else derives an
// id from a string (signature `id-formula`).
import type { PropId } from '@cinnabar/filter';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';

/** [DATA-21] A task's value for one property: one row per (task, property). */
export const taskPropId = (ctx: CoreContext, taskId: string, propertyId: PropId) => ctx.storage.idFromString(`task_prop:${taskId}:${propertyId}`);

/** [DATA-25] One tag on a task: one row per (task, tag). */
export const taskTagId = (ctx: CoreContext, taskId: string, tag: string) => ctx.storage.idFromString(`task_tag:${taskId}:${tag}`);

/** [DATA-40] One chosen option of a multi-select on a task: one row per (task, property, option). */
export const taskOptionId = (ctx: CoreContext, taskId: string, propertyId: PropId, optionId: string) =>
  ctx.storage.idFromString(`task_option:${taskId}:${propertyId}:${optionId}`);

/** [DATA-27] A synced setting: one row per key. */
export const settingId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`setting:${key}`);

/** [VIEW-02] A built-in view, the same on every device (ADR 083). */
export const builtinViewId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`builtin_view:${key}`);

/** The n-th row of a dev or test dataset (`@cinnabar/core/seed`, ADR 050): the same ids on every run. */
export const seedRowId = (storage: Pick<StorageAdapter, 'idFromString'>, dataset: string, n: number) => storage.idFromString(`seed:${dataset}:${n}`);

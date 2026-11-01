// [DATA-40] A multi-select value as rows: one `task_option` row per chosen option, so two devices
// adding and removing different options of one task at once both keep their edits (ADR 084 decision 6,
// ADR 087 decision 6). The only module that reads or writes the table, besides the `tasks_v` projection
// and the export.
import type { PropId } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { taskOptionId, taskPropId } from './ids';
import { deleted, isLiveRow, notDeleted, revived } from './lifecycle';
import type { Tx } from './tx';
import { groupBy } from './group-by';
import { readAheadTx } from './chunks';

/** One property of one task. */
interface Slot {
  taskId: string;
  propertyId: PropId;
}

/**
 * The options the task holds itself for the property: its live rows as stored, with this step's
 * earlier writes over them, so a second plan for them in one step that differs from the first is a
 * write `Tx` refuses (ADR 157), not one that silently keeps the first.
 */
async function liveOptions(tx: Tx, ctx: CoreContext, s: Slot): Promise<Set<string>> {
  const stored = await ctx.storage.query<{ id: string; option_id: string; isDeleted: number | null }>({
    sql: 'SELECT id, option_id, isDeleted FROM task_option WHERE task_id = ? AND property_id = ?',
    params: [s.taskId, s.propertyId],
  });
  const written = tx.written('task_option');
  const live = new Set<string>();
  for (const r of stored) if (isLiveRow('task_option', { ...r, ...written.get(r.id)?.values })) live.add(r.option_id);
  for (const { values, created } of written.values()) {
    if (created && values.task_id === s.taskId && values.property_id === s.propertyId && isLiveRow('task_option', values)) live.add(String(values.option_id));
  }
  return live;
}

/**
 * [DATA-40] Makes the task's own options for the property exactly `options` (none: it holds no value
 * and inherits, [DATA-31]): each chosen row live (the same row again when chosen before, [DATA-25]'s
 * rule), the others deleted, and a value left in its `task_prop` row (a select's, from before a type
 * change) cleared, so it can't come back.
 * Writes only what changes.
 */
export async function writeOptionRows(tx: Tx, ctx: CoreContext, s: Slot & { options: readonly string[] }): Promise<void> {
  await writeRows(tx, ctx, s);
  await clearPropValue(tx, ctx, s);
}

/**
 * Deletes the task's own option rows for the property, leaving its `task_prop` row to the caller: a
 * value written in another type's form, which writes that row itself, once (ADR 157).
 */
export async function clearOptionRows(tx: Tx, ctx: CoreContext, s: Slot): Promise<void> {
  await writeRows(tx, ctx, { ...s, options: [] });
}

/** Makes the task's live option rows for the property exactly `options`, writing only what changes. */
async function writeRows(tx: Tx, ctx: CoreContext, s: Slot & { options: readonly string[] }): Promise<void> {
  const next = new Set(s.options);
  const current = await liveOptions(tx, ctx, s);
  const row = (option: string, lifecycle: Row) => ({ task_id: s.taskId, property_id: s.propertyId, option_id: option, ...lifecycle });
  for (const o of next) if (!current.has(o)) await tx.upsert('task_option', taskOptionId(ctx, s.taskId, s.propertyId, o), row(o, revived('task_option')));
  for (const o of current) if (!next.has(o)) await tx.upsert('task_option', taskOptionId(ctx, s.taskId, s.propertyId, o), row(o, deleted('task_option')));
}

/** Clears the value in the task's `task_prop` row for the property, if it holds one (a select's option, or a value in the wrong form). */
async function clearPropValue(tx: Tx, ctx: CoreContext, s: Slot): Promise<void> {
  const id = taskPropId(ctx, s.taskId, s.propertyId);
  const [stored] = await ctx.storage.query<{ value: string | null }>({ sql: 'SELECT value FROM task_prop WHERE id = ?', params: [id] });
  const written = tx.written('task_prop').get(id)?.values;
  const value = written && 'value' in written ? written.value : stored?.value;
  if (value != null) await tx.update('task_prop', id, { value: null });
}

/**
 * [DATA-40] Every task's own options for the property, from its live rows, each list in the order of
 * `options` (the property's), an option it no longer has last; tasks without rows are absent. `where`
 * narrows the rows by their `task_id` (the caller's SQL condition, such as live tasks only).
 */
export async function optionLists(
  ctx: CoreContext, p: { id: PropId; options: readonly { id: string }[] }, o: { where?: string } = {},
): Promise<Map<string, string[]>> {
  const rows = await ctx.storage.query<{ task_id: string; option_id: string }>({
    sql: `SELECT task_id, option_id FROM task_option WHERE property_id = ? AND ${notDeleted()} ${o.where ?? ''} ORDER BY task_id, option_id`,
    params: [p.id],
  });
  const rank = new Map(p.options.map((o, i) => [o.id, i]));
  const out = groupBy(rows, (r) => r.task_id, (r) => r.option_id);
  for (const list of out.values()) list.sort((a, b) => (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size));
  return out;
}

/** [PROP-12] Deletes every row of the property's values, as deleting the property does. */
export async function deleteOptionRows(tx: Tx, ctx: CoreContext, propertyId: PropId): Promise<void> {
  const rows = await ctx.storage.query<{ id: string }>({ sql: `SELECT id FROM task_option WHERE property_id = ? AND ${notDeleted()} ORDER BY id`, params: [propertyId] });
  await readAheadTx(tx, ctx, 'task_option', rows.map((r) => r.id)); // B-86
  for (const r of rows) await tx.update('task_option', r.id, deleted('task_option'));
}

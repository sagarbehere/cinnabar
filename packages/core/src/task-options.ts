// [DATA-40] A multi-select value as rows: one `task_option` row per chosen option, so two devices
// adding and removing different options of one task at once both keep their edits (ADR 084 decision 6,
// ADR 087 decision 6). The only module that reads or writes the table, besides the `tasks_v` projection
// and the export.
import type { PropId, PropertyType } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { taskOptionId, taskPropId } from './ids';
import { deleted, isLiveRow, notDeleted, revived } from './lifecycle';
import type { Tx } from './tx';
import { groupBy } from './group-by';
import { inChunks, readAheadTx, rowsWithIds } from './chunks';

/** One property of one task; `read`, the property's rows read once for a step that writes many tasks' (B-88). */
interface Slot {
  taskId: string;
  propertyId: PropId;
  read?: PropertyRows | undefined;
}

/**
 * A property's stored rows, read once: each task's option rows, the `task_prop` rows by id, and the option rows the step
 * may create for each task (`planned`: the step writes no other, so they are the only ones its earlier writes can have made).
 */
export interface PropertyRows {
  options: ReadonlyMap<string, readonly Row[]>;
  props: ReadonlyMap<string, Row>;
  planned: ReadonlyMap<string, readonly string[]>;
}

/**
 * B-88: the slots' tasks' `task_option` and `task_prop` rows for a property, read in two queries per `IN_CHUNK` for a step
 * that writes many tasks' values (a type change; B-98: a selection's Clear, add or toggle), and read ahead in it: the rows
 * it may write, each task's `task_prop` row and a row per option it is given (`slots`), then need no query of their own.
 * Not one per task: a property set on 5,000 tasks was some 15,000 queries, a Clear on 10,000 selected 22,017 (58 s).
 */
export async function readPropertyRowsTx(
  tx: Tx,
  ctx: CoreContext,
  propertyId: PropId,
  slots: readonly { taskId: string; options: readonly string[] }[],
): Promise<PropertyRows> {
  const tasks = [...new Set(slots.map((s) => s.taskId))];
  const optionRows = await inChunks(tasks, (chunk, marks) =>
    ctx.storage.query<Row>({
      sql: `SELECT * FROM task_option WHERE property_id = ? AND task_id IN (${marks})`,
      params: [propertyId, ...chunk],
    }),
  );
  const propRows = await rowsWithIds(
    ctx,
    'task_prop',
    tasks.map((t) => taskPropId(ctx, t, propertyId)),
  );
  const props = new Map(propRows.map((r) => [String(r.id), r]));
  tx.readAhead(
    'task_option',
    [
      ...optionRows.map((r) => String(r.id)),
      ...slots.flatMap((s) => s.options.map((o) => taskOptionId(ctx, s.taskId, propertyId, o))),
    ],
    optionRows,
  );
  tx.readAhead('task_prop', [...props.keys(), ...slots.map((s) => taskPropId(ctx, s.taskId, propertyId))], propRows);
  return {
    options: groupBy(
      optionRows,
      (r) => String(r.task_id),
      (r) => r,
    ),
    props,
    planned: new Map(slots.map((s) => [s.taskId, s.options])),
  };
}

/**
 * The options the task holds itself for the property: its live rows as stored, with this step's
 * earlier writes over them, so a second plan for them in one step that differs from the first is a
 * write `Tx` refuses (ADR 157), not one that silently keeps the first.
 */
async function liveOptions(tx: Tx, ctx: CoreContext, s: Slot): Promise<Set<string>> {
  const stored: readonly Row[] = s.read
    ? (s.read.options.get(s.taskId) ?? [])
    : await ctx.storage.query<Row>({
        sql: 'SELECT id, option_id, isDeleted FROM task_option WHERE task_id = ? AND property_id = ?',
        params: [s.taskId, s.propertyId],
      });
  const live = new Set<string>();
  for (const r of stored)
    if (isLiveRow('task_option', { ...r, ...tx.writtenRow('task_option', String(r.id))?.values }))
      live.add(String(r.option_id));
  // Rows this step made for the slot: with the rows read once, only those planned, row by row (not every row written, for every task: B-98)
  const made = s.read
    ? (s.read.planned.get(s.taskId) ?? []).flatMap((o) => {
        const w = tx.writtenRow('task_option', taskOptionId(ctx, s.taskId, s.propertyId, o));
        return w ? [w] : [];
      })
    : [...tx.written('task_option').values()].filter(
        (w) => w.values.task_id === s.taskId && w.values.property_id === s.propertyId,
      );
  for (const { values, created } of made)
    if (created && isLiveRow('task_option', values)) live.add(String(values.option_id));
  return live;
}

/**
 * [DATA-40] Makes the task's own options for the property exactly `options` (none: it holds no value
 * and inherits, [DATA-31]): each chosen row live (the same row again when chosen before, [DATA-25]'s
 * rule), the others deleted, and a value left in its `task_prop` row (a select's, from before a type
 * change) cleared, so it can't come back.
 * Writes only what changes.
 */
export async function writeOptionRows(
  tx: Tx,
  ctx: CoreContext,
  s: Slot & { options: readonly string[] },
): Promise<void> {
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
  const row = (option: string, lifecycle: Row) => ({
    task_id: s.taskId,
    property_id: s.propertyId,
    option_id: option,
    ...lifecycle,
  });
  for (const o of next)
    if (!current.has(o))
      await tx.upsert('task_option', taskOptionId(ctx, s.taskId, s.propertyId, o), row(o, revived('task_option')));
  for (const o of current)
    if (!next.has(o))
      await tx.upsert('task_option', taskOptionId(ctx, s.taskId, s.propertyId, o), row(o, deleted('task_option')));
}

/** Clears the value in the task's `task_prop` row for the property, if it holds one (a select's option, or a value in the wrong form). */
async function clearPropValue(tx: Tx, ctx: CoreContext, s: Slot): Promise<void> {
  const id = taskPropId(ctx, s.taskId, s.propertyId);
  const [stored] = s.read
    ? [s.read.props.get(id) as { value: string | null } | undefined]
    : await ctx.storage.query<{ value: string | null }>({
        sql: 'SELECT value FROM task_prop WHERE id = ?',
        params: [id],
      });
  const written = tx.writtenRow('task_prop', id)?.values;
  const value = written && 'value' in written ? written.value : stored?.value;
  if (value != null) await tx.update('task_prop', id, { value: null });
}

/**
 * [DATA-40] Every task's own options for the property, from its live rows, each list in the order of
 * `options` (the property's), an option it no longer has last; tasks without rows are absent. `where`
 * narrows the rows by their `task_id` (the caller's SQL condition, such as live tasks only).
 */
export async function optionLists(
  ctx: CoreContext,
  p: { id: PropId; options: readonly { id: string }[] },
  o: { where?: string } = {},
): Promise<Map<string, string[]>> {
  const rows = await ctx.storage.query<{ task_id: string; option_id: string }>({
    sql: `SELECT task_id, option_id FROM task_option WHERE property_id = ? AND ${notDeleted()} ${o.where ?? ''} ORDER BY task_id, option_id`,
    params: [p.id],
  });
  const rank = new Map(p.options.map((o, i) => [o.id, i]));
  const out = groupBy(
    rows,
    (r) => r.task_id,
    (r) => r.option_id,
  );
  for (const list of out.values()) list.sort((a, b) => (rank.get(a) ?? rank.size) - (rank.get(b) ?? rank.size));
  return out;
}

/** [PROP-12] Deletes every row of the property's values, as deleting the property does. */
export async function deleteOptionRows(tx: Tx, ctx: CoreContext, propertyId: PropId): Promise<void> {
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task_option WHERE property_id = ? AND ${notDeleted()} ORDER BY id`,
    params: [propertyId],
  });
  await readAheadTx(
    tx,
    ctx,
    'task_option',
    rows.map((r) => r.id),
  ); // B-86
  for (const r of rows) await tx.update('task_option', r.id, deleted('task_option'));
}

/**
 * [DATA-40] The options a value in `type`'s form is written as, a row each (ADR 087); null when its type isn't written
 * as rows. Unset (null or undefined) is no options. A value that didn't convert is `writeInForm`'s to tell (R-356).
 */
export function optionRowsOf(type: PropertyType, next: unknown): readonly string[] | null {
  if (type !== 'multi_select') return null;
  return Array.isArray(next) ? (next as string[]) : [];
}

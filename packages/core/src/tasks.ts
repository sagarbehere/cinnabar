// Task mutations. Each writes into a Tx so a command can combine several into one undo step.
import { DATE_FIELDS, isFlagField, isIsoDate, literalProblem, normalizeTag, STATUS_VALUES, tagProblem, type FlagField } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { taskPropId, taskTagId } from './ids';
import { notDeleted, taskIs, trashed } from './lifecycle';
import { appendKey, taskPositionKey, type Position } from './ordering';
import { allProperties, descendantIds, type PropertyDef, type Schema } from './query';
import { inheritedFields } from './settings';
import { writeOptionRows } from './task-options';
import { Tx, type ChangeSet } from './tx';

export type Status = (typeof STATUS_VALUES)[number];

/** The task's own fields a patch writes, each checked by `taskFieldProblem`. */
export const TASK_FIELDS = ['title', 'notes', 'status', ...DATE_FIELDS, 'do_time'] as const;
/** The task columns `updateTaskTx` writes. */
export type TaskField = (typeof TASK_FIELDS)[number];
export type TaskPatch = Partial<Record<TaskField, string | null>>;

export interface NewTask extends TaskPatch {
  title: string;
  parentId?: string | null;
  position?: Position;
  tags?: readonly string[];
  /** Custom property values by key. */
  props?: Readonly<Record<string, unknown>>;
  /** [DATA-28] Own Inbox value (unset: inherit from the parent). */
  inbox?: boolean;
  /** [DATA-30] Own Someday value. */
  someday?: boolean;
}

// ---------------------------------------------------------------------------
// Validation ([DATA-02], [DATA-05], [DATA-06], [DATA-08], [DATA-10])

/**
 * What a task field's value needs, or null when it can hold it ([DATA-05], [DATA-10]): the one check of
 * each field, for every write and for an import ([EXP-09], ADR 088). `v` is the value as stored.
 */
export function taskFieldProblem(field: TaskField, v: string | null): string | null {
  switch (field) {
    case 'title':
      return !v || !v.trim() ? 'A task needs a title.' : null;
    case 'status':
      return !v || !(STATUS_VALUES as readonly string[]).includes(v) ? 'Status must be open or done.' : null;
    case 'do_date':
    case 'due_date':
    case 'deadline':
      return v !== null && !isIsoDate(v) ? `${field} must be a date in YYYY-MM-DD form.` : null;
    case 'do_time':
      return v !== null && literalProblem('time', v) ? `The do time needs ${literalProblem('time', v)}.` : null;
    case 'notes':
      return null;
  }
}

function validatePatch(patch: TaskPatch): Row {
  const out: Row = {};
  for (const field of TASK_FIELDS) {
    const raw = patch[field];
    if (raw === undefined) continue;
    const v = typeof raw === 'string' ? raw : null;
    const problem = taskFieldProblem(field, v);
    if (problem) throw new CoreError(problem);
    out[field] = field === 'title' ? (v as string).trim() : v;
  }
  return out;
}

/**
 * What a stored tag needs, or null ([DATA-08], [DATA-38]): normalised, and one word. An import asks it
 * of every tag in the file ([EXP-09], ADR 088).
 */
export function storedTagProblem(tag: string): string | null {
  if (!normalizeTag(tag)) return 'A tag can’t be empty.';
  if (normalizeTag(tag) !== tag) return `A tag is stored lowercase, without “#” (“${normalizeTag(tag)}”).`;
  const problem = tagProblem(tag);
  return problem ? `A tag can’t contain ${problem}.` : null;
}

/** [DATA-08] "#Work" → "work" (filter's `normalizeTag`), refusing a tag with nothing left. */
export function normalizeTagOrThrow(tag: string): string {
  const t = normalizeTag(tag);
  if (!t) throw new CoreError('A tag can’t be empty.');
  return t;
}

/** Whether some task (in the Trash or not) has this tag. */
export async function tagExists(ctx: CoreContext, tag: string): Promise<boolean> {
  const rows = await ctx.storage.query<{ n: number }>({ sql: `SELECT 1 AS n FROM task_tag WHERE tag = ? AND ${notDeleted()} LIMIT 1`, params: [tag] });
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Mutations

/** A task that isn't deleted, as stored; throws when there is none. */
export async function liveTask(ctx: CoreContext, id: string): Promise<Row> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM task WHERE id = ? AND ${taskIs('live')}`, params: [id] });
  if (!row) throw new CoreError('That task doesn’t exist.');
  return row;
}

/** [DATA-09] records who changed the task. */
const touch = (tx: Tx, ctx: CoreContext, id: string) => tx.update('task', id, { updated_by: ctx.device });

export async function createTaskTx(tx: Tx, ctx: CoreContext, schema: Schema, input: NewTask): Promise<string> {
  const parentId = input.parentId ?? null;
  if (parentId !== null) await liveTask(ctx, parentId);
  const fields = validatePatch({ status: 'open', ...input });
  if (fields.status !== 'open') fields.completed_at = ctx.clock.now();
  const id = ctx.ids();
  tx.insert('task', {
    parent_id: parentId,
    order_key: await taskPositionKey(tx, ctx, { parent: parentId, position: input.position ?? 'last', id }),
    notes: null, do_date: null, do_time: null, due_date: null, deadline: null, completed_at: null, recurrence: null,
    inbox: input.inbox === undefined ? null : input.inbox ? 1 : 0,
    someday: input.someday === undefined ? null : input.someday ? 1 : 0,
    ...fields,
    created_at: ctx.clock.now(), // [DATA-35]
    created_by: ctx.device,
    updated_by: ctx.device,
  }, id);
  for (const tag of input.tags ?? []) await addTagTx(tx, ctx, id, tag, { touch: false });
  for (const [key, value] of Object.entries(input.props ?? {})) await setPropertyTx(tx, ctx, schema, id, key, value, { touch: false });
  return id;
}

export async function updateTaskTx(tx: Tx, ctx: CoreContext, id: string, patch: TaskPatch): Promise<void> {
  const current = await liveTask(ctx, id);
  const fields = validatePatch(patch);
  // [DATA-07] completed_at follows status: set when leaving open, cleared on reopen.
  if (fields.status !== undefined && fields.status !== current.status) {
    if (fields.status === 'open') fields.completed_at = null;
    else if (current.status === 'open') fields.completed_at = ctx.clock.now();
  }
  await tx.update('task', id, { ...fields, updated_by: ctx.device });
}

export async function addTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string, o = { touch: true }): Promise<void> {
  const t = normalizeTagOrThrow(tag);
  // [DATA-38] One word; a tag made before the rule still works while some task has it.
  const problem = tagProblem(t);
  if (problem && !(await tagExists(ctx, t))) throw new CoreError(`A tag can’t contain ${problem}.`);
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 0 });
  if (o.touch) await touch(tx, ctx, taskId);
}

export async function removeTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const t = normalizeTagOrThrow(tag);
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 1 });
  await touch(tx, ctx, taskId);
}

export async function tagsOf(ctx: CoreContext, taskId: string): Promise<string[]> {
  const rows = (await ctx.storage.query({
    sql: `SELECT tag FROM task_tag WHERE task_id = ? AND ${notDeleted()} ORDER BY tag`,
    params: [taskId],
  })) as { tag: string }[];
  return rows.map((r) => r.tag);
}

export async function setTagsTx(tx: Tx, ctx: CoreContext, taskId: string, tags: readonly string[]): Promise<void> {
  const next = new Set(tags.map(normalizeTagOrThrow));
  const current = new Set(await tagsOf(ctx, taskId));
  for (const t of next) if (!current.has(t)) await addTagTx(tx, ctx, taskId, t, { touch: false });
  for (const t of current) if (!next.has(t)) await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 1 });
  await touch(tx, ctx, taskId);
}

/**
 * What a value of `p` needs, or null when it is one ([FILT-17], [DATA-12]: one rule per type, shared with
 * filters through `literalProblem`; a multi-select is a list of them). Every write asks it, and an import
 * of every value in the file ([EXP-09]).
 */
export function valueProblem(p: Pick<PropertyDef, 'name' | 'type' | 'options'>, value: unknown): string | null {
  const multi = p.type === 'multi_select';
  if (multi && !Array.isArray(value)) return `${p.name} needs a list of its options.`;
  const problem = (multi ? (value as unknown[]) : [value]).map((v) => literalProblem(p.type, v, p.options)).find((x) => x !== null);
  return problem ? `${p.name} needs ${problem}.` : null;
}

function encodePropertyValue(p: PropertyDef, value: unknown): SqlValue {
  if (value === null || value === undefined) return null;
  const problem = valueProblem(p, value);
  if (problem) throw new CoreError(problem);
  return JSON.stringify(value);
}

/** [DATA-20]–[DATA-22] one row per (task, property), addressed by the property's id; [DATA-40] a multi-select's options as rows. */
export async function setPropertyTx(
  tx: Tx, ctx: CoreContext, schema: Schema, taskId: string, key: string, value: unknown, o = { touch: true },
): Promise<void> {
  const p = schema.properties.find((x) => x.key === key);
  if (!p) throw new CoreError(`There’s no property "${key}".`);
  const encoded = encodePropertyValue(p, value);
  // [DATA-40] a multi-select is stored as one row per chosen option (ADR 087)
  if (p.type === 'multi_select') await writeOptionRows(tx, ctx, { taskId, propertyId: p.id, options: (value ?? []) as string[] });
  else await tx.upsert('task_prop', taskPropId(ctx, taskId, p.id), { task_id: taskId, property_id: p.id, value: encoded, isDeleted: 0 });
  if (o.touch) await touch(tx, ctx, taskId);
}

/** [TREE-02], [TREE-03], [TREE-04], [TREE-07] */
export async function moveTaskTx(tx: Tx, ctx: CoreContext, id: string, parentId: string | null, position: Position = 'last'): Promise<void> {
  const current = await liveTask(ctx, id);
  if (parentId !== null) {
    await liveTask(ctx, parentId);
    if (parentId === id || (await descendantIds(ctx, id)).includes(parentId)) {
      throw new CoreError('A task can’t be moved into its own subtree.');
    }
  }
  const moved = ((current.parent_id as string | null) ?? null) !== parentId;
  const flags = moved ? await rebasedFlags(ctx, id, parentId) : null;
  await tx.update('task', id, { parent_id: parentId, order_key: await taskPositionKey(tx, ctx, { parent: parentId, position, id }), updated_by: ctx.device, ...flags?.task });
  for (const [propertyId, value] of flags?.props ?? []) {
    await tx.upsert('task_prop', taskPropId(ctx, id, propertyId), { task_id: id, property_id: propertyId, value, isDeleted: 0 });
  }
}

/** The inherited yes/no fields: built-in ones switched on, and yes/no properties marked inherited. */
async function inheritedFlags(ctx: CoreContext): Promise<{ builtin: string[]; props: string[] }> {
  const builtin = (await inheritedFields(ctx)).filter(isFlagField);
  const props = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM property_def WHERE ${notDeleted()} AND type = 'boolean' AND inherited = 1`,
    params: [],
  });
  return { builtin, props: props.map((p) => p.id) };
}

/** A task's own value for a field, or its nearest ancestor's ([DATA-31]). */
async function inheritedValue(ctx: CoreContext, id: string, own: string): Promise<SqlValue> {
  const [row] = await ctx.storage.query<{ v: SqlValue }>({
    sql: `WITH RECURSIVE up(id, parent_id, v, n) AS (
            SELECT t.id, t.parent_id, ${own}, 0 FROM task t WHERE t.id = ?
            UNION ALL
            SELECT t.id, t.parent_id, ${own}, up.n + 1 FROM up JOIN task t ON t.id = up.parent_id
              WHERE up.v IS NULL AND up.n < 256 AND ${taskIs('live', 't')}
          ) SELECT v FROM up WHERE v IS NOT NULL ORDER BY n LIMIT 1`,
    params: [id],
  });
  return row?.v ?? null;
}

/**
 * [TREE-15] A task moved under a new parent takes that branch's yes/no values (its own are
 * cleared); moved to the top level, it keeps what it had (its effective values become its own).
 * Dates and other values are never touched by a move (OQ-17).
 */
async function rebasedFlags(ctx: CoreContext, id: string, parentId: string | null) {
  const { builtin, props } = await inheritedFlags(ctx);
  const task: Row = {};
  const propValues: [string, SqlValue][] = [];
  const propOwn = (propertyId: string) => `(SELECT v.value FROM task_prop v WHERE v.task_id = t.id AND v.property_id = '${propertyId.replace(/'/g, "''")}' AND ${notDeleted('v')})`;
  for (const f of builtin) task[f] = parentId === null ? await inheritedValue(ctx, id, `t.${f}`) : null;
  for (const p of props) propValues.push([p, parentId === null ? await inheritedValue(ctx, id, propOwn(p)) : null]);
  return { task, props: propValues };
}

/** Sets a task's own value for a built-in yes/no field (`inbox`, `someday`); null inherits again. */
export async function setFlagTx(tx: Tx, ctx: CoreContext, id: string, field: FlagField, value: boolean | null): Promise<void> {
  await liveTask(ctx, id);
  await tx.update('task', id, { [field]: value === null ? null : value ? 1 : 0, updated_by: ctx.device });
}

/** Open tasks below this one; the number in "Complete all N subtasks?" ([TREE-11]). */
export async function openDescendantIds(ctx: CoreContext, id: string): Promise<string[]> {
  const ids = await descendantIds(ctx, id);
  if (ids.length === 0) return [];
  const rows = (await ctx.storage.query({
    sql: `SELECT id FROM task WHERE status = 'open' AND ${taskIs('live')} AND id IN (${ids.map(() => '?').join(', ')})`,
    params: ids,
  })) as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * [TREE-11] Completing a task: its open subtasks too when `subtasks` is "all" (the caller must
 * choose; ADR 077's `completeTasks` asks). [TREE-12] Completing the last open child never completes its parent.
 */
export async function completeTaskTx(tx: Tx, ctx: CoreContext, id: string, o: { subtasks: 'all' | 'only-this' }): Promise<void> {
  await updateTaskTx(tx, ctx, id, { status: 'done' });
  if (o.subtasks === 'all') {
    for (const child of await openDescendantIds(ctx, id)) await updateTaskTx(tx, ctx, child, { status: 'done' });
  }
}

export const reopenTaskTx = (tx: Tx, ctx: CoreContext, id: string) => updateTaskTx(tx, ctx, id, { status: 'open' });

/** [TREE-13] Moves a task and its subtree to the Trash, with one `deleted_at` for all of it ([DATA-37]). */
export async function deleteTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  await liveTask(ctx, id);
  const deletedAt = ctx.clock.now();
  for (const t of [id, ...(await descendantIds(ctx, id))]) await tx.update('task', t, { ...trashed(deletedAt), updated_by: ctx.device });
}

/**
 * A task in the Trash and the subtasks deleted with it (the same `deleted_at`, [TREE-16]), top
 * first, with that `deleted_at`. Subtasks deleted earlier on their own aren't part of it.
 */
export async function trashedBranch(ctx: CoreContext, id: string): Promise<{ ids: string[]; deletedAt: string | null }> {
  const rows = await ctx.storage.query<{ id: string; deleted_at: string | null }>({
    sql: `WITH RECURSIVE branch(id, deleted_at) AS (
            SELECT id, deleted_at FROM task WHERE id = ? AND ${taskIs('trash')}
            UNION SELECT c.id, c.deleted_at FROM task c JOIN branch b ON c.parent_id = b.id
              WHERE ${taskIs('trash', 'c')} AND c.deleted_at IS b.deleted_at)
          SELECT id, deleted_at FROM branch`,
    params: [id],
  });
  if (!rows.length) throw new CoreError('That task isn’t in the Trash.');
  return { ids: rows.map((r) => r.id), deletedAt: rows[0]?.deleted_at ?? null };
}

/** [UI-63] One row of the Trash: a deleted branch. */
export interface TrashItem {
  id: string;
  title: string;
  /** Null for tasks deleted before the Trash existed ("Deleted earlier"). */
  deletedAt: string | null;
  /** Subtasks deleted with it. */
  subtasks: number;
}

/**
 * [UI-63] What the Trash lists: each deleted branch once, newest first, undated ones last. A task
 * is a row of its own unless its parent is in the Trash from the same deletion.
 */
export async function listTrash(ctx: CoreContext): Promise<TrashItem[]> {
  const rows = await ctx.storage.query<{ id: string; title: string; deleted_at: string | null; subtasks: number }>({
    sql: `WITH RECURSIVE
            top(id) AS (
              SELECT t.id FROM task t LEFT JOIN task p ON p.id = t.parent_id
              WHERE ${taskIs('trash', 't')}
                AND NOT (p.id IS NOT NULL AND ${taskIs('trash', 'p')} AND p.deleted_at IS t.deleted_at)),
            branch(top, id, deleted_at) AS (
              SELECT t.id, t.id, t.deleted_at FROM task t JOIN top ON top.id = t.id
              UNION SELECT b.top, c.id, c.deleted_at FROM task c JOIN branch b ON c.parent_id = b.id
                WHERE ${taskIs('trash', 'c')} AND c.deleted_at IS b.deleted_at)
          SELECT t.id, t.title, t.deleted_at, (SELECT count(*) - 1 FROM branch b WHERE b.top = t.id) AS subtasks
          FROM task t JOIN top ON top.id = t.id
          ORDER BY t.deleted_at IS NULL, t.deleted_at DESC, t.title, t.id`,
    params: [],
  });
  return rows.map((r) => ({ id: r.id, title: String(r.title ?? ''), deletedAt: r.deleted_at ?? null, subtasks: Number(r.subtasks) }));
}

// ---------------------------------------------------------------------------
// Property definitions ([DATA-11], [DATA-12]); their writes are operations (`operations/properties.ts`).

/** The order key of a new property `id`: after every other (ADR 081). */
export const nextPropertyOrder = (schema: Schema, id: string): string => appendKey(allProperties(schema).at(-1)?.order_key ?? null, id);

/** Runs `fn` in a transaction and commits it as one change set. */
export async function inTx(ctx: CoreContext, fn: (tx: Tx) => Promise<void>): Promise<ChangeSet> {
  const tx = new Tx(ctx);
  await fn(tx);
  return tx.commit();
}

/** Where a dragged task lands relative to a target row. */
export type DropPlacement = 'before' | 'after' | 'inside';

/**
 * [TREE-06] Plans a drop in the list. With a manual sort a task can land between siblings;
 * with any other sort only the parent can change, so every drop means "child of the target".
 * [TREE-03] Dropping into its own subtree is rejected by the move itself.
 */
export async function planListDrop(
  ctx: CoreContext, targetId: string, placement: DropPlacement, manualSort: boolean,
): Promise<{ parentId: string | null; position: Position }> {
  if (!manualSort || placement === 'inside') return { parentId: targetId, position: 'last' };
  const target = await liveTask(ctx, targetId);
  const parentId = (target.parent_id as string | null) ?? null;
  return { parentId, position: placement === 'before' ? { before: targetId } : { after: targetId } };
}

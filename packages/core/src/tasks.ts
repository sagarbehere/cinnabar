// Task mutations. Each writes into a Tx so a command can combine several into one undo step.
import { isIsoDate, isValidPropertyKey, STATUS_VALUES } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { generateKeyBetween } from 'fractional-indexing';
import { CoreError, type CoreContext } from './context';
import { descendantIds, type PropertyDef, type Schema } from './query';
import { inheritedFields } from './settings';
import { Tx, type ChangeSet } from './tx';

export type Status = (typeof STATUS_VALUES)[number];
export type Position = 'first' | 'last' | { before: string } | { after: string };

export const TASK_FIELDS = ['title', 'notes', 'status', 'do_date', 'do_time', 'due_date', 'deadline'] as const;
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

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function validatePatch(patch: TaskPatch): Row {
  const out: Row = {};
  for (const [field, raw] of Object.entries(patch) as [TaskField, string | null | undefined][]) {
    if (raw === undefined) continue;
    const v = typeof raw === 'string' ? raw : null;
    switch (field) {
      case 'title':
        if (!v || !v.trim()) throw new CoreError('A task needs a title.');
        out.title = v.trim();
        break;
      case 'status':
        if (!v || !(STATUS_VALUES as readonly string[]).includes(v)) throw new CoreError('Status must be open or done.');
        out.status = v;
        break;
      case 'do_date':
      case 'due_date':
      case 'deadline':
        if (v !== null && !isIsoDate(v)) throw new CoreError(`${field} must be a date in YYYY-MM-DD form.`);
        out[field] = v;
        break;
      case 'do_time':
        if (v !== null && !TIME_RE.test(v)) throw new CoreError('The time must be HH:MM.');
        out.do_time = v;
        break;
      case 'notes':
        out.notes = v;
        break;
    }
  }
  return out;
}

/** [DATA-08] "#Work" → "work". */
export function normalizeTag(tag: string): string {
  const t = tag.trim().replace(/^#+/, '').toLowerCase();
  if (!t) throw new CoreError('A tag can’t be empty.');
  return t;
}

/** [DATA-38] The characters a tag may not contain: the filter language's `#tag` stops at them. */
const NOT_IN_TAG = /[\s,()&|!#[\]"]/;

/**
 * [DATA-38] What's wrong with a tag, or null: "a space", "“&”". The tag is normalised first
 * ([DATA-08]), so a leading `#` is fine.
 */
export function tagProblem(tag: string): string | null {
  const t = tag.trim().replace(/^#+/, '');
  const bad = NOT_IN_TAG.exec(t)?.[0];
  if (bad === undefined) return null;
  return /\s/.test(bad) ? 'a space' : `“${bad}”`;
}

/** Whether some task (in the Trash or not) has this tag. */
export async function tagExists(ctx: CoreContext, tag: string): Promise<boolean> {
  const rows = await ctx.storage.query<{ n: number }>({ sql: 'SELECT 1 AS n FROM task_tag WHERE tag = ? AND isDeleted IS NOT 1 LIMIT 1', params: [tag] });
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Ids of per-value rows ([DATA-21], [DATA-25])

export const taskPropId = (ctx: CoreContext, taskId: string, propertyId: string) => ctx.storage.idFromString(`task_prop:${taskId}:${propertyId}`);
export const taskTagId = (ctx: CoreContext, taskId: string, tag: string) => ctx.storage.idFromString(`task_tag:${taskId}:${tag}`);

// ---------------------------------------------------------------------------
// Sibling order ([TREE-05], [TREE-07])

async function siblings(ctx: CoreContext, parentId: string | null, exclude?: string) {
  const rows = (await ctx.storage.query({
    sql: `SELECT id, order_key FROM task WHERE isDeleted IS NOT 1 AND ${parentId === null ? 'parent_id IS NULL' : 'parent_id = ?'} ORDER BY order_key, id`,
    params: parentId === null ? [] : [parentId],
  })) as { id: string; order_key: string }[];
  return rows.filter((r) => r.id !== exclude);
}

const between = (a: string | null, b: string | null) => (a !== null && b !== null && a >= b ? generateKeyBetween(a, null) : generateKeyBetween(a, b));

async function orderKeyFor(ctx: CoreContext, parentId: string | null, position: Position, exclude?: string): Promise<string> {
  const sibs = await siblings(ctx, parentId, exclude);
  const keyAt = (i: number) => sibs[i]?.order_key ?? null;
  if (position === 'last') return between(keyAt(sibs.length - 1), null);
  if (position === 'first') return between(null, keyAt(0));
  const anchor = 'before' in position ? position.before : position.after;
  const i = sibs.findIndex((s) => s.id === anchor);
  if (i === -1) throw new CoreError('That position refers to a task that isn’t a sibling.');
  return 'before' in position ? between(keyAt(i - 1), keyAt(i)) : between(keyAt(i), keyAt(i + 1));
}

// ---------------------------------------------------------------------------
// Mutations

async function liveTask(ctx: CoreContext, id: string): Promise<Row> {
  const [row] = await ctx.storage.query({ sql: 'SELECT * FROM task WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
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
  const id = tx.insert('task', {
    parent_id: parentId,
    order_key: await orderKeyFor(ctx, parentId, input.position ?? 'last'),
    notes: null, do_date: null, do_time: null, due_date: null, deadline: null, completed_at: null, recurrence: null,
    inbox: input.inbox === undefined ? null : input.inbox ? 1 : 0,
    someday: input.someday === undefined ? null : input.someday ? 1 : 0,
    ...fields,
    created_at: ctx.clock.now(), // [DATA-35]
    created_by: ctx.device,
    updated_by: ctx.device,
  });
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
  const t = normalizeTag(tag);
  // [DATA-38] One word; a tag made before the rule still works while some task has it.
  const problem = tagProblem(t);
  if (problem && !(await tagExists(ctx, t))) throw new CoreError(`A tag can’t contain ${problem}.`);
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 0 });
  if (o.touch) await touch(tx, ctx, taskId);
}

export async function removeTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const t = normalizeTag(tag);
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 1 });
  await touch(tx, ctx, taskId);
}

export async function tagsOf(ctx: CoreContext, taskId: string): Promise<string[]> {
  const rows = (await ctx.storage.query({
    sql: 'SELECT tag FROM task_tag WHERE task_id = ? AND isDeleted IS NOT 1 ORDER BY tag',
    params: [taskId],
  })) as { tag: string }[];
  return rows.map((r) => r.tag);
}

export async function setTagsTx(tx: Tx, ctx: CoreContext, taskId: string, tags: readonly string[]): Promise<void> {
  const next = new Set(tags.map(normalizeTag));
  const current = new Set(await tagsOf(ctx, taskId));
  for (const t of next) if (!current.has(t)) await addTagTx(tx, ctx, taskId, t, { touch: false });
  for (const t of current) if (!next.has(t)) await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, isDeleted: 1 });
  await touch(tx, ctx, taskId);
}

function encodePropertyValue(p: PropertyDef, value: unknown): SqlValue {
  if (value === null || value === undefined) return null;
  const bad = (what: string): never => {
    throw new CoreError(`${p.name} needs ${what}.`);
  };
  switch (p.type) {
    case 'text':
    case 'long_text':
    case 'url':
      if (typeof value !== 'string') bad('text');
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) bad('a number');
      break;
    case 'duration':
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) bad('a whole number of minutes');
      break;
    case 'date':
      if (!isIsoDate(value)) bad('a date in YYYY-MM-DD form');
      break;
    case 'boolean':
      if (typeof value !== 'boolean') bad('true or false');
      break;
    case 'select':
      // [DATA-12] values store option ids, never labels.
      if (typeof value !== 'string' || !p.options.some((o) => o.id === value)) bad('one of its options');
      break;
    case 'multi_select':
      if (!Array.isArray(value) || !value.every((v) => p.options.some((o) => o.id === v))) bad('a list of its options');
      break;
  }
  return JSON.stringify(value);
}

/** [DATA-20]–[DATA-22] one row per (task, property), addressed by the property's id. */
export async function setPropertyTx(
  tx: Tx, ctx: CoreContext, schema: Schema, taskId: string, key: string, value: unknown, o = { touch: true },
): Promise<void> {
  const p = schema.properties.find((x) => x.key === key);
  if (!p) throw new CoreError(`There’s no property "${key}".`);
  await tx.upsert('task_prop', taskPropId(ctx, taskId, p.id), {
    task_id: taskId, property_id: p.id, value: encodePropertyValue(p, value), isDeleted: 0,
  });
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
  await tx.update('task', id, { parent_id: parentId, order_key: await orderKeyFor(ctx, parentId, position, id), updated_by: ctx.device, ...flags?.task });
  for (const [propertyId, value] of flags?.props ?? []) {
    await tx.upsert('task_prop', taskPropId(ctx, id, propertyId), { task_id: id, property_id: propertyId, value, isDeleted: 0 });
  }
}

/** The inherited yes/no fields: built-in ones switched on, and yes/no properties marked inherited. */
async function inheritedFlags(ctx: CoreContext): Promise<{ builtin: string[]; props: string[] }> {
  const builtin = (await inheritedFields(ctx)).filter((f) => f === 'inbox' || f === 'someday');
  const props = await ctx.storage.query<{ id: string }>({
    sql: "SELECT id FROM property_def WHERE isDeleted IS NOT 1 AND type = 'boolean' AND inherited = 1",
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
              WHERE up.v IS NULL AND up.n < 256 AND t.isDeleted IS NOT 1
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
  const propOwn = (propertyId: string) => `(SELECT v.value FROM task_prop v WHERE v.task_id = t.id AND v.property_id = '${propertyId.replace(/'/g, "''")}' AND v.isDeleted IS NOT 1)`;
  for (const f of builtin) task[f] = parentId === null ? await inheritedValue(ctx, id, `t.${f}`) : null;
  for (const p of props) propValues.push([p, parentId === null ? await inheritedValue(ctx, id, propOwn(p)) : null]);
  return { task, props: propValues };
}

/** Sets a task's own value for a built-in yes/no field (`inbox`, `someday`); null inherits again. */
export async function setFlagTx(tx: Tx, ctx: CoreContext, id: string, field: 'inbox' | 'someday', value: boolean | null): Promise<void> {
  await liveTask(ctx, id);
  await tx.update('task', id, { [field]: value === null ? null : value ? 1 : 0, updated_by: ctx.device });
}

export async function indentTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const task = await liveTask(ctx, id);
  const sibs = await siblings(ctx, (task.parent_id as string | null) ?? null);
  const i = sibs.findIndex((s) => s.id === id);
  const previous = sibs[i - 1];
  if (!previous) throw new CoreError('There’s no task above to indent under.');
  await moveTaskTx(tx, ctx, id, previous.id, 'last');
}

/** [CMD-08] The task becomes the next sibling of its parent. */
export async function outdentTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const task = await liveTask(ctx, id);
  const parentId = task.parent_id as string | null;
  if (parentId === null) throw new CoreError('The task is already at the top level.');
  const parent = await liveTask(ctx, parentId);
  await moveTaskTx(tx, ctx, id, (parent.parent_id as string | null) ?? null, { after: parentId });
}

/** Open tasks below this one; the number in "Complete all N subtasks?" ([TREE-11]). */
export async function openDescendantIds(ctx: CoreContext, id: string): Promise<string[]> {
  const ids = await descendantIds(ctx, id);
  if (ids.length === 0) return [];
  const rows = (await ctx.storage.query({
    sql: `SELECT id FROM task WHERE status = 'open' AND isDeleted IS NOT 1 AND id IN (${ids.map(() => '?').join(', ')})`,
    params: ids,
  })) as { id: string }[];
  return rows.map((r) => r.id);
}

/**
 * [TREE-11] Completing a task with open subtasks completes them too unless `subtasks` is
 * "only-this". [TREE-12] Completing the last open child never completes its parent.
 */
export async function completeTaskTx(tx: Tx, ctx: CoreContext, id: string, o: { subtasks?: 'all' | 'only-this' } = {}): Promise<void> {
  await updateTaskTx(tx, ctx, id, { status: 'done' });
  if ((o.subtasks ?? 'all') === 'all') {
    for (const child of await openDescendantIds(ctx, id)) await updateTaskTx(tx, ctx, child, { status: 'done' });
  }
}

export const reopenTaskTx = (tx: Tx, ctx: CoreContext, id: string) => updateTaskTx(tx, ctx, id, { status: 'open' });

/** [TREE-13] Soft-deletes the task and its whole subtree. */
/** [TREE-13] Moves a task and its subtree to the Trash, with one `deleted_at` for all of it ([DATA-37]). */
export async function deleteTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  await liveTask(ctx, id);
  const deletedAt = ctx.clock.now();
  for (const t of [id, ...(await descendantIds(ctx, id))]) await tx.update('task', t, { isDeleted: 1, deleted_at: deletedAt, updated_by: ctx.device });
}

/**
 * A task in the Trash and the subtasks deleted with it (the same `deleted_at`, [TREE-16]), top
 * first. Subtasks deleted earlier on their own aren't part of it.
 */
export async function trashedBranch(ctx: CoreContext, id: string): Promise<string[]> {
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `WITH RECURSIVE branch(id, deleted_at) AS (
            SELECT id, deleted_at FROM task WHERE id = ? AND isDeleted = 1 AND purged_at IS NULL
            UNION SELECT c.id, c.deleted_at FROM task c JOIN branch b ON c.parent_id = b.id
              WHERE c.isDeleted = 1 AND c.purged_at IS NULL AND c.deleted_at IS b.deleted_at)
          SELECT id FROM branch`,
    params: [id],
  });
  if (!rows.length) throw new CoreError('That task isn’t in the Trash.');
  return rows.map((r) => r.id);
}

/**
 * [TREE-16] Restores a task and the subtasks deleted with it: back under its parent if the parent
 * is live, otherwise as a top-level task in the Inbox.
 */
export async function restoreTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const [top, ...rest] = await trashedBranch(ctx, id);
  const [row] = await ctx.storage.query<{ parent_id: string | null }>({ sql: 'SELECT parent_id FROM task WHERE id = ?', params: [top as string] });
  const parent = row?.parent_id ?? null;
  const parentLive = parent !== null && (await ctx.storage.query({ sql: 'SELECT 1 FROM task WHERE id = ? AND isDeleted IS NOT 1', params: [parent] })).length > 0;
  const back = { isDeleted: 0, deleted_at: null, updated_by: ctx.device };
  await tx.update('task', top as string, parent === null || parentLive
    ? back
    : { ...back, parent_id: null, order_key: await orderKeyFor(ctx, null, 'last'), inbox: 1 });
  for (const t of rest) await tx.update('task', t, back);
}

/** [TREE-17] Deletes a task in the Trash forever, with the subtasks deleted with it. */
export async function purgeTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const purgedAt = ctx.clock.now();
  for (const t of await trashedBranch(ctx, id)) await tx.update('task', t, { purged_at: purgedAt, updated_by: ctx.device });
}

/** [TREE-17] "Empty trash": every task in the Trash is deleted forever. */
export async function emptyTrashTx(tx: Tx, ctx: CoreContext): Promise<void> {
  const purgedAt = ctx.clock.now();
  const rows = await ctx.storage.query<{ id: string }>({ sql: 'SELECT id FROM task WHERE isDeleted = 1 AND purged_at IS NULL', params: [] });
  for (const r of rows) await tx.update('task', r.id, { purged_at: purgedAt, updated_by: ctx.device });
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
              WHERE t.isDeleted = 1 AND t.purged_at IS NULL
                AND NOT (p.id IS NOT NULL AND p.isDeleted = 1 AND p.purged_at IS NULL AND p.deleted_at IS t.deleted_at)),
            branch(top, id, deleted_at) AS (
              SELECT t.id, t.id, t.deleted_at FROM task t JOIN top ON top.id = t.id
              UNION SELECT b.top, c.id, c.deleted_at FROM task c JOIN branch b ON c.parent_id = b.id
                WHERE c.isDeleted = 1 AND c.purged_at IS NULL AND c.deleted_at IS b.deleted_at)
          SELECT t.id, t.title, t.deleted_at, (SELECT count(*) - 1 FROM branch b WHERE b.top = t.id) AS subtasks
          FROM task t JOIN top ON top.id = t.id
          ORDER BY t.deleted_at IS NULL, t.deleted_at DESC, t.title, t.id`,
    params: [],
  });
  return rows.map((r) => ({ id: r.id, title: String(r.title ?? ''), deletedAt: r.deleted_at ?? null, subtasks: Number(r.subtasks) }));
}

// ---------------------------------------------------------------------------
// Property definitions ([DATA-11], [DATA-12], [DATA-26]); editing flows come in Phase 3.

export interface NewProperty {
  key: string;
  name: string;
  type: PropertyDef['type'];
  options?: readonly { label: string; color?: string }[];
  showAsChip?: boolean;
}

export async function createPropertyTx(tx: Tx, ctx: CoreContext, schema: Schema, p: NewProperty): Promise<string> {
  if (!isValidPropertyKey(p.key)) {
    throw new CoreError(`"${p.key}" can’t be a property key: use lowercase letters, digits and _, starting with a letter, and not a built-in name.`);
  }
  if (schema.properties.some((x) => x.key === p.key)) throw new CoreError(`A property with key "${p.key}" already exists.`);
  const options = (p.options ?? []).map((o) => ({ id: ctx.storage.createId(), label: o.label, ...(o.color ? { color: o.color } : {}) }));
  const last = schema.properties.at(-1)?.order_key ?? null;
  return tx.insert('property_def', {
    key: p.key, name: p.name, type: p.type, options: JSON.stringify(options), default_value: null,
    show_as_chip: p.showAsChip ? 1 : 0, order_key: generateKeyBetween(last, null),
  });
}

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
  ctx: CoreContext, draggedId: string, targetId: string, placement: DropPlacement, manualSort: boolean,
): Promise<{ parentId: string | null; position: Position }> {
  if (!manualSort || placement === 'inside') return { parentId: targetId, position: 'last' };
  const target = await liveTask(ctx, targetId);
  const parentId = (target.parent_id as string | null) ?? null;
  if (draggedId === targetId) throw new CoreError('A task can’t be dropped onto itself.');
  return { parentId, position: placement === 'before' ? { before: targetId } : { after: targetId } };
}

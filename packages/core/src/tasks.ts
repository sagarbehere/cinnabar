// Task mutations. Each writes into a Tx so a command can combine several into one undo step.
import type { InheritableField, PropId } from '@cinnabar/filter';
import { storedPropValue } from './tasks-view';
import { isIsoDate, literalProblem, normalizeTag, PATCHED_FIELDS, STATUS_VALUES, tagProblem, type FlagField, type PatchedField, type Status } from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { taskPropId, taskTagId } from './ids';
import { parsedJson } from './json';
import { deleted, notDeleted, revived, taskIs, trashed } from './lifecycle';
import { appendKey, lastReadableKey, taskPositionKey, type Position } from './ordering';
import { allProperties, descendantIds, openBelowCte, propertyByKey, schemaProperties, type PropertyDef, type Schema } from './query';
import { inheritedFieldsOf } from './inherited-fields';
import { inheritedFields } from './settings';
import { topLevel, walkDown, walkUp } from './tree';
import { writeOptionRows } from './task-options';
import { Tx, type ChangeSet } from './tx';
import { statusOf } from './status';

/** The task columns `updateTaskTx` writes (filter's `PATCHED_FIELDS`). */
export type TaskPatch = Partial<Record<PatchedField, string | null>>;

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
export function taskFieldProblem(field: PatchedField, v: string | null): string | null {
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
  for (const field of PATCHED_FIELDS) {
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

// ---------------------------------------------------------------------------
// Mutations

/**
 * A task that isn't deleted, as stored but for its status, read as every reader reads it (ADR 113: a
 * stored value that is neither reads `open`); throws when there is none.
 */
export async function liveTask(ctx: CoreContext, id: string): Promise<Row & { status: Status }> {
  const row = await liveTaskOrNull(ctx, id);
  if (!row) throw new CoreError('That task doesn’t exist.');
  return row;
}

/** `liveTask` for a caller to whom a task gone is an answer, not an error (R-151): null when it isn't live. */
export async function liveTaskOrNull(ctx: CoreContext, id: string): Promise<(Row & { status: Status }) | null> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM task WHERE id = ? AND ${taskIs('live')}`, params: [id] });
  return row ? { ...row, status: statusOf(row.status) } : null;
}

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
  await tx.update('task', id, fields);
}

export async function addTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string, o = { touch: true }): Promise<void> {
  const t = normalizeTagOrThrow(tag);
  const problem = tagProblem(t); // [DATA-38] one word
  if (problem) throw new CoreError(`A tag can’t contain ${problem}.`);
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, ...revived('task_tag') });
  if (o.touch) await tx.touch('task', taskId);
}

export async function removeTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  await removeTagRowTx(tx, ctx, taskId, normalizeTagOrThrow(tag));
  await tx.touch('task', taskId);
}

/** [DATA-24] A task's row for `tag` (already normalised), deleted: the one way a tag row goes (R-84). The caller signs the task. */
export async function removeTagRowTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  await tx.upsert('task_tag', taskTagId(ctx, taskId, tag), { task_id: taskId, tag, ...deleted('task_tag') });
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
  for (const t of current) if (!next.has(t)) await removeTagRowTx(tx, ctx, taskId, t);
  await tx.touch('task', taskId);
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
  const property = propertyByKey(schema, key, { flagged: false }); // a key typed: valid keys only (ADR 125)
  await setPropertyValueTx(tx, ctx, { property, taskId, value, touch: o.touch });
}

/** [DATA-20]–[DATA-22] [DATA-40] A task's own value of the property, checked against its type; by the property itself (ADR 125 decision 5). */
export async function setPropertyValueTx(tx: Tx, ctx: CoreContext, w: { property: PropertyDef; taskId: string; value: unknown; touch?: boolean }): Promise<void> {
  const { property: p, taskId, value } = w;
  const encoded = encodePropertyValue(p, value);
  // [DATA-40] a multi-select is stored as one row per chosen option (ADR 087)
  if (p.type === 'multi_select') await writeOptionRows(tx, ctx, { taskId, propertyId: p.id, options: (value ?? []) as string[] });
  else await tx.upsert('task_prop', taskPropId(ctx, taskId, p.id), { task_id: taskId, property_id: p.id, value: encoded, ...revived('task_prop') });
  if (w.touch !== false) await tx.touch('task', taskId);
}

/**
 * The own yes/no values the step that moves the task decided (a view's rules, ADR 158), laid over what the
 * move alone leaves for the inherited yes/no fields it finds when it writes: by built-in field, and by property id.
 */
export interface SettledFlags {
  task: Partial<Record<FlagField, boolean | null>>;
  props: ReadonlyMap<PropId, boolean | null>;
}

/**
 * [TREE-02], [TREE-03], [TREE-04], [TREE-07] Moves the task under `to.parent`, at `to.position` (last by default).
 * Under a new parent its inherited yes/no values are what [TREE-15] leaves, with `to.flags` laid over them, written
 * once with the move (ADR 157); it returns them (null: no new parent, nothing rebased).
 */
export async function moveTaskTx(tx: Tx, ctx: CoreContext, id: string, to: { parent: string | null; position?: Position; flags?: SettledFlags }): Promise<SettledFlags | null> {
  const { parent: parentId, position = 'last' } = to;
  const current = await liveTask(ctx, id);
  if (parentId !== null) {
    await liveTask(ctx, parentId);
    if (parentId === id || (await descendantIds(ctx, id)).includes(parentId)) {
      throw new CoreError('A task can’t be moved into its own subtree.');
    }
  }
  const moved = ((current.parent_id as string | null) ?? null) !== parentId;
  const flags = moved ? settledOver(await rebasedFlags(ctx, id, parentId), to.flags) : null;
  await tx.update('task', id, { parent_id: parentId, order_key: await taskPositionKey(tx, ctx, { parent: parentId, position, id }), ...flags?.task });
  for (const [propertyId, value] of flags?.props ?? []) {
    await tx.upsert('task_prop', taskPropId(ctx, id, propertyId), { task_id: id, property_id: propertyId, value, ...revived('task_prop') });
  }
  return flags && writtenFlags(flags);
}

/**
 * The yes/no values a move wrote, read back from their stored forms as their readers read them (a column's 1 or 0;
 * a property's JSON `true` or `false`; anything else is no value, ADR 124): what a step that writes more after it diffs against.
 */
function writtenFlags(flags: { task: Row; props: [PropId, SqlValue][] }): SettledFlags {
  const column = (v: SqlValue) => (v === 1 ? true : v === 0 ? false : null);
  const json = (v: SqlValue) => {
    const read = typeof v === 'string' ? parsedJson(v) : null;
    return typeof read?.value === 'boolean' ? read.value : null;
  };
  return { task: Object.fromEntries(Object.entries(flags.task).map(([f, v]) => [f, column(v as SqlValue)])), props: new Map(flags.props.map(([p, v]) => [p, json(v)])) };
}

/**
 * The inherited yes/no fields: built-in ones switched on, and the yes/no properties the schema shows marked
 * inherited, so a flagged one or the losing twin of a key gets no value no reader sees (R-73, [DATA-39], [PROP-22]).
 */
async function inheritedFlags(ctx: CoreContext): Promise<{ builtin: InheritableField[]; props: PropId[] }> {
  const { properties } = await schemaProperties(ctx);
  const flags = inheritedFieldsOf({ inherited: await inheritedFields(ctx), properties }, { flags: true });
  return { builtin: flags.builtin, props: flags.properties.map((p) => p.id) };
}

/**
 * A task's own value for a field, or its nearest ancestor's ([DATA-31]), as `tasks_v` shows it: an
 * ancestor counts only when the walk up reaches a top-level task, so none in or below a cycle (R-09d).
 */
async function inheritedValue(ctx: CoreContext, id: string, own: string): Promise<SqlValue> {
  const [row] = await ctx.storage.query<{ v: SqlValue }>({
    sql: `WITH RECURSIVE ${walkUp('up', 'SELECT id AS start, id FROM task WHERE id = ?', taskIs('live', 't'))}
          SELECT ${own} AS v FROM up JOIN task t ON t.id = up.id
          WHERE v IS NOT NULL AND (up.depth = 0 OR EXISTS (SELECT 1 FROM up u JOIN task r ON r.id = u.id WHERE ${topLevel('r')}))
          ORDER BY up.depth LIMIT 1`,
    params: [id],
  });
  return row?.v ?? null;
}

/**
 * The yes/no values a move writes: what [TREE-15] leaves (`rebasedFlags`, read now), with the values the step
 * settled laid over it, each in its stored form (a column's 1, 0 or null; a property's value as JSON text).
 */
function settledOver(rebased: { task: Row; props: [PropId, SqlValue][] }, flags: SettledFlags | undefined): { task: Row; props: [PropId, SqlValue][] } {
  if (!flags) return rebased;
  const task: Row = { ...rebased.task };
  for (const [f, v] of Object.entries(flags.task)) if (f in task) task[f] = v === null || v === undefined ? null : v ? 1 : 0;
  return { task, props: rebased.props.map(([p, v]) => [p, flags.props.has(p) ? (flags.props.get(p) == null ? null : JSON.stringify(flags.props.get(p))) : v]) };
}

/**
 * [TREE-15] A task moved under a new parent takes that branch's yes/no values (its own are
 * cleared); moved to the top level, it keeps what it had (its effective values become its own).
 * Dates and other values are never touched by a move (OQ-17).
 */
async function rebasedFlags(ctx: CoreContext, id: string, parentId: string | null) {
  const { builtin, props } = await inheritedFlags(ctx);
  const task: Row = {};
  const propValues: [PropId, SqlValue][] = [];
  for (const f of builtin) task[f] = parentId === null ? await inheritedValue(ctx, id, `t.${f}`) : null;
  for (const p of props) propValues.push([p, parentId === null ? await inheritedValue(ctx, id, storedPropValue(p, 't')) : null]);
  return { task, props: propValues };
}

/** Sets a task's own value for a built-in yes/no field (`inbox`, `someday`); null inherits again. */
export async function setFlagTx(tx: Tx, ctx: CoreContext, id: string, field: FlagField, value: boolean | null): Promise<void> {
  await liveTask(ctx, id);
  await tx.update('task', id, { [field]: value === null ? null : value ? 1 : 0 });
}

/** [TREE-11] What happens to the open subtasks of the tasks being completed. */
export type SubtaskChoice = 'all' | 'only-this';

/** The open tasks being completed and the open subtasks below them, which the caller must choose about. */
export interface CompletionChoice {
  tasks: { id: string; title: string }[];
  openSubtasks: string[];
}

/**
 * [TREE-11] The open subtasks below the tasks being completed that aren't among them: what completing must ask
 * about, for `completeTasks` and a drop that completes (ADR 131), each once.
 */
export async function openSubtasksBelow(ctx: CoreContext, completing: readonly string[], chosen: readonly string[]): Promise<string[]> {
  const among = new Set(chosen);
  return [...new Set((await Promise.all(completing.map((id) => openDescendantIds(ctx, id)))).flat())].filter((id) => !among.has(id));
}

/** Open tasks below this one, at every level: what completing it asks about ([TREE-11]); `open_below`'s walk (R-61). */
export async function openDescendantIds(ctx: CoreContext, id: string): Promise<string[]> {
  const rows = await ctx.storage.query<{ id: string }>({ sql: `WITH RECURSIVE ${openBelowCte('id = ?')} SELECT id FROM open_below`, params: [id] });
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
  for (const t of [id, ...(await descendantIds(ctx, id))]) await tx.update('task', t, trashed(deletedAt));
}

/**
 * A task in the Trash and the subtasks deleted with it (the same `deleted_at`, [TREE-16]), top
 * first, with that `deleted_at`. Subtasks deleted earlier on their own aren't part of it.
 */
export async function trashedBranch(ctx: CoreContext, id: string): Promise<{ ids: string[]; deletedAt: string | null }> {
  const rows = await ctx.storage.query<{ id: string; deleted_at: string | null }>({
    sql: `WITH RECURSIVE ${walkDown('branch', `SELECT id AS root, id FROM task WHERE id = ? AND ${taskIs('trash')}`, `${taskIs('trash', 'c')} AND c.deleted_at IS pt.deleted_at`)}
          SELECT t.id, t.deleted_at FROM branch b JOIN task t ON t.id = b.id ORDER BY b.id <> b.root`,
    params: [id],
  });
  if (!rows.length) throw new CoreError('That task isn’t in the Trash.');
  return { ids: rows.map((r) => r.id), deletedAt: rows[0]?.deleted_at ?? null };
}

/** [UI-63] One row of the Trash: a deleted branch. */
export interface TrashItem {
  id: string;
  title: string;
  /** When it went to the Trash ([DATA-37]: every task in the Trash has a time, ADR 090). */
  deletedAt: string;
  /** Subtasks deleted with it. */
  subtasks: number;
}

/**
 * [UI-63] What the Trash lists: each deleted branch once, newest first. A task
 * is a row of its own unless its parent is in the Trash from the same deletion.
 */
export async function listTrash(ctx: CoreContext): Promise<TrashItem[]> {
  const rows = await ctx.storage.query<{ id: string; title: string; deleted_at: string | null; subtasks: number }>({
    // Each branch's top: in the Trash, and not under a task deleted at the same time.
    sql: `WITH RECURSIVE ${walkDown('branch', `SELECT t.id AS root, t.id FROM task t LEFT JOIN task p ON p.id = t.parent_id
              WHERE ${taskIs('trash', 't')} AND NOT (p.id IS NOT NULL AND ${taskIs('trash', 'p')} AND p.deleted_at IS t.deleted_at)`,
            `${taskIs('trash', 'c')} AND c.deleted_at IS pt.deleted_at`)}
          SELECT t.id, t.title, t.deleted_at, (SELECT count(*) - 1 FROM branch b WHERE b.root = t.id) AS subtasks
          FROM task t JOIN branch top ON top.id = t.id AND top.root = t.id
          ORDER BY t.deleted_at DESC, t.title, t.id`,
    params: [],
  });
  return rows.map((r) => ({ id: r.id, title: String(r.title ?? ''), deletedAt: r.deleted_at as string, subtasks: Number(r.subtasks) }));
}

// ---------------------------------------------------------------------------
// Property definitions ([DATA-11], [DATA-12]); their writes are operations (`operations/properties.ts`).

/** The order key of a new property `id`: after every other (ADR 081). */
export const nextPropertyOrder = (schema: Schema, id: PropId): string => appendKey(lastReadableKey(allProperties(schema).map((p) => p.order_key)), id); // Q44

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

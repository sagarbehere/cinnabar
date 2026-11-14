// Task mutations. Each writes into a Tx so a command can combine several into one undo step.
import { ordersByHand, type Sorted } from './sorting';
import { builtinField, DATE_FIELDS, DATE_GROUPS, isDateField, isIsoDate, literalProblem, normalizeTag, PATCHED_FIELDS, STATUS_VALUES, tagProblem, type DateField, type FlagField, type PatchedField, type PropId, type Status } from '@cinnabar/filter';
import { dateGroup, editedDateValue, editedGroups, isDateEditValue, isTimeField, timedValueProblem, TIME_FIELDS, type DateEditValue, type DateEdits, type TimeField } from './date-group';
import { parsedJson } from './json';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { taskPropId, taskTagId } from './ids';
import { deleted, isLiveRow, notDeleted, revived, taskIs, trashed } from './lifecycle';
import { appendKey, blockPositionKeys, lastReadableKey, taskPositionKey, type Position } from './ordering';
import { inChunks, readAheadTx } from './chunks';
import { allProperties, descendantIds, descendantsOfAll, openBelowCte, propertyByKey, storedTitle, textOrNull, type PropertyDef, type Schema } from './query';
import { flagColumn, rebasedFlagsOf, settledOver, writtenFlags, type SettledFlags } from './move-flags';
import { blockDepthProblem, depthProblem, walkDown } from './tree';
import { optionRowsOf, readPropertyRowsTx, writeOptionRows, type PropertyRows } from './task-options';
import type { CompletionHint, Tx } from './tx';
import { instantOrNull, type Clock } from './clock';
import { statusOf } from './status';
import { groupBy } from './group-by';

/**
 * What `updateTasksTx` writes: the task's own text columns (filter's `PATCHED_FIELDS`), and edits of its dates and times,
 * which `editedGroups` turns into whole groups task by task ([DATA-46]).
 */
export type TaskPatch = Partial<Record<Exclude<PatchedField, DateField | TimeField>, string | null>> & DateEdits;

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
export function taskFieldProblem(field: PatchedField | TimeField, v: string | null): string | null {
  if (isDateField(field)) return v !== null && !isIsoDate(v) ? `The ${dateName(field)} needs a date (YYYY-MM-DD).` : null;
  if (isTimeField(field)) return v !== null && literalProblem('time', v) ? `The ${timeWord(field)} time needs ${literalProblem('time', v)}.` : null;
  switch (field) {
    case 'title':
      return !v || !v.trim() ? 'A task needs a title.' : null;
    case 'status':
      return !v || !(STATUS_VALUES as readonly string[]).includes(v) ? 'Status must be open or done.' : null;
    case 'notes':
      return null;
  }
}

/** [EXP-09] Every task field `taskFieldProblem` checks, once each: a write's patch and an import ask it of these. */
export const CHECKED_TASK_FIELDS: readonly (PatchedField | TimeField)[] = [...new Set<PatchedField | TimeField>([...PATCHED_FIELDS, ...TIME_FIELDS])];


/** A patch checked: its text columns as written, and its date and time edits ([DATA-46]); [DROP-13] a drop's copy's too. */
export function validatePatch(patch: TaskPatch): { fields: Row; edits: DateEdits } {
  const fields: Row = {};
  const edits: Record<string, string | null> = {};
  for (const field of CHECKED_TASK_FIELDS) {
    const raw = (patch as Record<string, unknown>)[field];
    if (raw === undefined) continue;
    const v = typeof raw === 'string' ? raw : null;
    const problem = taskFieldProblem(field as PatchedField | TimeField, v);
    if (problem) throw new CoreError(problem);
    if (isDateField(field) || isTimeField(field)) edits[field] = v;
    else fields[field] = field === 'title' ? (v as string).trim() : v;
  }
  return { fields, edits };
}

/** A date's name in running text (`do date`, `due date`, `deadline`), from the catalogue. */
const dateName = (field: DateField): string => builtinField(field)?.label.toLowerCase() ?? field;

/** The word of the date a time belongs to (`do`, `due`, `deadline`), from the catalogue. */
const timeWord = (time: TimeField): string => {
  const date = DATE_FIELDS.find((f) => DATE_GROUPS[f].time === time);
  return (date && builtinField(date)?.word) ?? time;
};

/** [DATA-45] Every date group empty: a new task's, before its edits. */
const noDates = (): Row => Object.assign({}, ...DATE_FIELDS.map((f) => dateGroup(f, null, null, null)));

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

/** [DATA-08] [DATA-38] A tag as every writer stores it: normalised, and one word, else refused; [DROP-13] a drop's copy's too. */
export function checkedTag(tag: string): string {
  const t = normalizeTagOrThrow(tag);
  const problem = tagProblem(t);
  if (problem) throw new CoreError(`A tag can’t contain ${problem}.`);
  return t;
}

// ---------------------------------------------------------------------------
// Mutations

/** R-321, R-345: what refusing a task that isn't live says, in every core reader that refuses one (`liveTask`, `liveTasks`, `liveTaskStates`, `setStatusesTx`). */
export const NO_SUCH_TASK = 'That task doesn’t exist.';

/**
 * A task that isn't deleted, as stored but for its status, read as every reader reads it (ADR 113: a
 * stored value that is neither reads `open`); throws when there is none.
 */
export async function liveTask(ctx: CoreContext, id: string): Promise<LiveTask> {
  const row = await liveTaskOrNull(ctx, id);
  if (!row) throw new CoreError(NO_SUCH_TASK);
  return row;
}

/** Refuses, in `liveTask`'s words, unless every one of `ids` is a live task: one query per `IN_CHUNK`, however many (R-317, R-321). */
export async function liveTasks(ctx: CoreContext, ids: readonly string[]): Promise<void> {
  const asked = [...new Set(ids)];
  const found = await inChunks(asked, (chunk, marks) => ctx.storage.query<{ id: string }>({ sql: `SELECT id FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`, params: chunk }));
  if (found.length < asked.length) throw new CoreError(NO_SUCH_TASK);
}

/**
 * B-85: the live tasks among `ids`, in the order asked, each with its title and status read as every reader reads them
 * (R-219, ADR 113): one query per `IN_CHUNK`, however many; a task gone is refused, in `liveTask`'s words.
 */
export async function liveTaskStates(ctx: CoreContext, ids: readonly string[]): Promise<{ id: string; title: string; status: Status }[]> {
  const asked = [...new Set(ids)];
  const rows = await inChunks(asked, (chunk, marks) => ctx.storage.query<{ id: string; title: SqlValue; status: SqlValue }>({ sql: `SELECT id, title, status FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`, params: chunk }));
  if (rows.length < asked.length) throw new CoreError(NO_SUCH_TASK); // R-321, R-345: refused as `liveTasks` refuses
  const byId = new Map(rows.map((r) => [r.id, { id: r.id, title: storedTitle(r.title), status: statusOf(r.status) }]));
  return asked.map((id) => byId.get(id) as { id: string; title: string; status: Status });
}

/**
 * B-85: the live tasks `ids` made `status` ([DATA-07]: `completed_at` with it, one time for the step), each read once in a
 * query per `IN_CHUNK` and handed to the step (B-86), not each alone; a task already there is left as it is, and a task
 * gone is refused, as `liveTask` words it, before anything is written. Every completion and reopening goes through it:
 * [DATA-58] a completion is recorded for the step's end (`tx.complete`, written by `writeCompletionsTx`), a reopening
 * written at once.
 */
export const setStatusesTx = (tx: Tx, ctx: CoreContext, ids: readonly string[], status: Status): Promise<void> => statusesTx(tx, ctx, { ids, status });

/** `setStatusesTx`, a completion carrying what a drop planned for it ([DROP-13], D135; R-418: through here, as every other). */
async function statusesTx(tx: Tx, ctx: CoreContext, w: { ids: readonly string[]; status: Status; hint?: CompletionHint | undefined }): Promise<void> {
  const { status, hint } = w;
  for (const row of await liveRowsAheadTx(tx, ctx, w.ids)) {
    if (statusOf(row.status) === status) continue;
    if (status === 'done') tx.complete(String(row.id), hint);
    else await tx.update('task', String(row.id), { status, completed_at: null }); // [DATA-07] cleared on reopening
  }
}

/**
 * B-85, B-96: the stored rows of the live tasks `ids`, read in one query per `IN_CHUNK` and handed to the step (B-86),
 * so its writes to them read none alone; a task gone is refused, as `liveTask` words it, before anything is written.
 * B-99: a row the step was handed already (`storedAhead`) isn't read again: a step that writes its tasks one at a time
 * through here (Move to… on 10,000) reads them ahead once.
 */
export async function liveRowsAheadTx(tx: Tx, ctx: CoreContext, ids: readonly string[]): Promise<Row[]> {
  const asked = [...new Set(ids)];
  const unread = asked.filter((id) => !tx.storedAhead('task', id));
  const read = await inChunks(unread, (chunk, marks) => ctx.storage.query({ sql: `SELECT * FROM task WHERE id IN (${marks}) AND ${taskIs('live')}`, params: chunk }));
  tx.readAhead('task', unread, read);
  const rows = asked.flatMap((id) => { const row = tx.storedAhead('task', id); return row && isLiveRow('task', row) ? [row] : []; });
  if (rows.length < asked.length) throw new CoreError(NO_SUCH_TASK);
  return rows;
}

/** A live task's stored row, its title, status and parent read as every reader reads them (R-162, R-219). */
type LiveTask = Row & { title: string; status: Status; parent_id: string | null };

/** `liveTask` for a caller to whom a task gone is an answer, not an error (R-151): null when it isn't live. */
export async function liveTaskOrNull(ctx: CoreContext, id: string): Promise<LiveTask | null> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM task WHERE id = ? AND ${taskIs('live')}`, params: [id] });
  return row ? { ...row, title: storedTitle(row.title), status: statusOf(row.status), parent_id: textOrNull(row.parent_id) } : null;
}

/**
 * [CMD-60] Columns a write adds in its one insert or update (ADR 157), from the stored row (none for a new task) and the date
 * groups it writes: a typed repeat's (`typedRepeatColumns`, `rowRepeat`). Both task writers take it (R-433).
 */
export type MoreColumns = (row: Row | null, groups: Row) => Row;

/** A new task as `createTaskTx` writes it, with the columns a typed repeat adds (`moreColumns`). */
type TaskInsert = NewTask & { moreColumns?: MoreColumns | undefined };

/**
 * [DATA-46] A new task's own date groups, as the write stores them: the patch's dates checked (`validatePatch`), then each
 * group whole, a time set taking the clock's zone. One composition for the write, the summary line's preview and where
 * the entry row opens (`newTaskPlace`; R-485).
 */
export function newTaskGroups(input: TaskPatch, clock: Pick<Clock, 'today' | 'timeZone'>): Row {
  const dates = Object.fromEntries([...DATE_FIELDS, ...TIME_FIELDS].flatMap((f) => (input[f] === undefined ? [] : [[f, input[f]]]))); // its dates alone: a plan's title may be a placeholder
  return editedGroups(validatePatch(dates).edits, null, clock);
}

export async function createTaskTx(tx: Tx, ctx: CoreContext, schema: Schema, input: TaskInsert): Promise<string> {
  const parentId = input.parentId ?? null;
  if (parentId !== null) await liveTask(ctx, parentId);
  const tooDeep = parentId === null ? null : await depthProblem(ctx, parentId, null);
  if (tooDeep) throw new CoreError(tooDeep);
  const { fields } = validatePatch({ status: 'open', ...input });
  // arch-exception(completion-write): a task created done isn't a completion ([DATA-58]): it records none, and a repeat set on it is refused ([DATA-53], `repeatPlan`)
  if (fields.status !== 'open') fields.completed_at = tx.time(); // the step's one time (review N1 of 3534c54)
  const id = ctx.ids();
  const groups = newTaskGroups(input, ctx.clock); // [DATA-46] a time set on a new task takes the clock's zone
  tx.insert('task', {
    parent_id: parentId,
    order_key: await taskPositionKey(tx, ctx, { parent: parentId, position: input.position ?? 'last', id }),
    notes: null, ...noDates(), completed_at: null, recurrence: null,
    inbox: flagColumn(input.inbox),
    someday: flagColumn(input.someday),
    ...fields,
    ...groups, ...input.moreColumns?.(null, groups),
    created_at: tx.time(), // [DATA-35]; the step's time, as its completed_at (R-344)
    created_by: ctx.device,
  }, id);
  for (const tag of input.tags ?? []) await addTagTx(tx, ctx, id, tag, { touch: false });
  for (const [key, value] of Object.entries(input.props ?? {})) await setPropertyTx(tx, ctx, schema, id, key, value, { touch: false });
  return id;
}


/**
 * B-96: the same own fields and flags ([DATA-31]: null inherits again) written on every live task of `ids`, their rows
 * read together (`liveRowsAheadTx`), not a query or two per task. A status goes through `setStatusesTx` alone, with its
 * completed_at (R-343). Every update of a task's own fields and flags goes through it, but those that write a flag with
 * the rest of a row: a new task's (`createTaskTx`), a move's settled ones (`moveTaskTx`, `settledOver`) and a restored
 * task whose parent is gone (`restoreTask`, into the Inbox); each encodes a flag by `flagColumn` (R-355).
 */
export async function updateTasksTx(tx: Tx, ctx: CoreContext, ids: readonly string[], patch: TaskUpdatePatch, flags: readonly (readonly [FlagField, boolean | null])[]): Promise<void> {
  const { fields, edits } = validatePatch(patch); // checked before anything is read or written
  const values: Row = { ...fields };
  for (const [field, value] of flags) values[field] = flagColumn(value);
  const rows = await liveRowsAheadTx(tx, ctx, ids);
  if (!Object.keys(values).length && !Object.keys(edits).length && !patch.moreColumns) return;
  for (const row of rows) {
    const groups = editedGroups(edits, row, ctx.clock); // [DATA-46] each task's groups from its own row: a date alone keeps that task's time and zone
    await tx.update('task', String(row.id), { ...values, ...groups, ...patch.moreColumns?.(row, groups) });
  }
}

/** An update's patch, with the columns a row edit's repeat adds (`moreColumns`). */
type TaskUpdatePatch = Omit<TaskPatch, 'status'> & { moreColumns?: MoreColumns | undefined };

/**
 * [DATA-09] Signs the task when the step's writes since `before` (`tx.writes`) changed a row: a task whose tags or values
 * a write left as they were isn't signed (B-98: a Clear on every task selected signed the 8,000 that held no value).
 */
async function signIfChanged(tx: Tx, taskId: string, before: number): Promise<void> {
  if (tx.writes > before) await tx.touch('task', taskId);
}

export async function addTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string, o = { touch: true }): Promise<void> {
  const t = checkedTag(tag); // [DATA-38] one word
  const before = tx.writes;
  await tx.upsert('task_tag', taskTagId(ctx, taskId, t), { task_id: taskId, tag: t, ...revived('task_tag') });
  if (o.touch) await signIfChanged(tx, taskId, before);
}

export async function removeTagTx(tx: Tx, ctx: CoreContext, taskId: string, tag: string): Promise<void> {
  const before = tx.writes;
  await removeTagRowTx(tx, ctx, taskId, normalizeTagOrThrow(tag));
  await signIfChanged(tx, taskId, before);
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
  await writeTagsTx(tx, ctx, { taskId, from: await tagsOf(ctx, taskId), to: tags });
}

/** The tags of each of `ids` (live or not), by task, in order: one query per `IN_CHUNK` (B-85), not `tagsOf` per task. */
export async function tagsOfAll(ctx: CoreContext, ids: readonly string[]): Promise<Map<string, string[]>> {
  const rows = await inChunks(ids, (chunk, marks) => ctx.storage.query<{ task_id: string; tag: string }>({ sql: `SELECT task_id, tag FROM task_tag WHERE task_id IN (${marks}) AND ${notDeleted()} ORDER BY task_id, tag`, params: chunk }));
  return groupBy(rows, (r) => r.task_id, (r) => r.tag);
}

/** A task's tag rows taken from `from` (what it holds, as read) to `to`: only the rows that differ are written, and the task signed when one is. */
export async function writeTagsTx(tx: Tx, ctx: CoreContext, w: { taskId: string; from: readonly string[]; to: readonly string[] }): Promise<void> {
  const next = new Set(w.to.map(normalizeTagOrThrow));
  const current = new Set(w.from);
  const before = tx.writes;
  for (const t of next) if (!current.has(t)) await addTagTx(tx, ctx, w.taskId, t, { touch: false });
  for (const t of current) if (!next.has(t)) await removeTagRowTx(tx, ctx, w.taskId, t);
  await signIfChanged(tx, w.taskId, before);
}

/**
 * What a value of `p` needs, or null when it is one ([FILT-17], [DATA-12]: one rule per type, shared with
 * filters through `literalProblem`; a multi-select is a list of them). Every write asks it, and an import
 * of every value in the file ([EXP-09]).
 */
export function valueProblem(p: Pick<PropertyDef, 'name' | 'type' | 'options'>, value: unknown): string | null {
  const multi = p.type === 'multi_select';
  if (multi && !Array.isArray(value)) return `${p.name} needs a list of its options.`;
  const timed = p.type === 'date' ? timedValueProblem(value) : undefined; // [PROP-27] a date with a time
  if (timed !== undefined) return timed === null ? null : `${p.name} needs ${timed}.`;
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
  tx: Tx, ctx: CoreContext, schema: Schema, taskId: string, key: string, value: unknown, o: { touch?: boolean; read?: PropertyRows | undefined } = {},
): Promise<void> {
  const property = propertyByKey(schema, key, { flagged: false }); // a key typed: valid keys only (ADR 125)
  await setPropertyValueTx(tx, ctx, { property, taskId, value, touch: o.touch !== false, read: o.read });
}

/** [DATA-20]–[DATA-22] [DATA-40] A task's own value of the property, checked against its type; by the property itself (ADR 125 decision 5). */
export async function setPropertyValueTx(
  tx: Tx, ctx: CoreContext, w: { property: PropertyDef; taskId: string; value: unknown; touch?: boolean; read?: PropertyRows | undefined },
): Promise<void> {
  const { property: p, taskId } = w;
  const own = isDateEdit(p, w.value) ? await ownValueTx(tx, ctx, { property: p, taskId }) : undefined;
  const { value: encoded, options: rows } = propertyWrite(p, w.value, own, ctx.clock);
  const before = tx.writes;
  if (rows) await writeOptionRows(tx, ctx, { taskId, propertyId: p.id, options: rows, read: w.read }); // `read`: a step over many tasks (B-98)
  else await tx.upsert('task_prop', taskPropId(ctx, taskId, p.id), { task_id: taskId, property_id: p.id, value: encoded, ...revived('task_prop') });
  if (w.touch !== false) await signIfChanged(tx, taskId, before);
}

/** [PROP-27] D123: a value that edits a date property's date (a date alone, as a pick, a rule or a drop sets it, or an edit). */
const isDateEdit = (p: PropertyDef, value: unknown): value is string | DateEditValue => p.type === 'date' && (typeof value === 'string' || isDateEditValue(value));

/**
 * [DATA-20]–[DATA-22] [DATA-40] [DROP-13] A value of property `p` in the form it is stored in: its JSON (null: none), checked
 * against the type, or a multi-select's options as rows (ADR 087); [PROP-27] D123 a date edit made into the value from the
 * task's own (`own`, as read): a date alone keeps its time and zone. Every writer of a value asks it, and a drop's copy (D135).
 */
export function propertyWrite(p: PropertyDef, value: unknown, own: unknown, clock: Pick<Clock, 'today' | 'timeZone'>): { value: SqlValue; options: readonly string[] | null } {
  const v = isDateEdit(p, value) && !(typeof value === 'string' && !isIsoDate(value)) // not a date: the write's check refuses it, as before
    ? editedDateValue(typeof value === 'string' ? { date: value } : value.dateEdit, own, clock)
    : value;
  return { value: encodePropertyValue(p, v), options: optionRowsOf(p.type, v) };
}

/** [PROP-27] D123: the task's own value of property `p` as read (this step's write of it first): what a date edit is made from. */
export async function ownValueTx(tx: Tx, ctx: CoreContext, w: { property: PropertyDef; taskId: string }): Promise<unknown> {
  const id = taskPropId(ctx, w.taskId, w.property.id);
  const written = tx.writtenRow('task_prop', id)?.values;
  const row = written && 'value' in written ? written : (tx.storedAhead('task_prop', id) ?? (await ctx.storage.query({ sql: 'SELECT * FROM task_prop WHERE id = ?', params: [id] }))[0]);
  const live = row !== undefined && (written === row || isLiveRow('task_prop', row));
  return live && typeof row.value === 'string' ? parsedJson(row.value)?.value : undefined;
}

/**
 * B-96: `setPropertyValueTx` on every live task of `ids`, the tasks' rows and the value's rows read together (B-98: a
 * multi-select's own rows too, as `readPropertyRowsTx` reads them); a task gone is refused before anything is written.
 */
export async function setPropertyValuesTx(tx: Tx, ctx: CoreContext, w: { property: PropertyDef; ids: readonly string[]; value: unknown }): Promise<void> {
  const rows = await liveRowsAheadTx(tx, ctx, w.ids);
  const options = optionRowsOf(w.property.type, w.value);
  const read = options ? await readPropertyRowsTx(tx, ctx, w.property.id, rows.map((r) => ({ taskId: String(r.id), options }))) : undefined;
  if (!options) await readAheadTx(tx, ctx, 'task_prop', rows.map((r) => taskPropId(ctx, String(r.id), w.property.id)));
  for (const row of rows) await setPropertyValueTx(tx, ctx, { property: w.property, taskId: String(row.id), value: w.value, read });
}

/**
 * [TREE-01], [TREE-02], [TREE-03], [TREE-04], [TREE-07] Moves the task under `to.parent`, at `to.position` (last by default).
 * Under a new parent its inherited yes/no values are what [TREE-15] leaves, with `to.flags` laid over them, written
 * once with the move (ADR 157); it returns them (null: no new parent, nothing rebased).
 */
export async function moveTaskTx(tx: Tx, ctx: CoreContext, id: string, to: { parent: string | null; position?: Position; flags?: SettledFlags }): Promise<SettledFlags | null> {
  return (await moveTasksTx(tx, ctx, [id], { parent: to.parent, position: to.position, flags: () => to.flags })).get(id) ?? null;
}

/**
 * `moveTaskTx` for `ids` moved together, in their order, under one parent at `to.position` (a block, ADR 081): each checked,
 * rebased and keyed as `moveTaskTx` does one, but read once for the block (B-103: one at a time, about 10 queries a task,
 * Move to… a task on 2,000 took 38 s). `flags`: the values a step settled for each task, laid over what [TREE-15] leaves.
 * Each task's flags written, by id (null: no new parent).
 */
export async function moveTasksTx(
  tx: Tx, ctx: CoreContext, ids: readonly string[],
  to: { parent: string | null; position?: Position | undefined; flags?: ((id: string) => SettledFlags | undefined) | undefined },
): Promise<Map<string, SettledFlags | null>> {
  const { parent: parentId, position = 'last' } = to;
  const rows = new Map((await liveRowsAheadTx(tx, ctx, parentId === null ? ids : [...ids, parentId])).map((r) => [String(r.id), r]));
  const from = (id: string) => textOrNull(rows.get(id)?.parent_id); // as `liveTask` reads it (review F4 of 2d10899)
  if (parentId !== null) {
    if (ids.includes(parentId) || (await descendantsOfAll(ctx, ids)).includes(parentId)) {
      throw new CoreError('A task can’t be moved into its own subtree.');
    }
    const tooDeep = await blockDepthProblem(ctx, parentId, ids.map((id) => ({ id, from: from(id) })));
    if (tooDeep) throw new CoreError(tooDeep);
  }
  const keys = await blockPositionKeys(tx, ctx, { parent: parentId, position, ids });
  const rebased = await rebasedFlagsOf(ctx, ids.filter((id) => from(id) !== parentId), parentId);
  const settled = new Map([...rebased].map(([id, flags]) => [id, settledOver(flags, to.flags?.(id))]));
  await readAheadTx(tx, ctx, 'task_prop', [...settled].flatMap(([id, flags]) => flags.props.map(([p]) => taskPropId(ctx, id, p))));
  const out = new Map<string, SettledFlags | null>();
  for (const [i, id] of ids.entries()) {
    const flags = settled.get(id) ?? null;
    await tx.update('task', id, { parent_id: parentId, order_key: keys[i] as string, ...flags?.task });
    for (const [propertyId, value] of flags?.props ?? []) {
      await tx.upsert('task_prop', taskPropId(ctx, id, propertyId), { task_id: id, property_id: propertyId, value, ...revived('task_prop') });
    }
    out.set(id, flags && writtenFlags(flags));
  }
  return out;
}

/** [TREE-11] What happens to the open subtasks of the tasks being completed. */
export type SubtaskChoice = 'all' | 'only-this';

/** The open tasks being completed and the open subtasks below them, which the caller must choose about. */
export interface CompletionChoice {
  tasks: { id: string; title: string }[];
  openSubtasks: string[];
}

/**
 * [TREE-11] The question completing asks, the one owner for `completeTasks` and a drop that completes (ADR 131, Q81):
 * `completing` (the callers pass only the open ones) and the open subtasks below them that aren't among `chosen`; undefined when there are
 * none, so nothing needs asking.
 */
export async function completionQuestion(ctx: CoreContext, completing: readonly { id: string; title: string }[], chosen: readonly string[]): Promise<CompletionChoice | undefined> {
  const among = new Set(chosen);
  const below = (await openBelowAll(ctx, completing.map((t) => t.id))).filter((id) => !among.has(id));
  return below.length ? { tasks: [...completing], openSubtasks: below } : undefined;
}

/** [TREE-11] The open tasks below any of `ids`, at every level, each once: what completing them asks about; one walk per `IN_CHUNK` roots, not one per task (`open_below`, R-61; B-85). */
export async function openBelowAll(ctx: CoreContext, ids: readonly string[]): Promise<string[]> {
  const rows = await inChunks(ids, (chunk, marks) => ctx.storage.query<{ id: string }>({ sql: `WITH RECURSIVE ${openBelowCte(`id IN (${marks})`)} SELECT DISTINCT id FROM open_below`, params: chunk }));
  return [...new Set(rows.map((r) => r.id))];
}

/**
 * Completing one task, alone: [TREE-11]'s "all" is the operation's, which completes the open subtasks its question
 * named, each once (R-317: a walk per task reached a selected subtask twice). [TREE-12] Completing the last open child
 * never completes its parent.
 */
export const completeTaskTx = (tx: Tx, ctx: CoreContext, id: string, hint?: CompletionHint): Promise<void> => statusesTx(tx, ctx, { ids: [id], status: 'done', hint }); // R-418

export const reopenTaskTx = (tx: Tx, ctx: CoreContext, id: string): Promise<void> => setStatusesTx(tx, ctx, [id], 'open');

/** [TREE-13] Moves a task and its subtree to the Trash, with one `deleted_at` for all of it ([DATA-37]). */
export async function deleteTaskTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  await deleteBranchTx(tx, ctx, id);
}

/**
 * `deleteTaskTx`, returning the branch it moved, at the step's one time (`Tx.time()`): every branch of one step has the same
 * `deleted_at`, so branches that overlap (a task below a loop sync made, selected with a task in it) write the same value
 * (R-317, R-344).
 */
export async function deleteBranchTx(tx: Tx, ctx: CoreContext, id: string): Promise<string[]> {
  const deletedAt = tx.time();
  await liveTask(ctx, id);
  const branch = [id, ...(await descendantIds(ctx, id))];
  await readAheadTx(tx, ctx, 'task', branch); // B-86: one read for the branch, not one per task
  for (const t of branch) await tx.update('task', t, trashed(deletedAt));
  return branch;
}

/**
 * A task in the Trash and the subtasks deleted with it (the same `deleted_at`, [TREE-16]), top
 * first, with that `deleted_at`. Subtasks deleted earlier on their own aren't part of it.
 */
export async function trashedBranch(ctx: CoreContext, id: string): Promise<{ ids: string[]; deletedAt: string | null }> {
  const rows = await ctx.storage.query<{ id: string; deleted_at: string | null }>({
    sql: `WITH RECURSIVE ${walkDown('branch', `SELECT id AS root, id FROM task WHERE id = ? AND ${taskIs('trash')}`, `${taskIs('trash', 'c')} AND c.deleted_at IS w.d`)}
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
  /** When it went to the Trash ([DATA-37]: every task in the Trash has a time, ADR 090); null for a row synced without one, until the lifecycle repair gives it one (`lifecycle.ts`). */
  deletedAt: string | null;
  /** Subtasks deleted with it. */
  subtasks: number;
}

/**
 * [UI-63] What the Trash lists: each deleted branch once, newest first. A task
 * is a row of its own unless its parent is in the Trash from the same deletion.
 */
export async function listTrash(ctx: CoreContext): Promise<TrashItem[]> {
  const rows = await ctx.storage.query<Row & { id: string; subtasks: number }>({
    // Each branch's top: in the Trash, and not under a task deleted at the same time.
    sql: `WITH RECURSIVE ${walkDown('branch', `SELECT t.id AS root, t.id FROM task t LEFT JOIN task p ON p.id = t.parent_id
              WHERE ${taskIs('trash', 't')} AND NOT (p.id IS NOT NULL AND ${taskIs('trash', 'p')} AND p.deleted_at IS t.deleted_at)`,
            `${taskIs('trash', 'c')} AND c.deleted_at IS w.d`)}
          , sizes AS (SELECT root, count(*) - 1 AS subtasks FROM branch GROUP BY root)
          SELECT t.id, t.title, t.deleted_at, sizes.subtasks
          FROM task t JOIN sizes ON sizes.root = t.id
          ORDER BY t.deleted_at DESC, t.title, t.id`,
    params: [],
  });
  return rows.map((r) => ({ id: r.id, title: storedTitle(r.title), deletedAt: instantOrNull(r.deleted_at), subtasks: Number(r.subtasks) }));
}

// ---------------------------------------------------------------------------
// Property definitions ([DATA-11], [DATA-12]); their writes are operations (`operations/properties.ts`).

/** The order key of a new property `id`: after every other (ADR 081). */
export const nextPropertyOrder = (schema: Schema, id: PropId): string => appendKey(lastReadableKey(allProperties(schema).map((p) => p.order_key)), id); // Q44

/** Where a dragged task lands relative to a target row. */
export type DropPlacement = 'before' | 'after' | 'inside';

/**
 * [TREE-06] Plans a drop in the list. With a manual sort a task can land between siblings;
 * with any other sort only the parent can change, so every drop means "child of the target".
 * [TREE-03] Dropping into its own subtree is rejected by the move itself.
 */
export async function planListDrop(
  ctx: CoreContext, targetId: string, placement: DropPlacement, view: Sorted | undefined,
): Promise<{ parentId: string | null; position: Position }> {
  if (!ordersByHand(view) || placement === 'inside') return { parentId: targetId, position: 'last' };
  const target = await liveTask(ctx, targetId);
  const parentId = target.parent_id;
  return { parentId, position: placement === 'before' ? { before: targetId } : { after: targetId } };
}

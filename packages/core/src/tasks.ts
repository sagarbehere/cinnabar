// Task mutations. Each writes into a Tx so a command can combine several into one undo step.
import { ordersByHand, type Sorted } from './sorting';
import {
  builtinField,
  DATE_FIELDS,
  DATE_GROUPS,
  isDateField,
  isIsoDate,
  literalProblem,
  PATCHED_FIELDS,
  STATUS_VALUES,
  type DateField,
  type FlagField,
  type PatchedField,
  type PropId,
  type Status,
  type TaskKind,
} from '@cinnabar/filter';
import { dateGroup, editedGroups, isTimeField, TIME_FIELDS, type DateEdits, type TimeField } from './date-group';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { taskPropId } from './ids';
import { revived } from './lifecycle';
import { liveRowsAheadTx, liveTask } from './live-tasks';
import { appendKey, blockPositionKeys, lastReadableKey, taskPositionKey, type Position } from './ordering';
import { inChunks, readAheadTx } from './chunks';
import { allProperties, descendantsOfAll, openBelowCte, propertyByKey, textOrNull, type Schema } from './query';
import { flagColumn, rebasedFlagsOf, settledOver, writtenFlags, type SettledFlags } from './move-flags';
import { blockDepthProblem, depthProblem } from './tree';
import { addTagRowTx } from './task-tags';
import { setPropertyValueTx } from './task-values';
import type { PropertyRows } from './task-options';
import type { CompletionHint, Tx } from './tx';
import type { Clock } from './clock';
import { statusOf } from './status';
import { kindColumn, kindProblem, withKindAsStored } from './task-kind';
import { writtenChanges } from './decisions';
import { oneLineName, type NamedRow } from './one-line';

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
  if (isDateField(field))
    return v !== null && !isIsoDate(v) ? `The ${dateName(field)} needs a date (YYYY-MM-DD).` : null;
  if (isTimeField(field))
    return v !== null && literalProblem('time', v)
      ? `The ${timeWord(field)} time needs ${literalProblem('time', v)}.`
      : null;
  switch (field) {
    case 'title':
      return !v || !oneLineName(v) ? 'A task needs a title.' : null; // [DATA-68] judged as it will be stored
    case 'status':
      return !v || !(STATUS_VALUES as readonly string[]).includes(v) ? 'Status must be open or done.' : null;
    case 'notes':
      return null;
    case 'kind':
      return kindProblem(v);
  }
}

/** [EXP-09] Every task field `taskFieldProblem` checks, once each: a write's patch and an import ask it of these. */
export const CHECKED_TASK_FIELDS: readonly (PatchedField | TimeField)[] = [
  ...new Set<PatchedField | TimeField>([...PATCHED_FIELDS, ...TIME_FIELDS]),
];

/** A patch checked: its text columns as written, and its date and time edits ([DATA-46]); [DROP-13] a drop's copy's too. */
export function validatePatch(patch: TaskPatch): { fields: Row & NamedRow; edits: DateEdits } {
  const fields: Row & NamedRow = {};
  const edits: Record<string, string | null> = {};
  for (const field of CHECKED_TASK_FIELDS) {
    const raw = (patch as Record<string, unknown>)[field];
    if (raw === undefined) continue;
    const v = typeof raw === 'string' ? raw : null;
    const problem = taskFieldProblem(field as PatchedField | TimeField, v);
    if (problem) throw new CoreError(problem);
    if (isDateField(field) || isTimeField(field)) edits[field] = v;
    else if (field === 'title')
      fields.title = oneLineName(v as string); // [DATA-68]
    else fields[field] = writtenAs(field, v);
  }
  return { fields, edits };
}

/** A checked field's value as written, but the title's: a task's kind as none ([DATA-69], ADR 260 decision 14). */
const writtenAs = (field: string, v: string | null): string | null => (field === 'kind' ? kindColumn(v) : v);

/** A date's name in running text (`do date`, `due date`, `deadline`), from the catalogue. */
const dateName = (field: DateField): string => builtinField(field)?.label.toLowerCase() ?? field;

/** The word of the date a time belongs to (`do`, `due`, `deadline`), from the catalogue. */
const timeWord = (time: TimeField): string => {
  const date = DATE_FIELDS.find((f) => DATE_GROUPS[f].time === time);
  return (date && builtinField(date)?.word) ?? time;
};

/** [DATA-45] Every date group empty: a new task's, before its edits. */
const noDates = (): Row => Object.assign({}, ...DATE_FIELDS.map((f) => dateGroup(f, null, null, null)));

// ---------------------------------------------------------------------------
// Mutations; the live tasks they read are `live-tasks.ts`, a task's tags `task-tags.ts`, its values `task-values.ts`,
// deleting it `trash.ts`.

/**
 * B-85: the live tasks `ids` made `status` ([DATA-07]: `completed_at` with it, one time for the step), each read once in a
 * query per `IN_CHUNK` and handed to the step (B-86), not each alone; a task already there is left as it is, and a task
 * gone is refused, as `liveTask` words it, before anything is written. Every completion and reopening goes through it:
 * [DATA-58] a completion is recorded for the step's end (`tx.complete`, written by `writeCompletionsTx`), a reopening
 * written at once.
 */
export const setStatusesTx = (tx: Tx, ctx: CoreContext, ids: readonly string[], status: Status): Promise<void> =>
  statusesTx(tx, ctx, { ids, status });

/** `setStatusesTx`, a completion carrying what a drop planned for it ([DROP-13], D135; R-418: through here, as every other). */
async function statusesTx(
  tx: Tx,
  ctx: CoreContext,
  w: { ids: readonly string[]; status: Status; hint?: CompletionHint | undefined },
): Promise<void> {
  const { status, hint } = w;
  for (const row of await liveRowsAheadTx(tx, ctx, w.ids)) {
    if (statusOf(row.status) === status) continue;
    if (status === 'done') tx.complete(String(row.id), hint);
    else await tx.update('task', String(row.id), { status, completed_at: null }); // [DATA-07] cleared on reopening
  }
}

/**
 * [CMD-60] Columns a write adds in its one insert or update (ADR 157), from the stored row (none for a new task) and the date
 * groups it writes: a typed repeat's (`typedRepeatColumns`, `rowRepeat`). Both task writers take it (R-433).
 */
export type MoreColumns = (row: Row | null, groups: Row) => Row;

/** A new task as `createTaskTx` writes it, with the columns a typed repeat adds (`moreColumns`). */
export type TaskInsert = NewTask & { moreColumns?: MoreColumns | undefined };

/**
 * [DATA-46] A new task's own date groups, as the write stores them: the patch's dates checked (`validatePatch`), then each
 * group whole, a time set taking the clock's zone. One composition for the write, the summary line's preview and where
 * the entry row opens (`newTaskPlace`; R-485).
 */
export function newTaskGroups(input: TaskPatch, clock: Pick<Clock, 'today' | 'timeZone'>): Row {
  const dates = Object.fromEntries(
    [...DATE_FIELDS, ...TIME_FIELDS].flatMap((f) => (input[f] === undefined ? [] : [[f, input[f]]])),
  ); // its dates alone: a plan's title may be a placeholder
  return editedGroups(validatePatch(dates).edits, null, clock);
}

/**
 * A new task's own columns as its insert writes them, its title, place and created stamps aside: none of its dates,
 * notes or repeat but what it is given, its flags, its fields checked (`validatePatch`, open unless it says otherwise),
 * its completion time when it is created done (`now`, read only then), its date groups (a time set takes the clock's
 * zone, on today's date when none is given, [DATA-47]) and what `moreColumns` adds. `createTaskTx` writes exactly
 * these, and a view's check reads the task it plans from them ([DATA-63], `plannedRow`).
 */
export function newTaskColumns(
  input: TaskInsert,
  at: { clock: Pick<Clock, 'today' | 'timeZone'>; now: () => string },
): Row {
  const { title: _title, ...rest } = input; // a plan's title may be a placeholder: the insert checks and writes it
  const { fields } = validatePatch({ status: 'open', ...rest });
  // arch-exception(completion-write): a task created done isn't a completion ([DATA-58]): it records none, and a repeat set on it is refused ([DATA-53], `repeatPlan`)
  if (fields.status !== 'open') fields.completed_at = at.now();
  const groups = newTaskGroups(input, at.clock);
  return {
    notes: null,
    ...noDates(),
    completed_at: null,
    recurrence: null,
    inbox: flagColumn(input.inbox),
    someday: flagColumn(input.someday),
    ...withKindAsStored(fields), // [DATA-69] a task's insert writes no kind (ADR 260 decision 14)
    ...groups,
    ...input.moreColumns?.(null, groups),
  };
}

export async function createTaskTx(tx: Tx, ctx: CoreContext, schema: Schema, input: TaskInsert): Promise<string> {
  const parentId = input.parentId ?? null;
  if (parentId !== null) await liveTask(ctx, parentId);
  const tooDeep = parentId === null ? null : await depthProblem(ctx, parentId, null);
  if (tooDeep) throw new CoreError(tooDeep);
  // created done: completed at the step's one time, as its created_at
  const columns = {
    ...validatePatch({ title: input.title }).fields,
    ...newTaskColumns(input, { clock: ctx.clock, now: () => tx.time() }),
  };
  const id = ctx.ids();
  tx.insert(
    'task',
    {
      parent_id: parentId,
      order_key: await taskPositionKey(tx, ctx, { parent: parentId, position: input.position ?? 'last', id }),
      ...columns,
      created_at: tx.time(), // [DATA-35]; the step's time, as its completed_at (R-344)
      created_by: ctx.device,
    },
    id,
  );
  for (const tag of input.tags ?? []) await addTagRowTx(tx, ctx, id, tag);
  for (const [key, value] of Object.entries(input.props ?? {}))
    await setPropertyTx(tx, ctx, schema, id, key, value, { touch: false });
  return id;
}

/** [DATA-20]–[DATA-22] one row per (task, property), addressed by the property's id; [DATA-40] a multi-select's options as rows. */
export async function setPropertyTx(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  taskId: string,
  key: string,
  value: unknown,
  o: { touch?: boolean; read?: PropertyRows | undefined } = {},
): Promise<void> {
  const property = propertyByKey(schema, key, { flagged: false }); // a key typed: valid keys only (ADR 125)
  await setPropertyValueTx(tx, ctx, { property, taskId, value, touch: o.touch !== false, read: o.read });
}

/**
 * B-96: the same own fields and flags ([DATA-31]: null inherits again) written on every live task of `ids`, their rows
 * read together (`liveRowsAheadTx`), not a query or two per task. A status goes through `setStatusesTx` alone, with its
 * completed_at (R-343). Every update of a task's own fields and flags goes through it, but those that write a flag with
 * the rest of a row: a new task's (`createTaskTx`), a move's settled ones (`moveTaskTx`, `settledOver`) and a restored
 * task whose parent is gone (`restoreTask`, into the Inbox); each encodes a flag by `flagColumn` (R-355).
 */
export async function updateTasksTx(
  tx: Tx,
  ctx: CoreContext,
  ids: readonly string[],
  patch: TaskUpdatePatch,
  flags: readonly (readonly [FlagField, boolean | null])[],
): Promise<void> {
  const { fields, edits } = validatePatch(patch); // checked before anything is read or written
  const values: Row = { ...fields };
  for (const [field, value] of flags) values[field] = flagColumn(value);
  const rows = await liveRowsAheadTx(tx, ctx, ids);
  const asked = flags.some(([f, v]) => f === 'inbox' && v === true) ? ['inbox'] : []; // [DATA-63] *Inbox: yes*, the agent's `inbox: true`
  if (!Object.keys(values).length && !Object.keys(edits).length && !patch.moreColumns) return;
  for (const row of rows) {
    const groups = editedGroups(edits, row, ctx.clock); // [DATA-46] each task's groups from its own row: a date alone keeps that task's time and zone
    await tx.update('task', String(row.id), { ...values, ...groups, ...patch.moreColumns?.(row, groups) });
    const written = writtenChanges(row, { ...values, ...groups }); // [DATA-63] for the step's end
    tx.decide(String(row.id), written.changes, [...asked, ...written.asked]);
  }
}

/** An update's patch, with the columns a row edit's repeat adds (`moreColumns`). */
type TaskUpdatePatch = Omit<TaskPatch, 'status'> & { moreColumns?: MoreColumns | undefined };

/**
 * [TREE-01], [TREE-02], [TREE-03], [TREE-04], [TREE-07] Moves the task under `to.parent`, at `to.position` (last by default).
 * Under a new parent its inherited yes/no values are what [TREE-15] leaves, with `to.flags` laid over them, written
 * once with the move (ADR 157); it returns them (null: no new parent, nothing rebased).
 */
export async function moveTaskTx(
  tx: Tx,
  ctx: CoreContext,
  id: string,
  to: { parent: string | null; position?: Position; flags?: SettledFlags },
): Promise<SettledFlags | null> {
  return (
    (await moveTasksTx(tx, ctx, [id], { parent: to.parent, position: to.position, flags: () => to.flags })).get(id) ??
    null
  );
}

/**
 * `moveTaskTx` for `ids` moved together, in their order, under one parent at `to.position` (a block, ADR 081): each checked,
 * rebased and keyed as `moveTaskTx` does one, but read once for the block (B-103: one at a time, about 10 queries a task,
 * Move to… a task on 2,000 took 38 s). `flags`: the values a step settled for each task, laid over what [TREE-15] leaves.
 * Each task's flags written, by id (null: no new parent).
 */
export async function moveTasksTx(
  tx: Tx,
  ctx: CoreContext,
  ids: readonly string[],
  to: {
    parent: string | null;
    position?: Position | undefined;
    flags?: ((id: string) => SettledFlags | undefined) | undefined;
  },
): Promise<Map<string, SettledFlags | null>> {
  const { parent: parentId, position = 'last' } = to;
  const rows = new Map(
    (await liveRowsAheadTx(tx, ctx, parentId === null ? ids : [...ids, parentId])).map((r) => [String(r.id), r]),
  );
  const from = (id: string) => textOrNull(rows.get(id)?.parent_id); // as `liveTask` reads it (review F4 of 2d10899)
  if (parentId !== null) {
    if (ids.includes(parentId) || (await descendantsOfAll(ctx, ids)).includes(parentId)) {
      throw new CoreError('A task can’t be moved into its own subtree.');
    }
    const tooDeep = await blockDepthProblem(
      ctx,
      parentId,
      ids.map((id) => ({ id, from: from(id) })),
    );
    if (tooDeep) throw new CoreError(tooDeep);
  }
  const keys = await blockPositionKeys(tx, ctx, { parent: parentId, position, ids });
  const rebased = await rebasedFlagsOf(
    ctx,
    ids.filter((id) => from(id) !== parentId),
    parentId,
  );
  const settled = new Map([...rebased].map(([id, flags]) => [id, settledOver(flags, to.flags?.(id))]));
  await readAheadTx(
    tx,
    ctx,
    'task_prop',
    [...settled].flatMap(([id, flags]) => flags.props.map(([p]) => taskPropId(ctx, id, p))),
  );
  const out = new Map<string, SettledFlags | null>();
  for (const [i, id] of ids.entries()) {
    const flags = settled.get(id) ?? null;
    await tx.update('task', id, { parent_id: parentId, order_key: keys[i] as string, ...flags?.task });
    for (const [propertyId, value] of flags?.props ?? []) {
      await tx.upsert('task_prop', taskPropId(ctx, id, propertyId), {
        task_id: id,
        property_id: propertyId,
        value,
        ...revived('task_prop'),
      });
    }
    out.set(id, flags && writtenFlags(flags));
  }
  return out;
}

/** [TREE-11] What happens to the open subtasks of the tasks being completed. */
export type SubtaskChoice = 'all' | 'only-this';

/** The open tasks being completed and the open subtasks below them, which the caller must choose about. */
export interface CompletionChoice {
  /** Each with its kind ([DATA-69]): the question dismisses a reminder ([UI-122]). */
  tasks: { id: string; title: string; kind: TaskKind }[];
  openSubtasks: string[];
}

/**
 * [TREE-11] The question completing asks, the one owner for `completeTasks` and a drop that completes (ADR 131, Q81):
 * `completing` (the callers pass only the open ones) and the open subtasks below them that aren't among `chosen`; undefined when there are
 * none, so nothing needs asking.
 */
export async function completionQuestion(
  ctx: CoreContext,
  completing: readonly { id: string; title: string; kind: TaskKind }[],
  chosen: readonly string[],
): Promise<CompletionChoice | undefined> {
  const among = new Set(chosen);
  const below = (
    await openBelowAll(
      ctx,
      completing.map((t) => t.id),
    )
  ).filter((id) => !among.has(id));
  return below.length ? { tasks: [...completing], openSubtasks: below } : undefined;
}

/** [TREE-11] The open tasks below any of `ids`, at every level, each once: what completing them asks about; one walk per `IN_CHUNK` roots, not one per task (`open_below`, R-61; B-85). */
export async function openBelowAll(ctx: CoreContext, ids: readonly string[]): Promise<string[]> {
  const rows = await inChunks(ids, (chunk, marks) =>
    ctx.storage.query<{ id: string }>({
      sql: `WITH RECURSIVE ${openBelowCte(`id IN (${marks})`)} SELECT DISTINCT id FROM open_below`,
      params: chunk,
    }),
  );
  return [...new Set(rows.map((r) => r.id))];
}

/**
 * Completing one task, alone: [TREE-11]'s "all" is the operation's, which completes the open subtasks its question
 * named, each once (R-317: a walk per task reached a selected subtask twice). [TREE-12] Completing the last open child
 * never completes its parent.
 */
export const completeTaskTx = (tx: Tx, ctx: CoreContext, id: string, hint?: CompletionHint): Promise<void> =>
  statusesTx(tx, ctx, { ids: [id], status: 'done', hint }); // R-418

export const reopenTaskTx = (tx: Tx, ctx: CoreContext, id: string): Promise<void> =>
  setStatusesTx(tx, ctx, [id], 'open');

// ---------------------------------------------------------------------------
// Property definitions ([DATA-11], [DATA-12]); their writes are operations (`operations/properties.ts`).

/** The order key of a new property `id`: after every other (ADR 081). */
export const nextPropertyOrder = (schema: Schema, id: PropId): string =>
  appendKey(lastReadableKey(allProperties(schema).map((p) => p.order_key)), id); // Q44

/** Where a dragged task lands relative to a target row. */
export type DropPlacement = 'before' | 'after' | 'inside';

/**
 * [TREE-06] Plans a drop in the list. With a manual sort a task can land between siblings;
 * with any other sort only the parent can change, so every drop means "child of the target".
 * [TREE-03] Dropping into its own subtree is rejected by the move itself.
 */
export async function planListDrop(
  ctx: CoreContext,
  targetId: string,
  placement: DropPlacement,
  view: Sorted | undefined,
): Promise<{ parentId: string | null; position: Position }> {
  if (!ordersByHand(view) || placement === 'inside') return { parentId: targetId, position: 'last' };
  const target = await liveTask(ctx, targetId);
  const parentId = target.parent_id;
  return { parentId, position: placement === 'before' ? { before: targetId } : { after: targetId } };
}

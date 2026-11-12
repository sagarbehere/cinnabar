// Domain operations on tasks, addressed by id (ADR 077). Every rule about what a write does lives
// here, so the app's commands and the agent's tools (Phase 8) get the same answer. Each runs
// inside the caller's transaction, so a command stays one undo step.
import { ordersByHand, type Sorted } from '../sorting';
import { drawnNeighbour, drawnTimedAll, type DrawnRow } from '../drawn';
import { FLAG_FIELDS, isFlagField, type Change, type FlagField, type PropId } from '@cinnabar/filter';
import type { Changed } from '../changed';
import { CoreError, type CoreContext } from '../context';
import { findPropertyByKey, getTask, propertyById, propertyByKey, decodedTasksOf, type PropertyDef, type Schema } from '../query';
import { optionLists, readPropertyRowsTx } from '../task-options';
import { taskTagId } from '../ids';
import { TIME_FIELDS } from '../date-group';
import { changedOwnValues, inheritedLists, ownValues } from '../own-values';
import { previewRowEdit, type RowEdit } from '../row-edit';
import { knownOptions } from '../values';
import {
  CHECKED_TASK_FIELDS, deleteBranchTx, liveRowsAheadTx, liveTask, liveTaskStates, liveTasks, moveTaskTx, normalizeTagOrThrow, completionQuestion, planListDrop, setStatusesTx,
  moveTasksTx, setPropertyValueTx, setPropertyValuesTx, setTagsTx, tagsOfAll, updateTasksTx, writeTagsTx, type CompletionChoice, type DropPlacement, type SubtaskChoice, type TaskPatch,
} from '../tasks';
export type { CompletionChoice, SubtaskChoice } from '../tasks';
import { movingBlock, siblingsOf, type Position } from '../ordering';
import { indentMoves, outdentMoves } from '../indent-moves';
import type { Tx } from '../tx';
import { readAheadTx } from '../chunks';
import { editWithRepeatTx } from '../typed-repeat';
import { applyViewToTasksTx, createTaskInViewTx, isDropTarget, makeNewTaskTx, type NewTaskInput, type ViewApplyResult } from '../into-view';
import { getView } from '../views';
import { reopenedSeries, type Reopened } from '../reopened-series';
import { stillRepeats } from '../recurrence';
import { statusOf } from '../status';

export interface CreateTask extends NewTaskInput {
  /** The view the task is created in: its add rules fill the task in when it can take tasks ([CMD-10], [DROP-07]). */
  viewId?: string | undefined;
  /** [CMD-22] Keep `parentId` even when the view's rules would choose a parent (a task created below another). */
  keepParent?: boolean | undefined;
}

/** The fields a task input may name: a new task's (`CreateTask`), and an update's (`TaskUpdate`). */
// [DATA-46] The fields a task edit names (`CHECKED_TASK_FIELDS`: a date's time of day too, which the group writer turns into the group).
const NEW_TASK_FIELDS: ReadonlySet<string> = new Set([...CHECKED_TASK_FIELDS, ...FLAG_FIELDS, 'parentId', 'position', 'tags', 'props', 'repeat', 'viewId', 'keepParent']);
// arch-exception(builtin-field-list): built from the catalogue's lists; 'tags' and 'props' are the patch's own keys, not a list of fields
const UPDATE_FIELDS: ReadonlySet<string> = new Set([...CHECKED_TASK_FIELDS.filter((f) => f !== 'status'), ...FLAG_FIELDS, 'tags', 'props']);

/** [AGENT-10] [AGENT-12] One check of a task input's fields: one it doesn't know is refused before anything is written (ADR 129). */
function refuseUnknownFields(input: object, known: ReadonlySet<string>, what: string): void {
  const unknown = Object.entries(input).find(([k, v]) => v !== undefined && !known.has(k))?.[0];
  if (unknown !== undefined) throw new CoreError(`“${unknown}” isn’t a field ${what}.`);
}

export interface CreatedTask {
  id: string;
  /** What the view's rules changed ([DROP-09]). */
  changes: Change[];
  /** [CMD-20] The view couldn't hold tasks, so the task went to the Inbox instead. */
  inboxInstead: boolean;
  /** [CMD-60] The repeat it was made with, as shown ([CMD-59]). */
  repeat?: string | undefined;
}

/**
 * Creates a task ([VIEW-13], [CMD-10], [CMD-19], [CMD-20], [AGENT-10]). In a view that can take tasks,
 * the view's add rules fill it in (a subtask keeps its parent). Otherwise a top-level task goes to
 * the Inbox, unless the input says `inbox: false`; a subtask inherits from its parent.
 */
export async function createTask(tx: Tx, ctx: CoreContext, schema: Schema, input: CreateTask): Promise<CreatedTask> {
  refuseUnknownFields(input, NEW_TASK_FIELDS, 'a new task can have'); // [AGENT-10] as an update refuses one (ADR 129)
  const { viewId, keepParent, ...task } = input;
  const view = viewId === undefined ? undefined : await getView(ctx, viewId);
  if (view && isDropTarget(ctx, schema, view)) {
    return { ...(await createTaskInViewTx(tx, ctx, schema, { view, task, keepParent: keepParent === true })), inboxInstead: false };
  }
  const topLevel = (task.parentId ?? null) === null;
  const made = await makeNewTaskTx(tx, ctx, schema, { input: topLevel ? { ...task, inbox: task.inbox ?? true } : task, changes: [] }); // [DATA-31] typed options add to what it inherits
  return { ...made, changes: [], inboxInstead: view !== undefined && topLevel };
}

export type Completed =
  /** [AGENT-11] Every id it completed: the open tasks asked for, and with `subtasks: 'all'` the open subtasks below them (ADR 129). */
  | { completed: string[]; subtasks: string[] }
  /** Nothing was written: the tasks have open subtasks, and the caller must choose ([TREE-11], [AGENT-11]). */
  | { needsChoice: CompletionChoice };

/**
 * Completes the open tasks among `ids`; done ones are left alone ([CMD-26]). When they have open
 * subtasks (not among `ids`) and `subtasks` isn't given, nothing is written and the result names
 * them: the app asks (ADR 044), the agent chooses ([AGENT-11], Q34). [TREE-12] Never completes a parent.
 */
export async function completeTasks(tx: Tx, ctx: CoreContext, _schema: Schema, input: { ids: readonly string[]; subtasks?: SubtaskChoice | undefined }): Promise<Completed> {
  // B-85: the selection read once, its walk below once, its rows read ahead: queries per `IN_CHUNK`, not per task
  const open = (await liveTaskStates(ctx, input.ids)).filter((t) => t.status === 'open').map((t) => ({ id: t.id, title: t.title }));
  const question = await completionQuestion(ctx, open, input.ids);
  if (question && input.subtasks === undefined) return { needsChoice: question };
  const subtasks = input.subtasks ?? 'only-this';
  // R-317: each task written once, with one `completed_at` for the step. With "all", the open subtasks the question named
  // (none of them selected), not each task's own walk, which reaches a selected subtask of a selected task a second time.
  const below = subtasks === 'all' ? (question?.openSubtasks ?? []) : [];
  await setStatusesTx(tx, ctx, [...open.map((t) => t.id), ...below], 'done');
  return { completed: open.map((t) => t.id), subtasks: below };
}

/** Reopens the tasks; reopening never asks about subtasks ([TREE-11]). A task gone is refused, as `liveTask` words it. */
export async function reopenTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<Reopened[]> {
  const done = (await liveRowsAheadTx(tx, ctx, input.ids)).filter((row) => statusOf(row.status) !== 'open'); // a task gone is refused (R-321)
  await setStatusesTx(tx, ctx, done.map((row) => String(row.id)), 'open');
  return reopenedSeries(ctx, done); // [UI-104] a done occurrence's series, which still repeats
}

/**
 * Moves the tasks under `parent` (null: the top level), the block at `position` (last when not given)
 * ([TREE-02]–[TREE-04]); `moveTasksTx` refuses a move into a task's own subtree ([TREE-03]) or too deep, for any of
 * them, before anything is written. The block keeps its drawn order, each after the one before (ADR 081), checked and
 * keyed together (B-103; review F5 of 2d10899).
 */
export async function moveTasks(
  tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; parent: string | null; position?: Position | undefined; drawn?: readonly DrawnRow[] | undefined },
): Promise<void> {
  // the block keeps its order (ADR 081), checked and keyed together (B-103)
  await moveTasksTx(tx, ctx, await movingBlock(ctx, input.ids, input.drawn), { parent: input.parent, position: input.position });
}

/**
 * [TREE-06] [CMD-08] Drops the tasks before, after or inside the target, as one block in tree order;
 * where the view's sort isn't manual, or a task of the "At a time" section is dropped, only inside (ADR 081, [VIEW-20]).
 */
export async function dropTasks(
  tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; target: string; placement: DropPlacement; view: Sorted | undefined; drawn?: readonly DrawnRow[] | undefined },
): Promise<void> {
  if (input.ids.includes(input.target)) throw new CoreError('A task can’t be dropped onto itself.');
  // [TREE-06] [VIEW-20] A task drawn in the "At a time" section is placed by its time: dropped, only its parent changes. Where it lands
  // beside one is the drop line's (ui's `listDropAt`), which places nothing between section rows; the target may be a section
  // task's own row in the tree, where a sibling may land (review D1 of a5218e7: one rule, not two).
  const timedIds = input.drawn ? drawnTimedAll(input.drawn) : new Set<string>(); // one pass (review N2 of e5399a9)
  const byTime = input.ids.some((id) => timedIds.has(id));
  const plan = await planListDrop(ctx, input.target, byTime ? 'inside' : input.placement, input.view);
  await moveTasks(tx, ctx, { ids: input.ids, parent: plan.parentId, position: plan.position, drawn: input.drawn });
}

/**
 * [CMD-09] Moves one task one place up (-1) or down (1) among its siblings, past the sibling drawn next to it (`drawn`,
 * ADR 166: one the view hides is passed over), or with no list the stored one; at the end it stays. Only where the view
 * orders siblings by hand (`ordersByHand`): elsewhere sibling order isn't what the list shows ([TREE-06]).
 */
export async function moveAmongSiblings(
  tx: Tx, ctx: CoreContext, input: { id: string; direction: -1 | 1; view: Sorted | undefined; drawn?: readonly DrawnRow[] | undefined },
): Promise<void> {
  if (!ordersByHand(input.view)) throw new CoreError('Tasks move among their siblings only in a view sorted by hand.');
  const parent = (await liveTask(ctx, input.id)).parent_id;
  const sibs = await siblingsOf(tx, ctx, parent);
  const neighbour = input.drawn ? drawnNeighbour(input.drawn, input.id, input.direction, new Set([input.id])) : sibs[sibs.findIndex((s) => s.id === input.id) + input.direction]?.id;
  if (!neighbour || !sibs.some((s) => s.id === neighbour)) return; // a flat view's neighbour may have another parent: not a sibling
  await moveTaskTx(tx, ctx, input.id, { parent, position: input.direction === -1 ? { before: neighbour } : { after: neighbour } });
}

/**
 * Applies a view's rules to the tasks, as a drop on it does ([CMD-11], [DROP-01]). A view that can't
 * take tasks is refused before anything is written ([DROP-07], [PROP-18]).
 */
export async function moveToView(
  tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; viewId: string; subtasks?: SubtaskChoice | undefined },
): Promise<{ viewName: string; results: ViewApplyResult[] } | { needsChoice: CompletionChoice }> {
  const view = await getView(ctx, input.viewId);
  if (!isDropTarget(ctx, schema, view)) throw new CoreError(`Tasks can’t be moved to “${view.name}”.`);
  await liveTasks(ctx, input.ids); // R-321: refused before anything is written, not one task's "failed" among the others
  const applied = await applyViewToTasksTx(tx, ctx, schema, { view, ids: input.ids, subtasks: input.subtasks }); // [TREE-11] a rule that completes asks (ADR 131)
  return 'needsChoice' in applied ? applied : { viewName: view.name, results: applied };
}

/**
 * Moves the tasks and their subtasks to the Trash ([TREE-13], [CMD-23]). A task whose ancestor is
 * among `ids` goes with that ancestor, not on its own. Returns the tasks deleted at the top and how
 * many subtasks went with them.
 */
export async function deleteTasks(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[] }): Promise<{ deleted: string[]; subtasks: number; repeating: number }> {
  // R-317: the tops from the stored rows, not the schema of the last refresh (sync may have moved one under another);
  // one `deleted_at` for the step, so a branch that overlaps another (a loop not yet repaired, a task below one, both
  // tops to `movingBlock`) writes the same value; a top an earlier branch took is no deletion of its own.
  const repeats = new Set((await liveRowsAheadTx(tx, ctx, input.ids)).flatMap((row) => (stillRepeats(row) === null ? [] : [String(row.id)]))); // [UI-104] D140
  const gone = new Set<string>();
  const deleted: string[] = [];
  for (const id of await movingBlock(ctx, input.ids)) {
    if (gone.has(id)) continue;
    for (const t of await deleteBranchTx(tx, ctx, id)) gone.add(t); // one deleted_at for the step (`Tx.time()`)
    deleted.push(id);
  }
  return { deleted, subtasks: gone.size - deleted.length, repeating: deleted.filter((id) => repeats.has(id)).length }; // [UI-104] series that no longer repeat
}

/** [AGENT-16] A change to a list as a delta: what to add and what to remove, applied together (§4 rule 2). */
interface ListDelta {
  add?: readonly string[] | undefined;
  remove?: readonly string[] | undefined;
}

/**
 * A change to a list of tags or of a multi-select's options ([CMD-25], [CMD-34], [AGENT-16]): a delta, or one
 * item to toggle; never both, and never a whole list, which would undo another device's change (R-174).
 */
export type ListChange = (ListDelta & { toggle?: never }) | { toggle: string; add?: never; remove?: never };

/**
 * [CMD-25] [CMD-34] One task's list after a change: `add` merges and `remove` takes out, in one step, so
 * the list is written once (an item in both is removed, R-126); `toggle` adds the item, or takes it out
 * when every task being changed has it (`allHave`).
 */
function listAfter(list: readonly string[], change: ListChange, allHave: boolean): string[] {
  if (change.toggle !== undefined) return allHave ? list.filter((x) => x !== change.toggle) : [...new Set([...list, change.toggle])];
  const removed = new Set(change.remove ?? []);
  return [...new Set([...list, ...(change.add ?? [])])].filter((x) => !removed.has(x));
}

const sameItems = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Writes each task's new list, skipping the tasks it leaves as they were (`docs/architecture.md` §4 rule 1). */
async function changeLists(lists: readonly (readonly [string, string[]])[], change: ListChange, write: (id: string, list: string[]) => Promise<void>): Promise<void> {
  const { toggle } = change;
  const allHave = toggle !== undefined && lists.length > 0 && lists.every(([, list]) => list.includes(toggle));
  for (const [id, list] of lists) {
    const next = listAfter(list, change, allHave);
    if (!sameItems(list, next)) await write(id, next);
  }
}

const normalizedTags = (change: ListChange): ListChange =>
  change.toggle !== undefined ? { toggle: normalizeTagOrThrow(change.toggle) } : { add: change.add?.map(normalizeTagOrThrow), remove: change.remove?.map(normalizeTagOrThrow) };

/**
 * [AGENT-16] Every tag of the tasks removed (`tags: null`, ADR 129): the rows each holds here, as stored (review F2 of
 * effcfc5), read per `IN_CHUNK` with the rows it deletes (B-98), not per task. The tasks' own rows are read ahead already.
 */
async function clearTags(tx: Tx, ctx: CoreContext, ids: readonly string[]): Promise<void> {
  const held = await tagsOfAll(ctx, ids);
  await readAheadTx(tx, ctx, 'task_tag', ids.flatMap((id) => (held.get(id) ?? []).map((tag) => taskTagId(ctx, id, tag))));
  for (const id of ids) await writeTagsTx(tx, ctx, { taskId: id, from: held.get(id) ?? [], to: [] });
}

/** Changes the tags of the tasks ([CMD-25], [CMD-34], R6 of ADR 077). Tags are rows, one per tag ([DATA-24]). */
export async function changeTags(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] } & ListChange): Promise<void> {
  const { ids, ...raw } = input;
  await liveTasks(ctx, ids); // R-321: a task in the Trash or gone is refused before anything is written
  const change = normalizedTags(raw as ListChange);
  // B-85: every task's tags, its row and the tag rows the change can write, each read in a query per `IN_CHUNK`, not per task
  const held = await tagsOfAll(ctx, ids);
  const named = [...(change.add ?? []), ...(change.remove ?? []), ...(change.toggle !== undefined ? [change.toggle] : [])];
  await readAheadTx(tx, ctx, 'task', ids);
  await readAheadTx(tx, ctx, 'task_tag', ids.flatMap((id) => named.map((tag) => taskTagId(ctx, id, tag))));
  const lists = ids.map((id) => [id, held.get(id) ?? []] as const);
  await changeLists(lists, change, (id, tags) => writeTagsTx(tx, ctx, { taskId: id, from: held.get(id) ?? [], to: tags }));
}

/**
 * The property a value is set on, by its id: a valid key ([PROP-22]), or a [DATA-39] twin hidden since the pick,
 * whose value waits under its id for the repair (Q69): never another property that holds the key now.
 */
export const valueProperty = (schema: Schema, id: PropId) => propertyById(schema, id, { flagged: false, hidden: true });

/** A multi-select's lists as the tasks show them: from `tasks_v`, or a hidden twin's own rows, which `tasks_v` doesn't show. */
async function shownLists(ctx: CoreContext, schema: Schema, p: PropertyDef, ids: readonly string[]): Promise<(readonly [string, string[]])[]> {
  const rows = await decodedTasksOf(ctx, schema, ids); // the live tasks among them, either way (no order or open count needed)
  if (schema.hidden.includes(p)) {
    const own = await optionLists(ctx, p); // a twin's rows: few, and gone at the repair
    return rows.map((r) => [r.id, knownOptions(p, own.get(r.id) ?? [])] as const);
  }
  return rows.map((r) => [r.id, knownOptions(p, Array.isArray(r[p.key]) ? (r[p.key] as string[]) : [])] as const);
}

/** Changes a multi-select property's options on the tasks, by the property's id ([CMD-25], R6 of ADR 077, ADR 125 decision 5). */
export async function changeOption(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; id: PropId } & ListChange): Promise<void> {
  const { ids, id, ...change } = input;
  const p = valueProperty(schema, id);
  if (p.type !== 'multi_select') throw new CoreError(`${p.name} isn’t a multi-select property.`);
  await liveTasks(ctx, ids); // R-321: refused, not skipped, before anything is written
  // [DATA-12] A pick keeps only the options the property still has: an unknown one is replaced (ADR 087).
  const lists = await shownLists(ctx, schema, p, ids);
  // B-98: the tasks' rows and the property's, read per `IN_CHUNK` and handed to each task's write, not read per task.
  // The rows the change can make: the list it starts from, which holds what the task inherits (review F2 of 63e44a5:
  // an inherited option becomes its own row), and its added or toggled option.
  const made = [...(change.add ?? []), ...(change.toggle !== undefined ? [change.toggle] : [])];
  await readAheadTx(tx, ctx, 'task', ids);
  const read = await readPropertyRowsTx(tx, ctx, p.id, lists.map(([taskId, list]) => ({ taskId, options: [...new Set([...list, ...made])] })));
  await changeLists(lists, change as ListChange, (taskId, value) => setPropertyValueTx(tx, ctx, { property: p, taskId, value, read }));
}

/**
 * [PROP-20] Sets one property's value on the tasks, by the property's id (ADR 125 decision 5): a value of its type,
 * or null to clear it (a multi-select's own options too, [AGENT-16]); a multi-select's change otherwise is a delta.
 */
export async function setPropertyValue(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; id: PropId; value: unknown }): Promise<void> {
  const p = valueProperty(schema, input.id);
  if (p.type === 'multi_select' && input.value !== null) return changeOption(tx, ctx, schema, { ids: input.ids, id: p.id, ...listDelta(input.value, p.name) });
  await setPropertyValuesTx(tx, ctx, { property: p, ids: input.ids, value: input.value }); // R-321: every task live first; B-96
}

/**
 * What `updateTask` may change: the title, notes, dates and do time, the own Inbox and Someday
 * values (null inherits again, [DATA-31]) and custom properties by key. Never `status` ([AGENT-12]).
 */
export type TaskUpdate = Omit<TaskPatch, 'status'> & Partial<Record<FlagField, boolean | null>> & {
  /** Custom property values by key; a multi-select's as `{ add, remove }` ([AGENT-16]). */
  props?: Readonly<Record<string, unknown>>;
  /** [AGENT-16] Tags added and removed, never a whole list; `null` clears them (ADR 129). */
  tags?: ListDelta | null;
};

/** A delta as written, or the refusal of a whole list ([AGENT-16]). */
function listDelta(value: unknown, what: string): ListDelta {
  const d = value as ListDelta | null;
  const isList = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((s) => typeof s === 'string'));
  if (typeof d !== 'object' || d === null || Array.isArray(d) || !isList(d.add) || !isList(d.remove)) {
    throw new CoreError(`Change ${what} with { add, remove }: a whole list would undo a change another device made meanwhile.`);
  }
  return d;
}

const isPatchField = (f: string): f is Exclude<keyof TaskPatch, 'status'> => f !== 'status' && (CHECKED_TASK_FIELDS as readonly string[]).includes(f);

/**
 * Changes one task's fields ([AGENT-12]). Completing goes through `completeTasks` and reopening
 * through `reopenTasks`, so `status` is refused, as is any field it doesn't know. Empty notes are
 * stored as none.
 */
export async function updateTask(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: string; patch: TaskUpdate }): Promise<void> {
  await updateTasks(tx, ctx, schema, { ids: [input.id], patch: input.patch });
}

/**
 * The same update on every task of `ids` (the selection's flags, [CMD-18], [CMD-52]): `updateTask`'s, with the tasks' rows
 * and their plain values' rows read in one query per `IN_CHUNK` (B-96: 28,861 queries on every task selected, B-85's class).
 */
export async function updateTasks(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; patch: TaskUpdate }): Promise<void> {
  const u = readUpdate(schema, input.patch); // everything checked before anything is written
  const ids = [...new Set(input.ids)];
  // Every task live before anything is written (R-321: its lists and values too, not only its own fields, [AGENT-04]).
  await updateTasksTx(tx, ctx, ids, u.patch, u.flags);
  for (const [property, value] of u.values) await setPropertyValuesTx(tx, ctx, { property, ids, value });
  // [AGENT-16] Lists by delta, through the operations the app's commands call (ADR 129).
  // Each list's whole delta at once: a remove applied after its add, as a second write, read the list without the add and undid it (R-126).
  for (const [p, d] of u.options) await changeOption(tx, ctx, schema, { ids, id: p.id, add: d.add, remove: d.remove });
  if (u.tags === null) await clearTags(tx, ctx, ids);
  else if (u.tags) await changeTags(tx, ctx, { ids, add: u.tags.add, remove: u.tags.remove });
}

/** An update's patch, read and checked: the task's own fields, its flags, plain values, and the list deltas (ADR 129). */
function readUpdate(schema: Schema, update: TaskUpdate) {
  // The agent's patch is whatever it sent: `status` and unknown fields are refused here, not by the type.
  if ((update as { status?: unknown }).status !== undefined) throw new CoreError('A task’s status changes by completing or reopening it.');
  refuseUnknownFields(update, UPDATE_FIELDS, 'a task update can change');
  const { props, tags, ...fields } = update;
  const patch: Omit<TaskPatch, 'status'> = {};
  const flags: [FlagField, boolean | null][] = [];
  for (const [f, v] of Object.entries(fields) as [string, string | boolean | null | undefined][]) {
    if (v === undefined) continue;
    if (isFlagField(f)) flags.push([f, v as boolean | null]);
    else if (isPatchField(f)) patch[f] = f === 'notes' && v === '' ? null : (v as string | null);
  }
  const entries = Object.entries(props ?? {}).map(([key, value]) => [key, value, propertyByKey(schema, key, { flagged: false })] as const);
  // [AGENT-16] `null` clears a list (the picker's Clear, ADR 129): the rows this device has go, one added elsewhere meanwhile stays.
  const isDelta = ([, value, p]: (typeof entries)[number]) => p.type === 'multi_select' && value !== null;
  return {
    patch,
    flags,
    values: entries.filter((e) => !isDelta(e)).map(([, value, p]) => [p, value] as const),
    options: entries.filter(isDelta).map(([, value, p]) => [p, listDelta(value, p.name)] as const),
    tags: tags === undefined ? undefined : tags === null ? null : listDelta(tags, 'tags'),
  };
}

/**
 * [CMD-44] Saves an edit made in the row: what `previewRowEdit` gives, writing only the fields that
 * change. A removed tint clears its field (Inbox and Someday inherit again, from an own on or off).
 */
export async function editTaskInRow(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: string; edit: Changed<RowEdit> }): Promise<void> {
  const { id, edit } = input;
  const task = await getTask(ctx, schema, id);
  if (!task) throw new CoreError('That task doesn’t exist.');
  const own = ownValues(task, schema);
  const next = previewRowEdit({ own, inherited: inheritedLists(task, schema) }, edit, schema.properties).values;
  const changes = changedOwnValues(own, next);
  // Review F1 of 99a015a: a time typed is sent even when its text is the stored one, so it is written in this device's zone ([DATA-46], D110)
  const typed = Object.fromEntries(TIME_FIELDS.flatMap((f) => (edit.values?.[f] !== undefined && next[f] === edit.values[f] ? [[f, next[f]]] : [])));
  const patch = { ...(edit.title !== undefined ? { title: edit.title } : {}), ...changes.dates, ...typed }; // ADR 126: only a title the person changed
  const repeat = edit.values?.repeat ?? (own.repeat && !next.repeat ? null : undefined); // [CMD-60] typed, or its tint removed
  if (repeat === undefined) await updateTasksTx(tx, ctx, [id], patch, changes.flags);
  else await editWithRepeatTx(tx, ctx, { task, patch, flags: changes.flags, repeat }); // in the edit's one update (ADR 157)
  if (changes.tags.add.length || changes.tags.remove.length) await setTagsTx(tx, ctx, id, next.tags);
  for (const [key, value] of changes.props) {
    // A typed key that names no property (renamed by sync while the row was open) is left out, as before (ADR 125 decision 2).
    const property = findPropertyByKey(schema, key, { flagged: false });
    if (property) await setPropertyValueTx(tx, ctx, { property, taskId: id, value });
  }
}

/**
 * [CMD-08] Indents the tasks as one block (ADR 081): each becomes the last child of the nearest task drawn above it at
 * its level that isn't moving, in its group (`drawn`, ADR 166); with no list (the agent), of the previous stored sibling.
 * B and C indented under A stay in order. Planned first, moved a block per new parent (`indentMoves`, B-104).
 */
export async function indentTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; drawn?: readonly DrawnRow[] | undefined }): Promise<void> {
  const moves = await indentMoves(tx, ctx, await movingBlock(ctx, input.ids, input.drawn), input.drawn);
  if (!moves) throw new CoreError('There’s no task above to indent under.');
  for (const move of moves) await moveTasksTx(tx, ctx, move.ids, move);
}

/**
 * [CMD-08] Outdents the tasks as one block (ADR 081): each becomes a sibling of its parent, right after it, in the drawn
 * order (ADR 166). Planned first, moved a block per parent (`outdentMoves`, B-104).
 */
export async function outdentTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; drawn?: readonly DrawnRow[] | undefined }): Promise<void> {
  const moves = await outdentMoves(tx, ctx, await movingBlock(ctx, input.ids, input.drawn));
  if (!moves) throw new CoreError('The task is already at the top level.');
  for (const move of moves) await moveTasksTx(tx, ctx, move.ids, move);
}

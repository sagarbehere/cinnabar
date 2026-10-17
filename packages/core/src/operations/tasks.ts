// Domain operations on tasks, addressed by id (ADR 077). Every rule about what a write does lives
// here, so the app's commands and the agent's tools (Phase 4) get the same answer. Each runs
// inside the caller's transaction, so a command stays one undo step.
import { DATE_FIELDS, FLAG_FIELDS, isDateField, isFlagField, type Change, type FlagField } from '@cinnabar/filter';
import { CoreError, type CoreContext } from '../context';
import { descendantIds, getTask, propertyByKey, queryTasks, type Schema } from '../query';
import { inheritedLists, ownValues } from '../own-values';
import { previewRowEdit, type RowEdit } from '../row-edit';
import { knownOptions } from '../values';
import {
  completeTaskTx, createTaskTx, deleteTaskTx, liveTask, moveTaskTx, normalizeTagOrThrow, openDescendantIds, planListDrop, reopenTaskTx, setFlagTx,
  setPropertyTx, setTagsTx, tagsOf, TASK_FIELDS, updateTaskTx, type DropPlacement, type NewTask, type TaskPatch,
} from '../tasks';
import { movingBlock, siblingsOf, type Position } from '../ordering';
import type { Tx } from '../tx';
import { applyViewToTasksTx, createTaskInViewTx, getView, isDropTarget, type ViewApplyResult } from '../views';

export interface CreateTask extends NewTask {
  /** The view the task is created in: its add rules fill the task in when it can take tasks ([CMD-10], [DROP-07]). */
  viewId?: string | undefined;
  /** [CMD-22] Keep `parentId` even when the view's rules would choose a parent (a task created below another). */
  keepParent?: boolean | undefined;
}

/** The fields a task input may name: a new task's (`CreateTask`), and an update's (`TaskUpdate`). */
const NEW_TASK_FIELDS: ReadonlySet<string> = new Set([...TASK_FIELDS, ...FLAG_FIELDS, 'parentId', 'position', 'tags', 'props', 'viewId', 'keepParent']);
const UPDATE_FIELDS: ReadonlySet<string> = new Set([...TASK_FIELDS.filter((f) => f !== 'status'), ...FLAG_FIELDS, 'tags', 'props']);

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
    return { ...(await createTaskInViewTx(tx, ctx, schema, view, task, { keepParent: keepParent === true })), inboxInstead: false };
  }
  const topLevel = (task.parentId ?? null) === null;
  const id = await createTaskTx(tx, ctx, schema, topLevel ? { ...task, inbox: task.inbox ?? true } : task);
  return { id, changes: [], inboxInstead: view !== undefined && topLevel };
}

/** [TREE-11] What happens to the open subtasks of the tasks being completed. */
export type SubtaskChoice = 'all' | 'only-this';

/** The open tasks being completed and the open subtasks below them, which the caller must choose about. */
export interface CompletionChoice {
  tasks: { id: string; title: string }[];
  openSubtasks: string[];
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
export async function completeTasks(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; subtasks?: SubtaskChoice | undefined }): Promise<Completed> {
  const rows = await Promise.all(input.ids.map((id) => getTask(ctx, schema, id)));
  const open = rows.flatMap((t) => (t?.status === 'open' ? [{ id: t.id, title: String(t.title) }] : []));
  const chosen = new Set(input.ids);
  const below = [...new Set((await Promise.all(open.map((t) => openDescendantIds(ctx, t.id)))).flat())].filter((id) => !chosen.has(id));
  if (below.length && input.subtasks === undefined) return { needsChoice: { tasks: open, openSubtasks: below } };
  const subtasks = input.subtasks ?? 'only-this';
  for (const t of open) await completeTaskTx(tx, ctx, t.id, { subtasks });
  return { completed: open.map((t) => t.id), subtasks: subtasks === 'all' ? below : [] };
}

/** Reopens the tasks; reopening never asks about subtasks ([TREE-11]). */
export async function reopenTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<void> {
  for (const id of input.ids) await reopenTaskTx(tx, ctx, id);
}

/**
 * Moves the tasks under `parent` (null: the top level), each to `position` (last when not given)
 * ([TREE-02]–[TREE-04]); `moveTaskTx` refuses a move into the task's own subtree ([TREE-07]). Several
 * tasks can't be chained one after another yet: a `Tx` doesn't see its own writes, so each position
 * is worked out from the stored rows (R-49 rewrites order keys).
 */
export async function moveTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; parent: string | null; position?: Position | undefined }): Promise<void> {
  let at: Position = input.position ?? 'last';
  for (const id of await movingBlock(ctx, input.ids)) {
    await moveTaskTx(tx, ctx, id, input.parent, at);
    at = { after: id }; // the block keeps its order (ADR 081)
  }
}

/**
 * [TREE-06] [CMD-08] Drops the tasks before, after or inside the target, as one block in tree order;
 * where the view's sort isn't manual, only inside (ADR 081).
 */
export async function dropTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[]; target: string; placement: DropPlacement; manualSort: boolean }): Promise<void> {
  if (input.ids.includes(input.target)) throw new CoreError('A task can’t be dropped onto itself.');
  const plan = await planListDrop(ctx, input.target, input.placement, input.manualSort);
  await moveTasks(tx, ctx, { ids: input.ids, parent: plan.parentId, position: plan.position });
}

/** [CMD-09] Moves a task one place up (-1) or down (1) among its siblings; at the end it stays. */
export async function moveAmongSiblings(tx: Tx, ctx: CoreContext, input: { id: string; direction: -1 | 1 }): Promise<void> {
  const parent = ((await liveTask(ctx, input.id)).parent_id as string | null) ?? null;
  const sibs = await siblingsOf(tx, ctx, parent);
  const neighbour = sibs[sibs.findIndex((s) => s.id === input.id) + input.direction];
  if (!neighbour) return;
  await moveTaskTx(tx, ctx, input.id, parent, input.direction === -1 ? { before: neighbour.id } : { after: neighbour.id });
}

/**
 * Applies a view's rules to the tasks, as a drop on it does ([CMD-11], [DROP-01]). A view that can't
 * take tasks is refused before anything is written ([DROP-07], [PROP-18]).
 */
export async function moveToView(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; viewId: string }): Promise<{ viewName: string; results: ViewApplyResult[] }> {
  const view = await getView(ctx, input.viewId);
  if (!isDropTarget(ctx, schema, view)) throw new CoreError(`Tasks can’t be moved to “${view.name}”.`);
  return { viewName: view.name, results: await applyViewToTasksTx(tx, ctx, schema, view, input.ids) };
}

/**
 * Moves the tasks and their subtasks to the Trash ([TREE-13], [CMD-23]). A task whose ancestor is
 * among `ids` goes with that ancestor, not on its own. Returns the tasks deleted at the top and how
 * many subtasks went with them.
 */
export async function deleteTasks(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[] }): Promise<{ deleted: string[]; subtasks: number }> {
  const selected = new Set(input.ids);
  const tops = input.ids.filter((id) => !(schema.invert.ancestorIdsOf(id) ?? []).some((a) => selected.has(a)));
  const gone = new Set<string>();
  for (const id of tops) for (const d of [id, ...(await descendantIds(ctx, id))]) gone.add(d);
  for (const id of tops) await deleteTaskTx(tx, ctx, id);
  return { deleted: tops, subtasks: gone.size - tops.length };
}

/** A change to a list of tags or of a multi-select's options ([CMD-25], [CMD-34]). */
export type ListChange = { add: readonly string[] } | { remove: readonly string[] } | { toggle: string };

/**
 * [CMD-25] [CMD-34] One task's list after a change: `add` merges, `remove` takes out, `toggle` adds
 * the item, or takes it out when every task being changed has it (`allHave`).
 */
function listAfter(list: readonly string[], change: ListChange, allHave: boolean): string[] {
  if ('add' in change) return [...new Set([...list, ...change.add])];
  if ('remove' in change) return list.filter((x) => !change.remove.includes(x));
  return allHave ? list.filter((x) => x !== change.toggle) : [...new Set([...list, change.toggle])];
}

const sameItems = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Writes each task's new list, skipping the tasks it leaves as they were (`docs/architecture.md` §4 rule 1). */
async function changeLists(lists: readonly (readonly [string, string[]])[], change: ListChange, write: (id: string, list: string[]) => Promise<void>): Promise<void> {
  const allHave = 'toggle' in change && lists.length > 0 && lists.every(([, list]) => list.includes(change.toggle));
  for (const [id, list] of lists) {
    const next = listAfter(list, change, allHave);
    if (!sameItems(list, next)) await write(id, next);
  }
}

/** A change to tags: a list change, or `set` to replace each task's tags with these. */
export type TagChange = ListChange | { set: readonly string[] };

const normalizedTags = (change: TagChange): TagChange => {
  if ('toggle' in change) return { toggle: normalizeTagOrThrow(change.toggle) };
  if ('add' in change) return { add: change.add.map(normalizeTagOrThrow) };
  if ('remove' in change) return { remove: change.remove.map(normalizeTagOrThrow) };
  return { set: change.set.map(normalizeTagOrThrow) };
};

/** Changes the tags of the tasks ([CMD-25], [CMD-34], R6 of ADR 077). Tags are rows, one per tag ([DATA-24]). */
export async function changeTags(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] } & TagChange): Promise<void> {
  const { ids, ...raw } = input;
  const change = normalizedTags(raw as TagChange);
  const lists = await Promise.all(ids.map(async (id) => [id, await tagsOf(ctx, id)] as const));
  const write = (id: string, tags: string[]) => setTagsTx(tx, ctx, id, tags);
  if (!('set' in change)) return changeLists(lists, change, write);
  for (const [id, tags] of lists) if (!sameItems(tags, change.set)) await write(id, [...change.set]);
}

/** Changes a multi-select property's options on the tasks ([CMD-25], R6 of ADR 077). */
export async function changeOption(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; key: string } & ListChange): Promise<void> {
  const { ids, key, ...change } = input;
  const p = propertyByKey(schema, key, { flagged: false }); // a key typed or chosen: valid keys only
  if (p.type !== 'multi_select') throw new CoreError(`${p.name} isn’t a multi-select property.`);
  const rows = await queryTasks(ctx, schema, { ids });
  // [DATA-12] A pick keeps only the options the property still has: an unknown one is replaced (ADR 087).
  const lists = rows.map((r) => [r.id, knownOptions(p, Array.isArray(r[key]) ? (r[key] as string[]) : [])] as const);
  await changeLists(lists, change as ListChange, (id, values) => setPropertyTx(tx, ctx, schema, id, key, values));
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

/** [AGENT-16] A change to a list, as the app's commands make it: what to add and what to remove (§4 rule 2). */
interface ListDelta {
  add?: readonly string[];
  remove?: readonly string[];
}

/** A delta as the operations take it: an `add` and a `remove`, each only when it names something. */
const deltaChanges = (d: ListDelta): ListChange[] => [...(d.add?.length ? [{ add: d.add }] : []), ...(d.remove?.length ? [{ remove: d.remove }] : [])];

/** A delta as written, or the refusal of a whole list ([AGENT-16]). */
function listDelta(value: unknown, what: string): ListDelta {
  const d = value as ListDelta | null;
  const isList = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((s) => typeof s === 'string'));
  if (typeof d !== 'object' || d === null || Array.isArray(d) || !isList(d.add) || !isList(d.remove)) {
    throw new CoreError(`Change ${what} with { add, remove }: a whole list would undo a change another device made meanwhile.`);
  }
  return d;
}

const isPatchField = (f: string): f is Exclude<keyof TaskPatch, 'status'> => f === 'title' || f === 'notes' || f === 'do_time' || isDateField(f);

/**
 * Changes one task's fields ([AGENT-12]). Completing goes through `completeTasks` and reopening
 * through `reopenTasks`, so `status` is refused, as is any field it doesn't know. Empty notes are
 * stored as none.
 */
export async function updateTask(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: string; patch: TaskUpdate }): Promise<void> {
  const u = readUpdate(schema, input.patch); // everything checked before anything is written
  if (Object.keys(u.patch).length) await updateTaskTx(tx, ctx, input.id, u.patch);
  for (const [f, v] of u.flags) await setFlagTx(tx, ctx, input.id, f, v);
  for (const [key, value] of u.values) await setPropertyTx(tx, ctx, schema, input.id, key, value);
  // [AGENT-16] Lists by delta, through the operations the app's commands call (ADR 129).
  const ids = [input.id];
  for (const [key, d] of u.options) for (const change of deltaChanges(d)) await changeOption(tx, ctx, schema, { ids, key, ...change });
  if (u.tags === null) await changeTags(tx, ctx, { ids, set: [] });
  for (const change of u.tags ? deltaChanges(u.tags) : []) await changeTags(tx, ctx, { ids, ...change });
}

/** An update's patch, read and checked: the task's own fields, its flags, plain values, and the list deltas (ADR 129). */
function readUpdate(schema: Schema, update: TaskUpdate) {
  // The agent's patch is whatever it sent: `status` and unknown fields are refused here, not by the type.
  if ((update as { status?: unknown }).status !== undefined) throw new CoreError('A task’s status changes by completing or reopening it.');
  refuseUnknownFields(update, UPDATE_FIELDS, 'a task update can change');
  const { props, tags, ...fields } = update;
  const patch: TaskPatch = {};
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
    values: entries.filter((e) => !isDelta(e)).map(([key, value]) => [key, value] as const),
    options: entries.filter(isDelta).map(([key, value, p]) => [key, listDelta(value, p.name)] as const),
    tags: tags === undefined ? undefined : tags === null ? null : listDelta(tags, 'tags'),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * [CMD-44] Saves an edit made in the row: what `previewRowEdit` gives, writing only the fields that
 * change. A removed tint clears its field (Inbox and Someday inherit again, from an own on or off).
 */
export async function editTaskInRow(tx: Tx, ctx: CoreContext, schema: Schema, input: RowEdit & { id: string }): Promise<void> {
  const { id } = input;
  const task = await getTask(ctx, schema, id);
  if (!task) throw new CoreError('That task doesn’t exist.');
  const own = ownValues(task, schema);
  const next = previewRowEdit({ own, inherited: inheritedLists(task, schema) }, input, schema.properties).values;
  const patch: TaskPatch = input.title !== undefined ? { title: input.title } : {}; // ADR 126: only a title the person changed
  for (const f of DATE_FIELDS) if (!same(own[f], next[f])) patch[f] = next[f] ?? null;
  await updateTaskTx(tx, ctx, id, patch);
  for (const f of FLAG_FIELDS) if (own[f] !== next[f]) await setFlagTx(tx, ctx, id, f, next[f] ?? null);
  if (!same([...own.tags].sort(), [...next.tags].sort())) await setTagsTx(tx, ctx, id, next.tags);
  for (const p of schema.properties) {
    const value = next.props[p.key];
    if (!same(own.props[p.key], value)) await setPropertyTx(tx, ctx, schema, id, p.key, value ?? null);
  }
}

/**
 * [CMD-08] Indents the tasks as one block in tree order (ADR 081): each becomes the last child of the
 * nearest task above it at its level that isn't moving. Each is placed with the moves before it in
 * view, so B and C indented under A stay in order.
 */
export async function indentTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<void> {
  for (const id of await movingBlock(ctx, input.ids)) {
    const parent = ((await liveTask(ctx, id)).parent_id as string | null) ?? null;
    const sibs = await siblingsOf(tx, ctx, parent);
    const previous = sibs[sibs.findIndex((s) => s.id === id) - 1];
    if (!previous) throw new CoreError('There’s no task above to indent under.');
    await moveTaskTx(tx, ctx, id, previous.id, 'last');
  }
}

/**
 * [CMD-08] Outdents the tasks as one block (ADR 081): each becomes a sibling of its parent, right
 * after it, in tree order. The last is placed first, so each lands right after the parent and the
 * ones placed later sit above it.
 */
export async function outdentTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<void> {
  for (const id of (await movingBlock(ctx, input.ids)).reverse()) {
    const parentId = (await liveTask(ctx, id)).parent_id as string | null;
    if (parentId === null) throw new CoreError('The task is already at the top level.');
    const parent = await liveTask(ctx, parentId);
    await moveTaskTx(tx, ctx, id, (parent.parent_id as string | null) ?? null, { after: parentId });
  }
}

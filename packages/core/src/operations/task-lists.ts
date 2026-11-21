// Changing lists on tasks by delta, their tags and a multi-select's options ([AGENT-16]). A whole list is never
// written, since it would undo a change another device made meanwhile. Each runs inside the caller's transaction, so
// a command stays one undo step.
import type { PropId } from '@cinnabar/filter';
import { readAheadTx } from '../chunks';
import { CoreError, type CoreContext } from '../context';
import { taskTagId } from '../ids';
import { liveTasks } from '../live-tasks';
import { decodedTasksOf, propertyById, type PropertyDef, type Schema } from '../query';
import { optionLists, readPropertyRowsTx } from '../task-options';
import { normalizeTagOrThrow, tagsOfAll, writeTagsTx } from '../task-tags';
import { setPropertyValueTx, setPropertyValuesTx } from '../task-values';
import type { Tx } from '../tx';
import { knownOptions } from '../values';

/** [AGENT-16] A change to a list as a delta: what to add and what to remove, applied together (§4 rule 2). */
export interface ListDelta {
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
  if (change.toggle !== undefined)
    return allHave ? list.filter((x) => x !== change.toggle) : [...new Set([...list, change.toggle])];
  const removed = new Set(change.remove ?? []);
  return [...new Set([...list, ...(change.add ?? [])])].filter((x) => !removed.has(x));
}

const sameItems = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((x) => b.includes(x));

/** Writes each task's new list, skipping the tasks it leaves as they were (`docs/architecture.md` §4 rule 1). */
async function changeLists(
  lists: readonly (readonly [string, string[]])[],
  change: ListChange,
  write: (id: string, list: string[]) => Promise<void>,
): Promise<void> {
  const { toggle } = change;
  const allHave = toggle !== undefined && lists.length > 0 && lists.every(([, list]) => list.includes(toggle));
  for (const [id, list] of lists) {
    const next = listAfter(list, change, allHave);
    if (!sameItems(list, next)) await write(id, next);
  }
}

const normalizedTags = (change: ListChange): ListChange =>
  change.toggle !== undefined
    ? { toggle: normalizeTagOrThrow(change.toggle) }
    : { add: change.add?.map(normalizeTagOrThrow), remove: change.remove?.map(normalizeTagOrThrow) };

/** Changes the tags of the tasks ([CMD-25], [CMD-34], R6 of ADR 077). Tags are rows, one per tag ([DATA-24]). */
export async function changeTags(
  tx: Tx,
  ctx: CoreContext,
  input: { ids: readonly string[] } & ListChange,
): Promise<void> {
  const { ids, ...raw } = input;
  await liveTasks(ctx, ids); // R-321: a task in the Trash or gone is refused before anything is written
  const change = normalizedTags(raw as ListChange);
  // B-85: every task's tags, its row and the tag rows the change can write, each read in a query per `IN_CHUNK`, not per task
  const held = await tagsOfAll(ctx, ids);
  const named = [
    ...(change.add ?? []),
    ...(change.remove ?? []),
    ...(change.toggle !== undefined ? [change.toggle] : []),
  ];
  await readAheadTx(tx, ctx, 'task', ids);
  await readAheadTx(
    tx,
    ctx,
    'task_tag',
    ids.flatMap((id) => named.map((tag) => taskTagId(ctx, id, tag))),
  );
  const lists = ids.map((id) => [id, held.get(id) ?? []] as const);
  await changeLists(lists, change, (id, tags) =>
    writeTagsTx(tx, ctx, { taskId: id, from: held.get(id) ?? [], to: tags }),
  );
}

/**
 * The property a value is set on, by its id: a valid key ([PROP-22]), or a [DATA-39] twin hidden since the pick,
 * whose value waits under its id for the repair (Q69): never another property that holds the key now.
 */
export const valueProperty = (schema: Schema, id: PropId) => propertyById(schema, id, { flagged: false, hidden: true });

/** A multi-select's lists as the tasks show them: from `tasks_v`, or a hidden twin's own rows, which `tasks_v` doesn't show. */
async function shownLists(
  ctx: CoreContext,
  schema: Schema,
  p: PropertyDef,
  ids: readonly string[],
): Promise<(readonly [string, string[]])[]> {
  const rows = await decodedTasksOf(ctx, schema, ids); // the live tasks among them, either way (no order or open count needed)
  if (schema.hidden.includes(p)) {
    const own = await optionLists(ctx, p); // a twin's rows: few, and gone at the repair
    return rows.map((r) => [r.id, knownOptions(p, own.get(r.id) ?? [])] as const);
  }
  return rows.map((r) => [r.id, knownOptions(p, Array.isArray(r[p.key]) ? (r[p.key] as string[]) : [])] as const);
}

/** Changes a multi-select property's options on the tasks, by the property's id ([CMD-25], R6 of ADR 077, ADR 125 decision 5). */
export async function changeOption(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { ids: readonly string[]; id: PropId } & ListChange,
): Promise<void> {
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
  const read = await readPropertyRowsTx(
    tx,
    ctx,
    p.id,
    lists.map(([taskId, list]) => ({ taskId, options: [...new Set([...list, ...made])] })),
  );
  await changeLists(lists, change as ListChange, (taskId, value) =>
    setPropertyValueTx(tx, ctx, { property: p, taskId, value, read }),
  );
}

/**
 * [PROP-20] Sets one property's value on the tasks, by the property's id (ADR 125 decision 5): a value of its type,
 * or null to clear it (a multi-select's own options too, [AGENT-16]); a multi-select's change otherwise is a delta.
 */
export async function setPropertyValue(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { ids: readonly string[]; id: PropId; value: unknown },
): Promise<void> {
  const p = valueProperty(schema, input.id);
  if (p.type === 'multi_select' && input.value !== null)
    return changeOption(tx, ctx, schema, { ids: input.ids, id: p.id, ...listDelta(input.value, p.name) });
  await setPropertyValuesTx(tx, ctx, { property: p, ids: input.ids, value: input.value }); // R-321: every task live first; B-96
}

/** A delta as written, or the refusal of a whole list ([AGENT-16]). */
export function listDelta(value: unknown, what: string): ListDelta {
  const d = value as ListDelta | null;
  const isList = (x: unknown) => x === undefined || (Array.isArray(x) && x.every((s) => typeof s === 'string'));
  if (typeof d !== 'object' || d === null || Array.isArray(d) || !isList(d.add) || !isList(d.remove)) {
    throw new CoreError(
      `Change ${what} with { add, remove }: a whole list would undo a change another device made meanwhile.`,
    );
  }
  return d;
}

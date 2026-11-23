// [VIEW-18] ADR 212 decision 4: in a view grouped by a choice property, a drop into a group sets the dropped tasks' own
// value of that property to the group's ("No value": cleared), one step with the move, so a task lands where it was put.
import { groupPropertyOf } from './grouping';
import { propertyById, queryTasks, type DecodedTask, type PropertyDef, type Schema } from './query';
import type { View } from './views';
import type { PropKey } from '@cinnabar/filter';
import { inheritChain } from './inherited-under';
import { ownValueOf } from './own-values';
import { chainUp } from './tree';
import type { QuickValues } from './quick-entry';
import { setPropertyValuesTx } from './task-values';
import { isKnownOption } from './values';
import type { Tx } from './tx';
import type { CoreContext } from './context';

/** A drop into a property's group: the property, and the group's option (null: "No value"). */
export interface GroupDrop {
  schema: Schema;
  property: PropertyDef;
  value: string | null;
}

/**
 * The group a drop lands in, read against the view: its choice property and the group's option ('' is "No value"); none
 * when the view isn't grouped by one, or the group is an option the property no longer has (changed meanwhile).
 */
export function groupDropOf(
  schema: Schema,
  view: { group_by: unknown } | undefined,
  group: string | undefined,
): GroupDrop | undefined {
  if (!view || group === undefined) return undefined;
  const grouped = groupPropertyOf(view, schema.filter);
  if (!grouped) return undefined;
  const property = propertyById(schema, grouped.id);
  if (group === '') return { schema, property, value: null };
  return isKnownOption(property, group) ? { schema, property, value: group } : undefined;
}

/**
 * Which of `ids` the drop writes, decided from the value each will have after the move (its own value, else what the
 * parent it will have passes down, [PROP-17]), read before it: into an option, each whose value then wouldn't be the
 * group's gets its own; into "No value", each with an own value whose clearing leaves it none (one that would still
 * inherit a value isn't touched: no own "none" holds it there). A task already in the group is left alone ([TREE-06]).
 * `move.block`: the tasks the move puts under `move.parent` ([DROP-11]: one dropped with its ancestor stays under it).
 * R-500: what a parent passes down is `tasks_v`'s rule (`inheritChain` over `chainUp`, [TREE-08]'s cut with it) on the
 * tree as the move leaves it, with the own values decided here, ancestors first.
 */
export async function intoGroup(
  ctx: CoreContext,
  into: GroupDrop,
  ids: readonly string[],
  move: { block: readonly string[]; parent: string | null },
): Promise<string[]> {
  const { key, inherited } = into.property;
  const rows = await queryTasks(ctx, into.schema, { ids });
  const moved = new Set(move.block);
  const parentOf = (r: DecodedTask) => (moved.has(r.id) ? move.parent : (r.parent_id ?? null));
  const stored = new Map(rows.map((r) => [r.id, r]));
  if (inherited) for (const r of await storedAbove(ctx, into.schema, rows.map(parentOf), stored)) stored.set(r.id, r);
  // The tree after the move: a moved task's parent is the drop's; a task not read is past a cut ([TREE-08]), so its chain is none.
  const parentAfter = (id: string) =>
    moved.has(id) ? move.parent : stored.has(id) ? (stored.get(id)?.parent_id ?? null) : undefined;
  // Top level: no parent after the move; or, for a task the move leaves where it is, a stored chain of none, `tasks_v`'s own
  // answer to `ancestorsOf`'s rule (a parent that isn't live), which a row read here can't tell by itself (review F2 of e548a94).
  const isTop = (id: string) =>
    parentAfter(id) === null || (!moved.has(id) && stored.get(id)?.ancestor_ids?.length === 0);
  const ownAfter = new Map<string, unknown>(); // the own values the drop leaves, decided ancestors first (review F3 of fe2f84b)
  const ownOf = (id: string): unknown => (ownAfter.has(id) ? ownAfter.get(id) : ownOfStored(stored.get(id)));
  const ownOfStored = (r: DecodedTask | undefined) => (r === undefined ? null : ownValueOf(r, key));
  const passedTo = (parent: string | null): unknown => {
    if (!inherited || parent === null) return null;
    const holder = inheritChain(parent, chainUp(parent, parentAfter, isTop)).find((id) => ownOf(id) !== null);
    return holder === undefined ? null : ownOf(holder);
  };
  const written = new Set<string>();
  for (const r of [...rows].sort((a, b) => (a.ancestor_ids?.length ?? 0) - (b.ancestor_ids?.length ?? 0))) {
    const own = ownOfStored(r);
    const write = decide(into.value, own, passedTo(parentOf(r)));
    if (write) written.add(r.id);
    ownAfter.set(r.id, write ? into.value : own);
  }
  return ids.filter((id) => written.has(id)); // in the order given; a Set (ADR 186: review F4 of 81a97fa)
}

/**
 * B-165: the tasks a drop's tasks will sit under, and all their stored ancestors, but those `known` already: two reads,
 * the parents', then their ancestors'.
 */
async function storedAbove(
  ctx: CoreContext,
  schema: Schema,
  parents: readonly (string | null)[],
  known: ReadonlyMap<string, DecodedTask>,
): Promise<DecodedTask[]> {
  const ids = [...new Set(parents.filter((p): p is string => p !== null && !known.has(p)))];
  const first = ids.length ? await queryTasks(ctx, schema, { ids }) : [];
  const read = new Set([...ids, ...known.keys()]);
  const above = [...first, ...known.values()].flatMap((r) => r.ancestor_ids ?? []);
  const rest = [...new Set(above)].filter((id) => !read.has(id));
  return [...first, ...(rest.length ? await queryTasks(ctx, schema, { ids: rest }) : [])];
}

/**
 * One task's decision: given its own value and what its parent will pass down, whether the drop writes the group's
 * value (`target`, null "No value").
 */
function decide(target: string | null, own: unknown, passed: unknown): boolean {
  return target === null ? own !== null && passed === null : (own ?? passed) !== target;
}

/**
 * [TREE-06] ADR 229 decision 3: the value `task` will have after a drop into `into` under `parent` (null: top level), by the
 * rule `intoGroup` writes by (`decide`): what the drag's hint says beforehand. The parent's value is what it holds now.
 */
export function groupValueAfter(
  into: Pick<GroupDrop, 'property' | 'value'>,
  task: DecodedTask,
  parent: DecodedTask | null,
): unknown {
  const { key, inherited } = into.property;
  const own = ownValueOf(task, key);
  const passed = inherited && parent ? (parent[key] ?? null) : null;
  return decide(into.value, own, passed) ? (into.value ?? passed) : (own ?? passed);
}

/** Writes the group's value on `ids`: their own value set, or cleared for "No value". */
export const writeGroupValue = (tx: Tx, ctx: CoreContext, into: GroupDrop, ids: readonly string[]): Promise<void> =>
  setPropertyValuesTx(tx, ctx, { property: into.property, ids, value: into.value });

/** [VIEW-18] [CMD-29] ADR 212 decision 5: the option a new task takes from its entry row's group, by the property's key. */
export interface EntryGroupValue {
  key: PropKey;
  option: string;
}

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5: the option a task made from an entry row drawn in `group` takes, when no value of
 * the property is typed (`typed`, by key): none under "No value", or in a view not grouped by a choice property. Read by the
 * new task's plan (`plannedTask`), which applies it after the view's rules (`withGroupOption`); the summary line asks the
 * same plan (`previewNewTaskGroup`, R-501).
 */
export function entryGroupOption(
  schema: Schema,
  view: View | undefined,
  group: string | undefined,
  typed: QuickValues['props'] | undefined,
): EntryGroupValue | undefined {
  const into = groupDropOf(schema, view, group);
  if (!into || into.value === null || typed?.[into.property.key] !== undefined) return undefined;
  return { key: into.property.key, option: into.value };
}

/**
 * [CMD-29] A new task's own property values with its group's option, over a view's rule for that property (the owner,
 * 2026-11-21: the task lands in the group it was typed in); none of its own where it would inherit that option anyway
 * (`passed`, what its parent passes down, `passedDown`: an own value would stop it following its parent, amendment point 7).
 */
export function withGroupOption(
  props: Record<string, unknown>,
  gv: EntryGroupValue | undefined,
  passed: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  if (!gv) return props;
  const { [gv.key]: _rule, ...rest } = props;
  return passed[gv.key] === gv.option ? rest : { ...rest, [gv.key]: gv.option };
}

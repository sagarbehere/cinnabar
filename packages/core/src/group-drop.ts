// [VIEW-18] ADR 212 decision 4: in a view grouped by a choice property, a drop into a group sets the dropped tasks' own
// value of that property to the group's ("No value": cleared), one step with the move, so a task lands where it was put.
import { groupPropertyOf } from './grouping';
import { getTask, propertyById, queryTasks, type DecodedTask, type PropertyDef, type Schema } from './query';
import { ownColumn } from '@cinnabar/filter';
import type { QuickValues } from './quick-entry';
import { setPropertyValuesTx } from './tasks';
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
export function groupDropOf(schema: Schema, view: { group_by: unknown } | undefined, group: string | undefined): GroupDrop | undefined {
  if (!view || group === undefined) return undefined;
  const grouped = groupPropertyOf(view, schema.filter);
  if (!grouped) return undefined;
  const property = propertyById(schema, grouped.id);
  if (group === '') return { schema, property, value: null };
  return property.options.some((o) => o.id === group) ? { schema, property, value: group } : undefined;
}

/**
 * Which of `ids` the drop writes, decided from the value each will have after the move (its own value, else what the
 * parent it will have passes down, [PROP-17]), read before it: into an option, each whose value then wouldn't be the
 * group's gets its own; into "No value", each with an own value whose clearing leaves it none (one that would still
 * inherit a value isn't touched: no own "none" holds it there). A task already in the group is left alone ([TREE-06]).
 * `move.block`: the tasks the move puts under `move.parent` ([DROP-11]: one dropped with its ancestor stays under it).
 */
export async function intoGroup(ctx: CoreContext, into: GroupDrop, ids: readonly string[], move: { block: readonly string[]; parent: string | null }): Promise<string[]> {
  const { key, inherited } = into.property;
  const rows = await queryTasks(ctx, into.schema, { ids });
  const moved = new Set(move.block);
  const parentOf = (r: DecodedTask) => (moved.has(r.id) ? move.parent : (r.parent_id ?? null));
  const ownOf = (r: DecodedTask): unknown => (r as Record<string, unknown>)[ownColumn(key)] ?? null;
  const above = inherited ? await undroppedAbove(ctx, into.schema, rows.map(parentOf)) : new Map<string, DecodedTask>();
  // ancestors first, so a task dropped with its parent reads the parent's value after the drop (review F3 of fe2f84b)
  const after = new Map<string, unknown>();
  const written = new Set<string>();
  /** B-165: what `id` passes down after the drop: a dropped task's value then; else its own, else what its parent passes, up its stored ancestors. */
  const passedBy = (id: string | null): unknown => {
    if (id === null) return null;
    if (after.has(id)) return after.get(id);
    const r = above.get(id);
    return r === undefined ? null : (ownOf(r) ?? passedBy(r.parent_id ?? null));
  };
  const passedTo = (parent: string | null) => (inherited ? passedBy(parent) : null);
  for (const r of [...rows].sort((a, b) => (a.ancestor_ids?.length ?? 0) - (b.ancestor_ids?.length ?? 0))) {
    const own = inherited ? ownOf(r) : valueOf(r, key);
    const { write, value } = decide(into.value, own, passedTo(parentOf(r)));
    if (write) written.add(r.id);
    after.set(r.id, value);
  }
  return ids.filter((id) => written.has(id)); // in the order given; a Set (ADR 186: review F4 of 81a97fa)
}

/**
 * B-165: the tasks a drop's tasks will sit under, and all their ancestors, as stored (an undropped one keeps its parent;
 * a dropped one is read from the drop's own decisions instead): two reads, the parents', then their ancestors'.
 */
async function undroppedAbove(ctx: CoreContext, schema: Schema, parents: readonly (string | null)[]): Promise<Map<string, DecodedTask>> {
  const ids = [...new Set(parents.filter((p): p is string => p !== null))];
  const first = ids.length ? await queryTasks(ctx, schema, { ids }) : [];
  const known = new Set(ids);
  const rest = [...new Set(first.flatMap((r) => r.ancestor_ids ?? []))].filter((id) => !known.has(id));
  const more = rest.length ? await queryTasks(ctx, schema, { ids: rest }) : [];
  return new Map([...first, ...more].map((r) => [r.id, r]));
}

/**
 * One task's decision: given its own value and what its parent will pass down, whether the drop writes the group's
 * value (`target`, null "No value"), and the value it ends with.
 */
function decide(target: string | null, own: unknown, passed: unknown): { write: boolean; value: unknown } {
  const write = target === null ? own !== null && passed === null : (own ?? passed) !== target;
  return { write, value: write ? target : (own ?? passed) };
}

/** A choice property's value on a task as read (its option id), or none. */
const valueOf = (r: DecodedTask, key: string): unknown => (r as Record<string, unknown>)[key] ?? null;

/** Writes the group's value on `ids`: their own value set, or cleared for "No value". */
export const writeGroupValue = (tx: Tx, ctx: CoreContext, into: GroupDrop, ids: readonly string[]): Promise<void> =>
  setPropertyValuesTx(tx, ctx, { property: into.property, ids, value: into.value });

/** The step's name, its toast with Undo ([DROP-09]'s words): "Priority → P2", "Priority cleared". */
export function groupDropText(into: GroupDrop): string {
  const name = into.property.name || into.property.key;
  const label = into.property.options.find((o) => o.id === into.value)?.label;
  return label === undefined ? `${name} cleared` : `${name} → ${label}`;
}

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5: a new task made in a group (its entry row drawn there) takes the group's option,
 * unless a value of the property was typed with its title, or it would inherit that option from `parentId` anyway (an
 * own value would stop it following its parent). "No value" adds nothing.
 */
export async function withGroupValue(
  ctx: CoreContext, schema: Schema, w: { view: { group_by: unknown } | undefined; group: string | undefined; values: QuickValues | undefined; parentId: string | null },
): Promise<QuickValues | undefined> {
  const into = groupDropOf(schema, w.view, w.group);
  if (!into || into.value === null || w.values?.props[into.property.key] !== undefined) return w.values;
  const parent = into.property.inherited && w.parentId !== null ? await getTask(ctx, schema, w.parentId) : undefined;
  if (parent && (parent as Record<string, unknown>)[into.property.key] === into.value) return w.values;
  return { tags: [], ...w.values, props: { ...w.values?.props, [into.property.key]: into.value } };
}

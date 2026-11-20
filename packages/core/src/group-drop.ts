// [VIEW-18] ADR 212 decision 4: in a view grouped by a choice property, a drop into a group sets the dropped tasks' own
// value of that property to the group's ("No value": cleared), one step with the move, so a task lands where it was put.
import { groupPropertyOf } from './grouping';
import { getTask, propertyById, queryTasks, type PropertyDef, type Schema } from './query';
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
 * Which of `ids` take the group's value, read before the move: each whose value (as it holds or inherits it) isn't the
 * group's; and, when the group is an option, each the move puts under another parent (of `move.block`, the tasks moved,
 * DROP-11), since what it inherits there may differ, and its own value keeps it in the group it was dropped in.
 */
export async function intoGroup(ctx: CoreContext, into: GroupDrop, ids: readonly string[], move: { block: readonly string[]; parent: string | null }): Promise<string[]> {
  const rows = await queryTasks(ctx, into.schema, { ids });
  const key = into.property.key;
  const moved = new Set(move.block);
  return rows.filter((r) => {
    const now = (r as Record<string, unknown>)[key] ?? null;
    const reparented = moved.has(r.id) && (r.parent_id ?? null) !== move.parent;
    return now !== into.value || (into.value !== null && reparented);
  }).map((r) => r.id);
}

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

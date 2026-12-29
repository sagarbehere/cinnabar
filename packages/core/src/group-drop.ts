// [VIEW-18] ADR 212 decision 4, ADR 266: in a view grouped by a choice property or a date, a drop into a group sets the
// dropped tasks' own value of it to the group's (a date group's: its day; "No value": cleared), one step with the move, so a
// task lands where it was put.
import { choiceGroupName, groupingOf, groupPropertyOf, NO_VALUE_GROUP } from './grouping';
import { propertyById, queryTasks, type DecodedTask, type PropertyDef, type Schema } from './query';
import type { View } from './views';
import {
  addDays,
  builtinName,
  daysBetween,
  formatDayDate,
  fromColumn,
  followerOf,
  isDateField,
  isIsoDate,
  ownColumn,
  type DateField,
  type FilterProperty,
  type IsoDate,
  type PropKey,
} from '@cinnabar/filter';
import { shownDate } from './shown-date';
import { updateTasksTx } from './tasks';
import { groupBy } from './group-by';
import { inheritChain } from './inherited-under';
import { ownValueOf } from './own-values';
import { chainUp } from './tree';
import type { QuickValues } from './quick-entry';
import { setPropertyValuesTx } from './task-values';
import { isKnownOption } from './values';
import type { Tx } from './tx';
import type { CoreContext } from './context';

/** A drop into a choice property's group: the property, and the group's option (null: "No value"). */
interface PropertyDrop {
  kind: 'property';
  schema: Schema;
  property: PropertyDef;
  value: string | null;
}

/**
 * ADR 266: a drop into a date group: the date field the view is grouped by, the group's day (null: "No value"), whether the
 * field is inherited ([DATA-31]), and the zone a day is shown in ([DATA-48]: a fixed time shows on its instant's day here).
 */
interface DateDrop {
  kind: 'date';
  schema: Schema;
  field: DateField;
  day: IsoDate | null;
  inherited: boolean;
  timeZone: string;
}

/** A drop into a group of a grouped view: a choice property's, or a date's (ADR 266). */
export type GroupDrop = PropertyDrop | DateDrop;

/** The field a group drop sets: the property's key, or the date field. */
export const groupDropField = (into: GroupDrop): string => (into.kind === 'property' ? into.property.key : into.field);

/**
 * [VIEW-18] ADR 212, ADR 266: what a view's groups are when a drop into one sets its value, decided once: a date field's
 * days or a choice property's options; none when its groups take no such drop (ungrouped, by top-level task, or needing
 * repair).
 */
function groupsTakingDrops(
  view: { group_by: unknown },
  schema: Schema['filter'],
): { kind: 'date'; field: DateField } | { kind: 'property'; id: FilterProperty['id'] } | undefined {
  const g = groupingOf(view, schema);
  if (g?.by === 'field' && isDateField(g.field)) return { kind: 'date', field: g.field };
  const p = groupPropertyOf(view, schema);
  return p && { kind: 'property', id: p.id };
}

/** [VIEW-18] ADR 212, ADR 266: whether a view's groups take a drop that sets a date's day or a choice's option. */
export const groupDropKind = (view: { group_by: unknown }, schema: Schema['filter']): 'date' | 'property' | undefined =>
  groupsTakingDrops(view, schema)?.kind;

/**
 * The group a drop lands in, read against the view: its choice property and the group's option, or its date field and the
 * group's day ('' is "No value"); none when the view isn't grouped by either, or the group is an option the property no
 * longer has (changed meanwhile), or a key that is no day.
 */
export function groupDropOf(
  schema: Schema,
  view: { group_by: unknown } | undefined,
  group: string | undefined,
  timeZone: string,
): GroupDrop | undefined {
  const groups = view && group !== undefined ? groupsTakingDrops(view, schema.filter) : undefined;
  if (!groups || group === undefined) return undefined;
  if (groups.kind === 'date') {
    const { field } = groups;
    const base = { kind: 'date' as const, schema, field, inherited: schema.inherited.includes(field), timeZone };
    if (group === '') return { ...base, day: null };
    return isIsoDate(group) ? { ...base, day: group } : undefined;
  }
  const property = propertyById(schema, groups.id);
  if (group === '') return { kind: 'property', schema, property, value: null };
  return isKnownOption(property, group) ? { kind: 'property', schema, property, value: group } : undefined;
}

/**
 * A task's own value as a group drop compares it: a property's own value; a date's own date as the day it is shown on
 * ([DATA-48], `shownDate`: a fixed time on its instant's day in `timeZone`), so a drop judges and moves it by that day.
 */
function ownGroupValue(into: GroupDrop, r: DecodedTask): unknown {
  if (into.kind === 'property') return ownValueOf(r, into.property.key);
  const row = r as unknown as Record<string, unknown>;
  const date = row[ownColumn(into.field)];
  if (typeof date !== 'string') return null;
  const follower = followerOf(into.field);
  // arch-exception(date-group-write): the task's own date group rebuilt for `shownDate` to read, never written
  return (
    shownDate({ [into.field]: date, [follower]: row[ownColumn(follower)] }, into.field, into.timeZone)?.day ?? null
  );
}

/** The value the drop writes: a property's option, a date group's day (each task moved to it by `writeGroupValue`). */
const targetOf = (into: GroupDrop): string | null => (into.kind === 'property' ? into.value : into.day);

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
  const inherited = into.kind === 'property' ? into.property.inherited : into.inherited;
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
  const ownOfStored = (r: DecodedTask | undefined) => (r === undefined ? null : ownGroupValue(into, r));
  const passedTo = (parent: string | null): unknown => {
    if (!inherited || parent === null) return null;
    const holder = inheritChain(parent, chainUp(parent, parentAfter, isTop)).find((id) => ownOf(id) !== null);
    return holder === undefined ? null : ownOf(holder);
  };
  const written = new Set<string>();
  for (const r of [...rows].sort((a, b) => (a.ancestor_ids?.length ?? 0) - (b.ancestor_ids?.length ?? 0))) {
    const own = ownOfStored(r);
    const write = decide(targetOf(into), own, passedTo(parentOf(r)));
    if (write) written.add(r.id);
    ownAfter.set(r.id, write ? targetOf(into) : own);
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
export function groupValueAfter(into: GroupDrop, task: DecodedTask, parent: DecodedTask | null): unknown {
  const inherited = into.kind === 'property' ? into.property.inherited : into.inherited;
  const own = ownGroupValue(into, task);
  const passed = inherited && parent ? groupValueNow(into, parent) : null;
  const target = targetOf(into);
  return decide(target, own, passed) ? (target ?? passed) : (own ?? passed);
}

/** A task's value as it shows it, its own or inherited: a property's value; a date's day as shown ([DATA-48]). */
export function groupValueNow(into: GroupDrop, r: DecodedTask): unknown {
  if (into.kind === 'property') return r[into.property.key] ?? null;
  return shownDate(r as unknown as Record<string, unknown>, into.field, into.timeZone)?.day ?? null;
}

/**
 * [TREE-06] ADR 266 decision 6: a group's name as its heading and "Already in …" say it: a choice's option, or "No value";
 * a date group's day in a toast's words ("Thu 31 Dec").
 */
export function groupDropName(into: GroupDrop, today: IsoDate): string {
  if (into.kind === 'property') return choiceGroupName(into.property.options ?? [], into.value);
  return into.day === null ? NO_VALUE_GROUP : formatDayDate(into.day, today);
}

/** The field a group drop sets, named as a toast names it: "Priority", "Do date". */
export const groupDropFieldName = (into: GroupDrop): string =>
  into.kind === 'property' ? into.property.name : builtinName(into.field);

/**
 * [TREE-06] ADR 266 decision 6: dropped under "No value", the title of the task a dropped task's value would still come from
 * (its nearest ancestor holding one of its own) when the drop leaves it alone for that reason, by `decide`'s rule: one
 * holding none of its own but showing one, or one holding its own whose parent passes one down; else null.
 */
export async function passedDownFrom(
  ctx: CoreContext,
  into: GroupDrop,
  ids: readonly string[],
): Promise<string | null> {
  if (targetOf(into) !== null) return null;
  const inherited = into.kind === 'property' ? into.property.inherited : into.inherited;
  const sourceOf = (r: DecodedTask | undefined): unknown =>
    (r as unknown as Record<string, unknown> | undefined)?.[fromColumn(groupDropField(into))]; // `tasks_v`'s source, [TREE-08]'s cut with it
  const rows = await queryTasks(ctx, into.schema, { ids });
  const ownHeld = new Set(rows.filter((r) => ownGroupValue(into, r) !== null).map((r) => r.id));
  // One read for the parents a held value would still inherit from, one for the holders (ADR 186: never a read per task)
  const parentIds = inherited
    ? [...new Set(rows.flatMap((r) => (ownHeld.has(r.id) && r.parent_id ? [r.parent_id] : [])))]
    : [];
  const parents = new Map(
    (parentIds.length ? await queryTasks(ctx, into.schema, { ids: parentIds }) : []).map((p) => [p.id, p]),
  );
  const sources = rows.flatMap((r) => {
    if (ownHeld.has(r.id) && !inherited) return [];
    const from = ownHeld.has(r.id) ? sourceOf(r.parent_id ? parents.get(r.parent_id) : undefined) : sourceOf(r);
    return typeof from === 'string' && from !== r.id ? [from] : [];
  });
  if (!sources.length) return null;
  const titles = new Map(
    (await queryTasks(ctx, into.schema, { ids: [...new Set(sources)] })).map((h) => [h.id, h.title]),
  );
  return sources.map((id) => titles.get(id)).find((t) => t !== undefined) ?? null;
}

/**
 * Writes the group's value on `ids`: a property's own value set, or cleared for "No value"; a date group's day as the `D`
 * picker writes a date (`updateTasksTx`, ADR 266 decision 3): a task with its own date has it moved by the days between the
 * day it is shown on and the group's, its time and zone kept ([DATA-46]); one with none gets the day as its date.
 */
export async function writeGroupValue(
  tx: Tx,
  ctx: CoreContext,
  into: GroupDrop,
  ids: readonly string[],
): Promise<void> {
  if (into.kind === 'property')
    return setPropertyValuesTx(tx, ctx, { property: into.property, ids, value: into.value });
  const { field, day } = into;
  if (day === null) return updateTasksTx(tx, ctx, ids, { [field]: null }, []);
  const movedTo = (r: DecodedTask): IsoDate => {
    const own = (r as unknown as Record<string, unknown>)[ownColumn(field)];
    const shown = ownGroupValue(into, r);
    return typeof own === 'string' && isIsoDate(own) && typeof shown === 'string' && isIsoDate(shown)
      ? addDays(own, daysBetween(shown, day))
      : day;
  };
  const byDate = groupBy(await queryTasks(ctx, into.schema, { ids }), movedTo, (r) => r.id);
  for (const [date, those] of byDate) await updateTasksTx(tx, ctx, those, { [field]: date }, []);
}

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5, ADR 266 decision 7: what a new task takes from its entry row's group: a choice
 * property's option, by its key, or a date group's day, for the date field the view is grouped by.
 */
export type EntryGroupValue =
  { kind: 'property'; key: PropKey; option: string } | { kind: 'date'; field: DateField; day: IsoDate };

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5, ADR 266 decision 7: what a task made from an entry row drawn in `group` takes, when
 * nothing of that field is typed (`typed`: a property's value by key, or a date of the field): none under "No value", or in
 * a view grouped by neither. Read by the new task's plan (`plannedTask`), which applies it after the view's rules
 * (`withGroupOption`, `withGroupDay`); the summary line asks the same plan (`previewNewTaskGroup`), so it can't say another.
 */
export function entryGroupOption(
  schema: Schema,
  view: View | undefined,
  o: {
    group: string | undefined;
    typed: { props?: QuickValues['props'] | undefined; dates?: Partial<Record<DateField, unknown>> };
    timeZone: string;
  },
): EntryGroupValue | undefined {
  const { group, typed, timeZone } = o;
  const into = groupDropOf(schema, view, group, timeZone);
  if (!into) return undefined;
  if (into.kind === 'date')
    return into.day === null || typed.dates?.[into.field] !== undefined
      ? undefined
      : { kind: 'date', field: into.field, day: into.day };
  if (into.value === null || typed.props?.[into.property.key] !== undefined) return undefined;
  return { kind: 'property', key: into.property.key, option: into.value };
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
  if (gv?.kind !== 'property') return props;
  const { [gv.key]: _rule, ...rest } = props;
  return passed[gv.key] === gv.option ? rest : { ...rest, [gv.key]: gv.option };
}

/**
 * [CMD-29] ADR 266 decision 7: a new task's own dates with its date group's day for the grouped field, over a view's rule
 * for it (a time typed alone then has the group's day as its date, not today, [DATA-47]); none of its own where it would
 * inherit that day anyway (`passed`).
 */
export function withGroupDay<D extends Partial<Record<DateField, unknown>>>(
  dates: D,
  gv: EntryGroupValue | undefined,
  passed: { values: Readonly<Record<string, unknown>>; timeZone: string },
): D {
  if (gv?.kind !== 'date') return dates;
  const { [gv.field]: _rule, ...rest } = dates;
  const inherits = shownDate(passed.values, gv.field, passed.timeZone)?.day === gv.day; // the day it shows on ([DATA-48])
  return (inherits ? rest : { ...rest, [gv.field]: gv.day }) as D;
}

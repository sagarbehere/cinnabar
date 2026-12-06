// How a view is grouped ([VIEW-18], ADR 074, ADR 212): by nothing, by top-level task, by a built-in date, or by a choice
// property (type `select`), stored as a date is, `{ by: 'field', field: <its key> }`, so the rename migration covers it.
import {
  builtinField,
  builtinName,
  DATE_FIELDS,
  isDateField,
  isRecord,
  ordinal,
  type DateField,
  type FilterProperty,
  type PropKey,
} from '@cinnabar/filter';
import { listText } from './plural';
import { findPropertyByKey } from './query';
import { knownOptionIds } from './values';
import type { GroupOrder, ListGrouping } from './sort-values';

export type { GroupOrder } from './sort-values';

/** A grouping a view may have: a field is a built-in date or a choice property's key, with its groups' order. */
export type GroupBy = { by: 'root' } | ({ by: 'field'; field: DateField | PropKey } & GroupOrder) | null;
/** What a stored view holds: whatever sync or an import wrote (R-186). Read it through `groupingOf`, or `storedGroupField`. */
export type StoredGroupBy = unknown;

interface Grouped {
  group_by: StoredGroupBy;
}

/** The properties a grouping is read against: a key names a choice property only while one has it (ADR 212). */
export interface GroupSchema {
  properties: readonly FilterProperty[];
}

/** [VIEW-18] ADR 212: whether a property may group a view: a one-choice property (type `select`). The one rule; the picker asks it too. */
export const groupsByProperty = (p: Pick<FilterProperty, 'type'>): boolean => p.type === 'select';

/** The choice property `key` names, if one does (core's one lookup by key, `findPropertyByKey`); the view editor's picker asks it too (R-509). */
export function choiceProperty(schema: GroupSchema, key: string): FilterProperty | undefined {
  const p = findPropertyByKey(schema, key, { flagged: false });
  return p && groupsByProperty(p) ? p : undefined;
}

/** [VIEW-18] A grouping's name: the view editor's picker shows it, the filter pill says "by" it (R-159: one name). */
export function groupLabel(g: NonNullable<GroupBy>, schema: GroupSchema): string {
  if (g.by === 'root') return 'Top-level task';
  if (isDateField(g.field)) return builtinName(g.field);
  const p = choiceProperty(schema, g.field);
  return p?.name ?? g.field;
}

/** [VIEW-04] [UI-04] A grouping in the pill's words, "by priority", "by do date"; none ungrouped (the pill and the toast's words). */
export const groupByWords = (g: GroupBy, schema: GroupSchema): string | null =>
  g === null ? null : `by ${groupLabel(g, schema).toLowerCase()}`;

/** [UI-04] ADR 212's amendment, point 11: the step a regrouping is, named with its view, since a view's grouping syncs: "Today: grouped by priority". */
export const regroupedText = (view: string, g: GroupBy, schema: GroupSchema): string =>
  `${view}: ${g === null ? 'not grouped' : `grouped ${groupByWords(g, schema)}`}`;

const named = ['Top-level task', ...DATE_FIELDS.map((f) => builtinName(f))].map((n) => n.toLowerCase());
const GROUPING_PROBLEM = `Views can be grouped by ${listText([...named, 'a choice property'], 'or')}.`;

/** A view's grouping, or none when it isn't one a view may have (with these properties). */
export function groupingOf(view: Grouped, schema: GroupSchema): GroupBy {
  const g = view.group_by;
  if (isRecord(g) && g.by === 'root') return { by: 'root' };
  const field = storedGroupField(g);
  if (field === undefined) return null;
  if (isDateField(field)) return { by: 'field', field, ...groupOrderIn(g) };
  const p = choiceProperty(schema, field);
  return p ? { by: 'field', field: p.key, ...groupOrderIn(g) } : null;
}

/** [VIEW-18] The order parts a stored grouping holds that this version reads; any other value reads as the default. */
function groupOrderIn(stored: StoredGroupBy): GroupOrder {
  if (!isRecord(stored)) return {};
  const dir = GROUP_DIRS.find((d) => d === stored.dir);
  const empty = GROUP_EMPTIES.find((e) => e === stored.empty);
  return { ...(dir ? { dir } : {}), ...(empty ? { empty } : {}) };
}

/** [VIEW-18] The orders and the places of the empty group a stored grouping may hold. */
const GROUP_DIRS = ['asc', 'desc'] as const;
const GROUP_EMPTIES = ['first', 'last'] as const;

/**
 * ADR 250 decision 11: whether a stored grouping is wholly of a form this version reads: none (JSON `null`, an ungrouped
 * view), by top-level task, or by a field, with no key, order or place for empty groups beyond those. A field that names
 * nothing now is a known form (`goneGroupingText`).
 */
export function knownGrouping(stored: StoredGroupBy): boolean {
  if (stored === null || stored === undefined) return true;
  if (!isRecord(stored) || !Object.keys(stored).every((k) => ['by', 'field', 'dir', 'empty'].includes(k))) return false;
  const by = stored.by === 'root' || (stored.by === 'field' && typeof stored.field === 'string');
  const { dir, empty } = stored;
  const known = (list: readonly string[], v: unknown) => v === undefined || list.includes(v as string);
  return by && known(GROUP_DIRS, dir) && known(GROUP_EMPTIES, empty);
}

/** The field a stored grouping names, any text, whether or not a view may be grouped by it: what renaming a key and a view's fields read. */
export function storedGroupField(stored: StoredGroupBy): string | undefined {
  return isRecord(stored) && stored.by === 'field' && typeof stored.field === 'string' ? stored.field : undefined;
}

/** [VIEW-18] ADR 212: the choice property a view is grouped by, if it is grouped by one: its options head the groups. */
export function groupPropertyOf(view: Grouped, schema: GroupSchema): FilterProperty | undefined {
  const g = groupingOf(view, schema);
  return g?.by === 'field' && !isDateField(g.field) ? choiceProperty(schema, g.field) : undefined;
}

/**
 * [VIEW-18] ADR 212 decision 17: why a view grouped by a field can't be grouped by it now, said above its list, which
 * shows its tasks ungrouped; none while its grouping reads, names no field, or names a property whose key the app now
 * reserves ([PROP-22]: renamed, not gone, its view needs repair). A deleted property's name isn't read, so its key names it.
 */
export function goneGroupingText(
  view: Grouped,
  schema: { filter: GroupSchema; flagged: readonly { key: string }[] },
): string | undefined {
  const field = storedGroupField(view.group_by);
  if (field === undefined || groupingOf(view, schema.filter) !== null) return undefined;
  if (findPropertyByKey({ properties: schema.flagged }, field, { flagged: false })) return undefined; // the flagged list is the one searched, as `viewProblems`
  const p = findPropertyByKey(schema.filter, field, { flagged: false });
  const builtin = p ? undefined : builtinField(field);
  const [name, why] = p
    ? [p.name, 'which is no longer a choice']
    : builtin
      ? [builtinName(field), 'which can’t group a view']
      : [field, 'which was deleted'];
  return `Grouped by ${name}, ${why}: shown ungrouped.`;
}

/** [VIEW-18] The heading of a group's tasks with no value, a date's or a choice property's. */
export const NO_VALUE_GROUP = 'No value';

/**
 * [VIEW-18] ADR 212: a choice property's group named, as its heading and ADR 229 decision 4's "Already in …" say it: its
 * option's label, or "No value" for none (`value` null or ''); an id no option has (gone meanwhile) by its id.
 */
export function choiceGroupName(options: readonly { id: string; label: string }[], value: string | null): string {
  if (value === null || value === '') return NO_VALUE_GROUP;
  return options.find((o) => o.id === value)?.label ?? value;
}

/** [VIEW-18] Why a view's grouping isn't allowed: nothing, or the one reason. */
export const groupingProblems = (view: Grouped, schema: GroupSchema): string[] =>
  view.group_by !== null && groupingOf(view, schema) === null ? [GROUPING_PROBLEM] : [];

/** The grouping a list lays out, or none (ungrouped, or by top-level task, which the tree itself draws). */
export function listGroupingOf(view: Grouped, schema: GroupSchema): ListGrouping | undefined {
  const g = groupingOf(view, schema);
  if (g?.by !== 'field') return undefined;
  const order = groupOrderIn(g);
  if (isDateField(g.field)) return { date: g.field, ...order };
  const p = groupPropertyOf(view, schema);
  return p && { property: p.key, options: knownOptionIds(p), ...order }; // [DATA-12] the ids `groupReader` and the app read as known
}

/**
 * [VIEW-18] ADR 212: the groups' order for `grouping`: a date's in date order, a choice property's in option order, or
 * reversed (`dir`, its amendment's point 10); no value ('', or null) first for a date and last for a property unless
 * `empty` says otherwise, whichever the direction.
 */
export function groupOrderOf(
  grouping: ListGrouping | undefined,
): (a: string | null | undefined, b: string | null | undefined) => number {
  const byValue = valueOrder(grouping);
  const order = fullGroupOrder(grouping === undefined || 'date' in grouping ? 'date' : 'property', grouping ?? {});
  const sign = order.dir === 'desc' ? -1 : 1;
  const noneFirst = order.empty === 'first';
  return (a, b) => {
    if (!a || !b) return !a && !b ? 0 : !a === noneFirst ? -1 : 1;
    return sign * byValue(a, b);
  };
}

/** [VIEW-18] point 10: a grouping's order with its defaults filled in: ascending, "No value" first for a date and last for a property. */
export const fullGroupOrder = (kind: 'date' | 'property', o: GroupOrder): Required<GroupOrder> => ({
  dir: o.dir ?? 'asc',
  empty: o.empty ?? (kind === 'date' ? 'first' : 'last'),
});

/** Two groups' values compared, ascending: days by date, options by their rank (one the property no longer has, last). */
function valueOrder(grouping: ListGrouping | undefined): (a: string, b: string) => number {
  if (grouping === undefined || 'date' in grouping) return ordinal;
  const rank = new Map(grouping.options.map((id, i) => [id, i]));
  const at = (v: string) => rank.get(v) ?? grouping.options.length;
  return (a, b) => at(a) - at(b);
}

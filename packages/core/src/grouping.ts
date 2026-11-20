// How a view is grouped ([VIEW-18], ADR 074, ADR 212): by nothing, by top-level task, by a built-in date, or by a choice
// property (type `select`), stored as a date is, `{ by: 'field', field: <its key> }`, so the rename migration covers it.
import { builtinName, DATE_FIELDS, isDateField, isRecord, ordinal, type DateField, type FilterProperty, type PropKey } from '@cinnabar/filter';
import { listText } from './plural';
import { findPropertyByKey } from './query';
import type { ListGrouping } from './sort-values';

/**
 * [VIEW-18] ADR 212's amendment, point 10: the groups' order. `dir`: the options top to bottom, or dates earliest first
 * (`asc`, the default), or the other way; `empty`: where "No value" goes (a date's first, a property's last, by default).
 * Absent means the default; a stored value this version can't read is read as absent, never as needing repair.
 */
export interface GroupOrder {
  dir?: 'asc' | 'desc';
  empty?: 'first' | 'last';
}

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

/** The choice property `key` names, if one does (core's one lookup by key, `findPropertyByKey`). */
function choiceProperty(schema: GroupSchema, key: string): FilterProperty | undefined {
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
  const { dir, empty } = stored;
  return { ...(dir === 'asc' || dir === 'desc' ? { dir } : {}), ...(empty === 'first' || empty === 'last' ? { empty } : {}) };
}

/** The field a stored grouping names, any text, whether or not a view may be grouped by it: what renaming a key and a view's fields read. */
export function storedGroupField(stored: StoredGroupBy): string | undefined {
  return isRecord(stored) && stored.by === 'field' && typeof stored.field === 'string' ? stored.field : undefined;
}

/** The date a view is grouped by, if any. */
export function groupFieldOf(view: Grouped): DateField | undefined {
  const field = storedGroupField(view.group_by);
  return field !== undefined && isDateField(field) ? field : undefined;
}

/** [VIEW-18] ADR 212: the choice property a view is grouped by, if it is grouped by one: its options head the groups. */
export function groupPropertyOf(view: Grouped, schema: GroupSchema): FilterProperty | undefined {
  const g = groupingOf(view, schema);
  return g?.by === 'field' && !isDateField(g.field) ? choiceProperty(schema, g.field) : undefined;
}

/** [VIEW-18] Why a view's grouping isn't allowed: nothing, or the one reason. */
export const groupingProblems = (view: Grouped, schema: GroupSchema): string[] => (view.group_by !== null && groupingOf(view, schema) === null ? [GROUPING_PROBLEM] : []);

/** The grouping a list lays out, or none (ungrouped, or by top-level task, which the tree itself draws). */
export function listGroupingOf(view: Grouped, schema: GroupSchema): ListGrouping | undefined {
  const g = groupingOf(view, schema);
  if (g?.by !== 'field') return undefined;
  const order = groupOrderIn(g);
  if (isDateField(g.field)) return { date: g.field, ...order };
  const p = groupPropertyOf(view, schema);
  return p && { property: p.key, options: (p.options ?? []).map((o) => o.id), ...order };
}

/**
 * [VIEW-18] ADR 212: the groups' order for `grouping`: a date's in date order, a choice property's in option order, or
 * reversed (`dir`, its amendment's point 10); no value ('', or null) first for a date and last for a property unless
 * `empty` says otherwise, whichever the direction.
 */
export function groupOrderOf(grouping: ListGrouping | undefined): (a: string | null | undefined, b: string | null | undefined) => number {
  const byValue = valueOrder(grouping);
  const sign = grouping?.dir === 'desc' ? -1 : 1;
  const noneFirst = (grouping?.empty ?? (grouping === undefined || 'date' in grouping ? 'first' : 'last')) === 'first';
  return (a, b) => {
    if (!a || !b) return !a && !b ? 0 : !a === noneFirst ? -1 : 1;
    return sign * byValue(a, b);
  };
}

/** Two groups' values compared, ascending: days by date, options by their rank (one the property no longer has, last). */
function valueOrder(grouping: ListGrouping | undefined): (a: string, b: string) => number {
  if (grouping === undefined || 'date' in grouping) return ordinal;
  const rank = new Map(grouping.options.map((id, i) => [id, i]));
  const at = (v: string) => rank.get(v) ?? grouping.options.length;
  return (a, b) => at(a) - at(b);
}

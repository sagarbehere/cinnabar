// The fields a view refers to, by walking its filter and reading its settings: one walk for every
// question about a view's fields (which views use a property, what needs repair, a rename).
import { filterLeaves, isCondition, isSql, mapFilterLeaves, sqlNamesKey, type Filter } from '@cinnabar/filter';
import { storedGroupField, type StoredGroupBy } from './grouping';
import { sortingOf, type StoredSort } from './sorting';

/** What these walks read of a view (`View` in views.ts has it all; named here so views.ts can use them). */
interface ViewRefs {
  filter: Filter;
  sort: StoredSort;
  group_by: StoredGroupBy;
  /** [PROP-14] On the default chips, `chip_props` is only kept for switching back: it refers to nothing. */
  chips: 'default' | 'chosen';
  chip_props: readonly string[];
  drop_rules: readonly { field: string }[];
}

/** Rewrites every field reference in a filter, and with `sql`, every raw fragment. */
export const mapFilterFields = (
  f: Filter,
  map: (field: string) => string,
  sql?: (fragment: string) => string,
): Filter =>
  mapFilterLeaves(f, (l) =>
    isCondition(l) ? { ...l, field: map(l.field) } : isSql(l) && sql ? { sql: sql(l.sql) } : l,
  );

/** The filter's raw `sql` fragments. */
const sqlFragments = (f: Filter): string[] => filterLeaves(f).flatMap((l) => (isSql(l) ? [l.sql] : []));

const filterFields = (f: Filter): string[] => filterLeaves(f).flatMap((l) => (isCondition(l) ? [l.field] : []));

/** The fields a view's settings name: sort, grouping, chosen chips, drop rules. */
export function settingsFields(v: Omit<ViewRefs, 'filter'>): string[] {
  const sort = sortingOf(v); // R-72: a sort that can't be read names no field (it is reported by `sortProblems`)
  return [
    ...(sort.kind === 'fields' ? sort.fields.map((s) => s.field) : []),
    ...[storedGroupField(v.group_by)].filter((f) => f !== undefined),
    ...(v.chips === 'chosen' ? v.chip_props : []),
    ...v.drop_rules.map((r) => r.field),
  ];
}

/** Every field a view refers to: filter, sort, grouping, chips, drop rules. */
export const viewFields = (v: ViewRefs): string[] => [...filterFields(v.filter), ...settingsFields(v)];

/** [PROP-08] Whether a view's raw SQL names `key` as a column. */
export const sqlUsesKey = (v: Pick<ViewRefs, 'filter'>, key: string): boolean =>
  sqlFragments(v.filter).some((s) => sqlNamesKey(s, key));

/** [PROP-06] [PROP-11] Whether a view refers to `key`: as a field, or as a column of its raw SQL (ADR 069). */
export const viewUsesKey = (v: ViewRefs, key: string): boolean => viewFields(v).includes(key) || sqlUsesKey(v, key);

// The fields a view refers to, by walking its filter and reading its settings: one walk for every
// question about a view's fields (which views use a property, what needs repair, a rename).
import { isAll, isAny, isCondition, isNot, isSql, sqlNamesKey, type Filter } from '@cinnabar/filter';
import type { StoredGroupBy } from './grouping';

/** What these walks read of a view (`View` in views.ts has it all; named here so views.ts can use them). */
interface ViewRefs {
  filter: Filter;
  sort: { kind: 'manual' } | { kind: 'fields'; fields: readonly { field: string }[] };
  group_by: StoredGroupBy;
  chip_props: readonly string[];
  drop_rules: readonly { field: string }[];
}

/** Rewrites every field reference in a filter, and with `sql`, every raw fragment. */
export function mapFilterFields(f: Filter, map: (field: string) => string, sql?: (fragment: string) => string): Filter {
  if (isAll(f)) return { all: f.all.map((x) => mapFilterFields(x, map, sql)) };
  if (isAny(f)) return { any: f.any.map((x) => mapFilterFields(x, map, sql)) };
  if (isNot(f)) return { not: mapFilterFields(f.not, map, sql) };
  if (isCondition(f)) return { ...f, field: map(f.field) };
  if (isSql(f) && sql) return { sql: sql(f.sql) };
  return f;
}

/** The filter's raw `sql` fragments. */
function sqlFragments(f: Filter): string[] {
  if (isAll(f)) return f.all.flatMap(sqlFragments);
  if (isAny(f)) return f.any.flatMap(sqlFragments);
  if (isNot(f)) return sqlFragments(f.not);
  return isSql(f) ? [f.sql] : [];
}

function filterFields(f: Filter): string[] {
  if (isAll(f)) return f.all.flatMap(filterFields);
  if (isAny(f)) return f.any.flatMap(filterFields);
  if (isNot(f)) return filterFields(f.not);
  return isCondition(f) ? [f.field] : [];
}

/** The fields a view's settings name: sort, grouping, chips, drop rules. */
export function settingsFields(v: Omit<ViewRefs, 'filter'>): string[] {
  return [
    ...(v.sort.kind === 'fields' ? v.sort.fields.map((s) => s.field) : []),
    ...(v.group_by?.by === 'field' ? [v.group_by.field] : []),
    ...v.chip_props,
    ...v.drop_rules.map((r) => r.field),
  ];
}

/** Every field a view refers to: filter, sort, grouping, chips, drop rules. */
export const viewFields = (v: ViewRefs): string[] => [...filterFields(v.filter), ...settingsFields(v)];

/** [PROP-08] Whether a view's raw SQL names `key` as a column. */
export const sqlUsesKey = (v: Pick<ViewRefs, 'filter'>, key: string): boolean => sqlFragments(v.filter).some((s) => sqlNamesKey(s, key));

/** [PROP-06] [PROP-11] Whether a view refers to `key`: as a field, or as a column of its raw SQL (ADR 069). */
export const viewUsesKey = (v: ViewRefs, key: string): boolean => viewFields(v).includes(key) || sqlUsesKey(v, key);

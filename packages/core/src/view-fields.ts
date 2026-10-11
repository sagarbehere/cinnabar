// The fields a view refers to, by walking its filter and reading its settings: one walk for every
// question about a view's fields (which views use a property, what needs repair, a rename).
import { isAll, isAny, isCondition, isNot, type Filter } from '@cinnabar/filter';

/** What these walks read of a view (`View` in views.ts has it all; named here so views.ts can use them). */
interface ViewRefs {
  filter: Filter;
  sort: { kind: 'manual' } | { kind: 'fields'; fields: readonly { field: string }[] };
  group_by: { by: 'root' } | { by: 'field'; field: string } | null;
  chip_props: readonly string[];
  drop_rules: readonly { field: string }[];
}

/** Rewrites every field reference in a filter. */
export function mapFilterFields(f: Filter, map: (field: string) => string): Filter {
  if (isAll(f)) return { all: f.all.map((x) => mapFilterFields(x, map)) };
  if (isAny(f)) return { any: f.any.map((x) => mapFilterFields(x, map)) };
  if (isNot(f)) return { not: mapFilterFields(f.not, map) };
  if (isCondition(f)) return { ...f, field: map(f.field) };
  return f;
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

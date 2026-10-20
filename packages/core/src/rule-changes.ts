// What a view's rules make of a task ([DROP-01], R-56): the one interpreter of a `Change` list in core, for
// both writers (a task created in a view, and a drop or "Move to…"), so the two can't differ. Filter's
// `applyChanges` stays the prediction the plans are judged by; this decides what is stored (§2).
import { isDateField, isFlagField, normalizeTag, type Change } from '@cinnabar/filter';
import type { OwnValues } from './own-values';
import type { PropertyDef, Schema } from './query';
import { knownOptions } from './values';

/** A task after its view's rules: its own values, and what `OwnValues` doesn't hold. */
export interface AfterRules {
  own: OwnValues;
  /** [DROP-03] The parent a rule chose (null: the top level); undefined when no rule names it. */
  parent?: string | null;
  /** The other task fields a rule sets or clears (`status`, `do_time`, …), as stored. */
  fields: Record<string, string | null>;
}

/**
 * [DROP-01] Applies `changes` to a task's own values, in order. `inherited` is what each multi-select shows but
 * inherits (`inheritedLists`): an added option adds to what the task shows ([DATA-31], ADR 084), and an option
 * the property no longer has is dropped from it ([DATA-12], ADR 087). A cleared flag or date inherits again.
 */
export function afterRules(own: OwnValues, inherited: Readonly<Record<string, readonly unknown[]>>, changes: readonly Change[], schema: Pick<Schema, 'properties'>): AfterRules {
  const next: AfterRules = { own: { ...own, tags: [...own.tags], props: { ...own.props } }, fields: {} };
  for (const c of changes) applyChange(next, c, schema.properties.find((p) => p.key === c.field), inherited);
  return next;
}

/** One change, by the kind of field it names. */
function applyChange(next: AfterRules, c: Change, property: PropertyDef | undefined, inherited: Readonly<Record<string, readonly unknown[]>>): void {
  const o = next.own as unknown as Record<string, unknown>; // dates and flags by name
  const field: string = c.field;
  if (c.field === 'parent_id') next.parent = c.action === 'set' ? (c.value as string) : null;
  else if (isFlagField(c.field) || isDateField(c.field)) {
    // [INV-25] a flag set on or off; a date as text; cleared, either inherits again.
    if (c.action === 'set') o[field] = isFlagField(field) ? c.value === true : String(c.value);
    else if (c.action === 'clear') delete o[field];
  } else if (c.field === 'tags') next.own.tags = listAfterRule(next.own.tags, c.action === 'add' || c.action === 'remove' ? { ...c, value: normalizeTag(c.value) } : c); // [DATA-08] as stored
  else if (property) next.own.props[c.field] = propertyAfter(next.own.props[c.field], c, property, inherited[c.field]);
  else next.fields[c.field] = c.action === 'set' ? String(c.value) : null;
}

/** A property's own value after one change: a multi-select's list from what the task shows (ADR 084, ADR 087). */
function propertyAfter(own: unknown, c: Change, property: PropertyDef, inherited: readonly unknown[] | undefined): unknown {
  if (property.type !== 'multi_select' || (c.action !== 'add' && c.action !== 'remove')) return c.action === 'set' ? c.value : null;
  const shown = own ?? inherited ?? [];
  return listAfterRule(knownOptions(property, Array.isArray(shown) ? (shown as string[]) : []), c);
}

/** A list after one change: an item added once, at the end; removed; or all cleared. */
function listAfterRule(list: readonly string[], c: Change): string[] {
  if (c.action === 'add') return list.includes(c.value) ? [...list] : [...list, c.value];
  if (c.action === 'remove') return list.filter((v) => v !== c.value);
  return c.action === 'clear' ? [] : [...list];
}

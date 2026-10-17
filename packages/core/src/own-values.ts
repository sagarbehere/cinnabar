// [UI-44] [UI-70] A task's own values: what it holds itself, not what it inherits (ADR 075, move 2).
// The one reader of tasks_v's own-value and source columns outside core's projection and decoding.
import {
  DATE_FIELDS, FLAG_FIELDS, fromColumn, INHERITABLE_FIELDS, isDateField, isFlagField, ownColumn, type InheritableField, type TaskRow,
} from '@cinnabar/filter';
import type { Schema } from './query';
import type { QuickValues } from './quick-entry';

/**
 * A task's own values, in quick entry's shape: a field is absent where the task has no value of its
 * own (it inherits, or has none). A flag can be own off (`false`), which a removed tint clears too.
 */
export type OwnValues = QuickValues;

const isSet = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);

/** The task's own values (a `tasks_v` row, decoded by core). */
export function ownValues(task: TaskRow, schema: Pick<Schema, 'properties'>): OwnValues {
  const own: OwnValues = { tags: [...((task.tags as string[] | undefined) ?? [])], props: {} };
  for (const f of DATE_FIELDS) {
    const d = task[ownColumn(f)];
    if (typeof d === 'string' && d) own[f] = d;
  }
  for (const f of FLAG_FIELDS) {
    const v = task[ownColumn(f)];
    if (typeof v === 'boolean') own[f] = v;
  }
  for (const p of schema.properties) {
    const v = task[ownColumn(p.key)]; // decoded by decodeTaskRow (R-10)
    if (isSet(v)) own.props[p.key] = v;
  }
  return own;
}

/**
 * [UI-44] Where a task's inherited values come from: per built-in field and per property key, the id of
 * the task whose value it shows, only where that is another task (R-59). A field the task holds itself,
 * or that has no value, is absent; so is every field of a task in or below a cycle, which inherits nothing ([TREE-08]).
 */
export interface InheritedFrom {
  fields: Partial<Record<InheritableField, string>>;
  props: Record<string, string>;
}

/** [UI-44] The sources of the values a task inherits (a `tasks_v` row, decoded by core). */
export function inheritedFrom(task: TaskRow, schema: Pick<Schema, 'properties'>): InheritedFrom {
  const source = (name: string) => {
    const from = task[fromColumn(name)];
    return typeof from === 'string' && from !== task.id ? from : undefined;
  };
  const out: InheritedFrom = { fields: {}, props: {} };
  for (const f of INHERITABLE_FIELDS) {
    const from = source(f);
    if (from) out.fields[f] = from;
  }
  for (const p of schema.properties) {
    const from = source(p.key);
    if (from) out.props[p.key] = from;
  }
  return out;
}

/** [UI-44] Whether the task holds this field's value itself: a built-in's name or a property's key. */
export function holdsOwn(own: OwnValues, field: string): boolean {
  return isDateField(field) || isFlagField(field) ? own[field] !== undefined : field in own.props;
}

/**
 * [DATA-31] The multi-select values a task shows but doesn't hold itself (inherited), by key: what an
 * added option is added to ([CMD-44], ADR 084), so inherited options never vanish.
 */
export function inheritedLists(task: TaskRow, schema: Pick<Schema, 'properties'>): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = {};
  for (const p of schema.properties) {
    const shown = task[p.key];
    if (p.type === 'multi_select' && !isSet(task[ownColumn(p.key)]) && Array.isArray(shown) && shown.length) out[p.key] = shown;
  }
  return out;
}

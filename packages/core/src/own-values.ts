// [UI-44] [UI-70] A task's own values: what it holds itself, not what it inherits (ADR 075, move 2).
// The one reader of tasks_v's own-value and source columns outside core's projection and decoding.
import {
  DATE_FIELDS,
  DATE_GROUPS,
  FLAG_FIELDS,
  fromColumn,
  INHERITABLE_FIELDS,
  isDateField,
  isFlagField,
  ownColumn,
  parentColumn,
  parentFromColumn,
  type FlagField,
  type InheritableField,
  type TaskRow,
} from '@cinnabar/filter';
import { TIME_FIELDS, type DateEdits } from './date-group';
import { sameJson } from './json';
import type { Schema } from './query';
import type { QuickValues } from './quick-entry';
import { stillRepeats } from './recurrence';
import { formatRepeat } from './repeat-phrase';

/**
 * A task's own values, in quick entry's shape: a field is absent where the task has no value of its
 * own (it inherits, or has none). A flag can be own off (`false`), which a removed tint clears too.
 */
export type OwnValues = QuickValues;

const isSet = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);

/** The task's own values (a `tasks_v` row, decoded by core). */
export function ownValues(
  task: TaskRow & { tags?: readonly string[] },
  schema: Pick<Schema, 'properties' | 'workdays'>,
): OwnValues {
  const own: OwnValues = { tags: [...(task.tags ?? [])], props: {} };
  for (const f of DATE_FIELDS) {
    const d = task[ownColumn(f)];
    if (typeof d === 'string' && d) own[f] = d;
    const time = task[ownColumn(DATE_GROUPS[f].time)]; // [DATA-45] tasks_v reads it only with its date
    if (typeof time === 'string') own[DATE_GROUPS[f].time] = time;
  }
  for (const f of FLAG_FIELDS) {
    const v = task[ownColumn(f)];
    if (typeof v === 'boolean') own[f] = v;
  }
  const repeat = stillRepeats(task); // [UI-70] [CMD-60] an open task's that reads (R-432)
  if (repeat) own.repeat = { phrase: formatRepeat(repeat, schema.workdays), time: null };
  for (const p of schema.properties) {
    const v = ownValueOf(task, p.key);
    if (v !== null) own.props[p.key] = v;
  }
  return own;
}

/** A property's own value on a task (a `tasks_v` row, decoded by core: R-10), by key; null where it holds none. */
export function ownValueOf(task: TaskRow, key: string): unknown {
  const v = task[ownColumn(key)];
  return isSet(v) ? v : null;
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
    if (p.type === 'multi_select' && !isSet(task[ownColumn(p.key)]) && Array.isArray(shown) && shown.length)
      out[p.key] = shown;
  }
  return out;
}

/**
 * [UI-44] ADR 151: what each flag would be if the task followed its parent: the value of its nearest ancestor that
 * holds one, and that ancestor's id, also while the task holds its own value; no, from nowhere, when none holds one.
 */
export function parentFlags(task: TaskRow): Record<FlagField, { value: boolean; from?: string }> {
  return Object.fromEntries(
    FLAG_FIELDS.map((f) => {
      const from = task[parentFromColumn(f)];
      return [f, { value: task[parentColumn(f)] === true, ...(typeof from === 'string' ? { from } : {}) }];
    }),
  ) as Record<FlagField, { value: boolean; from?: string }>;
}

/**
 * [UI-44] [UI-51] ADR 151: the words of a flag's choice to follow the parent: "As parent (yes|no)" when an ancestor holds a
 * value, "Not set (no)" when none does; for several tasks (`null`), just "As parent", since each follows its own.
 */
export function followParentText(parent: { value: boolean; from?: string } | null): string {
  if (parent === null) return 'As parent';
  return parent.from === undefined ? 'Not set (no)' : `As parent (${parent.value ? 'yes' : 'no'})`;
}

/** What a writer of a task's own values writes: each field where `now` differs from `was` (R-128). */
export interface OwnChanges {
  flags: [FlagField, boolean | null][];
  /** Each date and time that differs, a time gone from `now` as null (R-386); a date changed alone keeps its time, which `now` carries (Q-N). A row edit adds the times typed even when unchanged (`editTaskInRow`, D110). */
  dates: DateEdits;
  tags: { add: string[]; remove: string[] };
  /** By key; null clears the task's own value. */
  props: [string, unknown][];
}

/**
 * The own values that differ between `was` and `now`, compared by value (`sameJson`, ADR 126 decision 4): the one
 * answer for the writers of own values (a drop's rules, `applyChangesTx`; a row edit, `editTaskInRow`). A value
 * gone from `now` is cleared; tags are a set, in no order.
 */
export function changedOwnValues(was: OwnValues, now: OwnValues): OwnChanges {
  const at = (o: OwnValues, f: string) => (o as unknown as Record<string, unknown>)[f] ?? null;
  const keys = [...new Set([...Object.keys(was.props), ...Object.keys(now.props)])];
  return {
    flags: FLAG_FIELDS.filter((f) => at(was, f) !== at(now, f)).map((f) => [f, at(now, f) as boolean | null]),
    dates: {
      ...Object.fromEntries(
        DATE_FIELDS.filter((f) => at(was, f) !== at(now, f)).map((f) => [f, at(now, f) as string | null]),
      ),
      // R-386: a time gone from `now` is cleared too (a removed tint, then a date typed); a date changed alone keeps its time in `now`
      ...Object.fromEntries(
        TIME_FIELDS.filter((t) => at(was, t) !== at(now, t)).map((t) => [t, at(now, t) as string | null]),
      ),
    },
    tags: { add: now.tags.filter((t) => !was.tags.includes(t)), remove: was.tags.filter((t) => !now.tags.includes(t)) },
    props: keys
      .filter((k) => !sameJson(was.props[k] ?? null, now.props[k] ?? null))
      .map((k) => [k, now.props[k] ?? null]),
  };
}

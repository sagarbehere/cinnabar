// What a view's rules make of a task ([DROP-01], R-56): the one interpreter of a `Change` list in core, for
// both writers (a task created in a view, and a drop or "Move to…"), so the two can't differ. Filter's
// `applyChanges` stays the prediction the plans are judged by; this decides what is stored (§2). A move comes
// first, as in the write, and changes what the task holds and shows ([TREE-15], ADR 158).
import { fromColumn, isDateField, isFlagField, normalizeTag, type Change, type TaskRow } from '@cinnabar/filter';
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
  /** The task's own values as the move leaves them, before the other changes: what a writer diffs against. */
  moved: OwnValues;
}

/** A task where the rules find it: its own values, its parent, and what it shows (a `tasks_v` row, or a new task's blank row). */
export interface TaskAt {
  own: OwnValues;
  parentId: string | null;
  shown: TaskRow;
}

type RuleSchema = Pick<Schema, 'properties' | 'inherited'>;

/** Where the rules leave the task's parent: the last parent change's (null: the top level), or `current`. */
export function parentAfter(changes: readonly Change[], current: string | null): string | null {
  const move = changes.filter((c) => c.field === 'parent_id').at(-1); // the last one wins, as in filter's prediction
  return move === undefined ? current : move.action === 'set' ? String(move.value) : null;
}

/**
 * [DROP-01] Applies `changes` to a task's own values, in order, after the move a parent change makes. An added
 * option adds to what the task shows where it ends up: its own options, or what its parent there passes down
 * (`passed`, read by the caller for `parentAfter`'s parent) ([DATA-31], ADR 084, ADR 158). An option the
 * property no longer has is dropped from it ([DATA-12], ADR 087). A cleared flag or date inherits again.
 */
export function afterRules(task: TaskAt, changes: readonly Change[], schema: RuleSchema, passed: Readonly<Record<string, unknown>>): AfterRules {
  const named = changes.some((c) => c.field === 'parent_id');
  const parent = parentAfter(changes, task.parentId);
  const moved = parent !== task.parentId ? rebased(task, parent, schema) : copyOwn(task.own);
  const next: AfterRules = { own: copyOwn(moved), fields: {}, moved, ...(named ? { parent } : {}) };
  for (const c of changes) if (c.field !== 'parent_id') applyChange(next, c, schema.properties.find((p) => p.key === c.field), passed);
  return next;
}

const copyOwn = (own: OwnValues): OwnValues => ({ ...own, tags: [...own.tags], props: { ...own.props } });

/** The inherited yes/no fields: the built-ins switched on, by name, and inherited yes/no properties, by key. */
export const movedFlags = (schema: RuleSchema): string[] =>
  [...schema.inherited.filter(isFlagField), ...schema.properties.filter((p) => p.inherited && p.type === 'boolean').map((p) => p.key)];

/**
 * [TREE-15] The own values a move leaves, as `moveTaskTx` writes them: under a parent, no own yes/no value of an
 * inherited field; at the top level, the value it showed, where some task up its chain held one.
 */
function rebased(task: TaskAt, parent: string | null, schema: RuleSchema): OwnValues {
  const own = copyOwn(task.own);
  const o = own as unknown as Record<string, unknown>;
  for (const f of movedFlags(schema)) {
    const held = parent === null && task.shown[fromColumn(f)] != null;
    const target = isFlagField(f) ? o : own.props;
    if (held) target[f] = task.shown[f] === true;
    else delete target[f];
  }
  return own;
}

/** One change, by the kind of field it names. */
function applyChange(next: AfterRules, c: Change, property: PropertyDef | undefined, passed: Readonly<Record<string, unknown>>): void {
  const o = next.own as unknown as Record<string, unknown>; // dates and flags by name
  const field: string = c.field;
  if (isFlagField(c.field) || isDateField(c.field)) {
    // [INV-25] a flag set on or off; a date as text; cleared, either inherits again.
    if (c.action === 'set') o[field] = isFlagField(field) ? c.value === true : String(c.value);
    else if (c.action === 'clear') delete o[field];
  } else if (c.field === 'tags') next.own.tags = listAfterRule(next.own.tags, c.action === 'add' || c.action === 'remove' ? { ...c, value: normalizeTag(c.value) } : c); // [DATA-08] as stored
  else if (property) next.own.props[c.field] = propertyAfter(next.own.props[c.field], c, property, property.inherited ? passed[c.field] : undefined);
  else next.fields[c.field] = c.action === 'set' ? String(c.value) : null;
}

/** A property's own value after one change: a multi-select's list from what the task shows (ADR 084, ADR 087). */
function propertyAfter(own: unknown, c: Change, property: PropertyDef, inherited: unknown): unknown {
  if (property.type !== 'multi_select' || (c.action !== 'add' && c.action !== 'remove')) return c.action === 'set' ? c.value : null;
  const shown = Array.isArray(own) && own.length ? own : (inherited ?? []); // [DATA-40] an empty own list is none: it shows what it inherits
  return listAfterRule(knownOptions(property, Array.isArray(shown) ? (shown as string[]) : []), c);
}

/** A list after one change: an item added once, at the end; removed; or all cleared. */
function listAfterRule(list: readonly string[], c: Change): string[] {
  if (c.action === 'add') return list.includes(c.value) ? [...list] : [...list, c.value];
  if (c.action === 'remove') return list.filter((v) => v !== c.value);
  return c.action === 'clear' ? [] : [...list];
}

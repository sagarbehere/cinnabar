// Field catalogue: built-in task fields and custom properties, with their types and text aliases.
import type { Op } from './ast';

export type FieldType =
  | 'text' | 'long_text' | 'url' | 'number' | 'duration' | 'date' | 'time' | 'timestamp'
  | 'boolean' | 'select' | 'multi_select' | 'tags' | 'status' | 'parent';

export interface SelectOption {
  id: string;
  label: string;
}

/** What the filter package needs to know about a custom property. */
export interface FilterProperty {
  id: string;
  key: string;
  /** The name people see (e.g. "Waiting on"); filters use the key. */
  name?: string;
  type: Exclude<FieldType, 'time' | 'timestamp' | 'tags' | 'status' | 'parent'>;
  options?: readonly SelectOption[];
}

export interface FieldInfo {
  /** Name in the AST and column name in `tasks_v`. */
  name: string;
  /** Name in the text syntax. */
  alias: string;
  /** ADR 068: what people read. `label` in lists, titles and tooltips ("Due date"); `shortLabel` in a
   * pane's row ("Due"); `word` in running text the spec words that way ("do → Mon 28 Sep", [DROP-09]).
   * A custom property's name is all three. */
  label: string;
  shortLabel: string;
  word: string;
  type: FieldType;
  /** Whether inversion may change this field ([INV-22]). */
  settable: boolean;
  /** [DATA-31] Carried down a branch when switched on; `byDefault` is ADR 020's default ([PROP-17]). */
  inherit?: { byDefault: boolean };
  property?: FilterProperty;
}

/** The built-in fields, the one list every other is derived from (R-01). */
const CATALOGUE = [
  { name: 'title', alias: 'title', label: 'Title', shortLabel: 'Title', word: 'title', type: 'text', settable: false },
  { name: 'notes', alias: 'notes', label: 'Notes', shortLabel: 'Notes', word: 'notes', type: 'long_text', settable: false },
  { name: 'status', alias: 'status', label: 'Status', shortLabel: 'Status', word: 'status', type: 'status', settable: true },
  { name: 'completed_at', alias: 'completed', label: 'Completed', shortLabel: 'Completed', word: 'completed', type: 'timestamp', settable: false },
  { name: 'do_date', alias: 'do', label: 'Do date', shortLabel: 'Do date', word: 'do', type: 'date', settable: true, inherit: { byDefault: false } },
  { name: 'do_time', alias: 'do_time', label: 'Do time', shortLabel: 'Time', word: 'time', type: 'time', settable: true },
  { name: 'due_date', alias: 'due', label: 'Due date', shortLabel: 'Due', word: 'due', type: 'date', settable: true, inherit: { byDefault: true } },
  { name: 'deadline', alias: 'deadline', label: 'Deadline', shortLabel: 'Deadline', word: 'deadline', type: 'date', settable: true, inherit: { byDefault: true } },
  { name: 'tags', alias: 'tags', label: 'Tags', shortLabel: 'Tags', word: 'tags', type: 'tags', settable: true },
  { name: 'inbox', alias: 'inbox', label: 'Inbox', shortLabel: 'Inbox', word: 'inbox', type: 'boolean', settable: true, inherit: { byDefault: true } }, // [DATA-28]
  { name: 'someday', alias: 'someday', label: 'Someday', shortLabel: 'Someday', word: 'someday', type: 'boolean', settable: true, inherit: { byDefault: true } }, // [DATA-30]
  { name: 'parent_id', alias: 'parent', label: 'Parent', shortLabel: 'Parent', word: 'parent', type: 'parent', settable: true },
  { name: 'created_at', alias: 'created', label: 'Created', shortLabel: 'Created', word: 'created', type: 'timestamp', settable: false },
  { name: 'updated_at', alias: 'updated', label: 'Updated', shortLabel: 'Updated', word: 'updated', type: 'timestamp', settable: false },
  { name: 'created_by', alias: 'created_by', label: 'Created by', shortLabel: 'Created by', word: 'created by', type: 'text', settable: false },
  { name: 'updated_by', alias: 'updated_by', label: 'Updated by', shortLabel: 'Updated by', word: 'updated by', type: 'text', settable: false },
  { name: 'depth', alias: 'depth', label: 'Depth', shortLabel: 'Depth', word: 'depth', type: 'number', settable: false },
  { name: 'child_count', alias: 'child_count', label: 'Subtasks', shortLabel: 'Subtasks', word: 'subtasks', type: 'number', settable: false },
  { name: 'open_child_count', alias: 'open_child_count', label: 'Open subtasks', shortLabel: 'Open subtasks', word: 'open subtasks', type: 'number', settable: false },
] as const satisfies readonly FieldInfo[];
type Builtin = (typeof CATALOGUE)[number];

export const BUILTIN_FIELDS: readonly FieldInfo[] = CATALOGUE;
/** The built-in dates: do, due and deadline. */
export type DateField = Extract<Builtin, { type: 'date' }>['name'];
/** The built-in yes/no fields, read in filters by their name alone ([DATA-28], [DATA-30]). */
export type FlagField = Extract<Builtin, { type: 'boolean' }>['name'];
export type InheritableField = Extract<Builtin, { inherit: object }>['name'];

const named = <T extends string>(match: (f: Builtin) => boolean) => CATALOGUE.filter(match).map((f) => f.name as T);
export const DATE_FIELDS: readonly DateField[] = named((f) => f.type === 'date');
export const FLAG_FIELDS: readonly FlagField[] = named((f) => f.type === 'boolean');
/** [DATA-31] The built-in fields that can be inherited down a branch. */
export const INHERITABLE_FIELDS: readonly InheritableField[] = named((f) => 'inherit' in f);

export const isDateField = (name: string): name is DateField => (DATE_FIELDS as readonly string[]).includes(name);
export const isFlagField = (name: string): name is FlagField => (FLAG_FIELDS as readonly string[]).includes(name);

export const STATUS_VALUES = ['open', 'done'] as const; // ADR 024: no cancelled

/** Words with a meaning in the text syntax. Property keys may not use them ([DATA-26]). */
export const KEYWORDS = [
  ...STATUS_VALUES, 'no', 'has', 'in', 'not', 'within', 'contains', 'has_any', 'has_all', 'has_none',
  'true', 'false', 'today', 'tomorrow', 'yesterday', 'start_of_week', 'end_of_week', 'start_of_month',
  'end_of_month', 'this_week', 'next_week', 'this_month', 'next', 'past', 'under', 'under_or_self', 'sql', 'id', 'inbox', 'someday',
] as const;

export const RESERVED_NAMES: ReadonlySet<string> = new Set([
  ...BUILTIN_FIELDS.flatMap((f) => [f.name, f.alias]),
  ...KEYWORDS,
  'id', 'order_key', 'is_deleted', 'recurrence', 'root_id', 'ancestor_ids', 'is_leaf',
]);

/** [DATA-11], [DATA-26] */
export function isValidPropertyKey(key: string): boolean {
  return /^[a-z][a-z0-9_]*$/.test(key) && !RESERVED_NAMES.has(key) && !/__(rank|own|from)$/.test(key);
}

/** Everything that depends on the user's data: custom properties and task titles. */
export interface SchemaContext {
  properties: readonly FilterProperty[];
  /** Resolves `under:"Title"` in text. Optional: without it, only `under:id:"…"` works. */
  tasks?: {
    idsByTitle(title: string): readonly string[];
    titleOf(id: string): string | undefined;
  };
}

/** A built-in field by its name (not its alias). */
export const builtinField = (name: string): FieldInfo | undefined => BUILTIN_FIELDS.find((f) => f.name === name);

/** A built-in field's name as people read it (ADR 068); an unknown name is shown as it is. */
export const builtinName = (name: string, form: 'label' | 'shortLabel' | 'word' = 'label'): string => builtinField(name)?.[form] ?? name;

/** A custom property as a field: filters use its key; people read its name ([UI-21], ADR 068). */
export function propertyField(p: FilterProperty): FieldInfo {
  const name = p.name ?? p.key;
  return { name: p.key, alias: p.key, label: name, shortLabel: name, word: name, type: p.type, settable: true, property: p };
}

export function findField(ctx: SchemaContext, ref: string): FieldInfo | undefined {
  const builtin = BUILTIN_FIELDS.find((f) => f.name === ref || f.alias === ref);
  if (builtin) return builtin;
  const property = ctx.properties.find((p) => p.key === ref);
  return property && propertyField(property);
}

const COMMON: readonly Op[] = ['is_empty', 'not_empty'];
const ORDERED: readonly Op[] = ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'in', 'nin', ...COMMON];

/** [FILT-17] Operators allowed per field type. */
export const OPS_BY_TYPE: Readonly<Record<FieldType, readonly Op[]>> = {
  text: ['eq', 'neq', 'in', 'nin', 'contains', ...COMMON],
  long_text: ['eq', 'neq', 'contains', ...COMMON],
  url: ['eq', 'neq', 'contains', ...COMMON],
  number: ORDERED,
  duration: ORDERED,
  select: ORDERED,
  time: ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', ...COMMON],
  date: ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'within', ...COMMON],
  timestamp: ['eq', 'neq', 'lt', 'lte', 'gt', 'gte', 'within', ...COMMON],
  boolean: ['eq', 'neq', ...COMMON],
  multi_select: ['contains', 'has_any', 'has_all', 'has_none', ...COMMON],
  tags: ['contains', 'has_any', 'has_all', 'has_none', ...COMMON],
  status: ['eq', 'neq', 'in', 'nin'],
  parent: COMMON,
};

/** Every column of tasks_v for this schema: what raw SQL fragments may reference ([FILT-18]). */
export function tasksViewColumns(ctx: SchemaContext): ReadonlySet<string> {
  return new Set([
    'id', 'order_key', 'recurrence', 'root_id', 'ancestor_ids', 'is_leaf',
    ...BUILTIN_FIELDS.map((f) => f.name),
    // [DATA-31] own values and their sources, for inheritable fields and every property.
    ...INHERITABLE_FIELDS.flatMap((f) => [`${f}__own`, `${f}__from`]),
    ...ctx.properties.flatMap((p) => [p.key, `${p.key}__own`, `${p.key}__from`, ...(p.type === 'select' ? [`${p.key}__rank`] : [])]),
  ]);
}

export const isMultiValue = (t: FieldType) => t === 'tags' || t === 'multi_select';

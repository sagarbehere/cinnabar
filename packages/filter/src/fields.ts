// Field catalogue: built-in task fields and custom properties, with their types and text aliases.
/* eslint max-lines: ["error", { "max": 556, "skipBlankLines": true, "skipComments": true }] -- a catalogue, data rather than logic: one entry per field, read as one table; splitting it to meet a line count would scatter it (ADR 215). A limit at its formatted count, not a disable, so a line more fails and is judged again */
import { NAMED_REL_DATES, NAMED_REL_RANGES, type Op } from './ast';

export type FieldType =
  | 'text'
  | 'long_text'
  | 'url'
  | 'number'
  | 'duration'
  | 'date'
  | 'time'
  | 'timestamp'
  | 'boolean'
  | 'select'
  | 'multi_select'
  | 'tags'
  | 'status'
  | 'kind'
  | 'parent';

export interface SelectOption {
  id: string;
  label: string;
}

/** [DATA-12] The colours a select option may have, in the order Settings cycles through them (ADR 124 decision 4). */
export const OPTION_COLORS = ['red', 'star', 'acc', 'ok', 'mute'] as const;
export type OptionColor = (typeof OPTION_COLORS)[number];

/** [DATA-12] An option's colour as drawn: none, or one this version doesn't know (another version's, another client's), reads as `mute`. */
export const optionColor = (stored: unknown): OptionColor => OPTION_COLORS.find((c) => c === stored) ?? 'mute';

/** The types a custom property can have (`docs/spec/properties.md`, "Types"): the one list, which writes and imports check against. */
export const PROPERTY_TYPES = [
  'text',
  'long_text',
  'url',
  'number',
  'duration',
  'date',
  'boolean',
  'select',
  'multi_select',
] as const satisfies readonly FieldType[];
export type PropertyType = (typeof PROPERTY_TYPES)[number];

/** Types whose value is free text: compared by words, typed in the value box as written (ADR 119). */
export const isTextType = (type: string): boolean => type === 'text' || type === 'long_text' || type === 'url';

/**
 * [PROP-25] A type's name as people read it, one list for built-in fields and custom properties (Q52):
 * `name` in Settings' type menu and sentences ("Yes / no"), `hint` in lists and hints ("yes / no").
 */
const TYPE_WORDS: Readonly<Record<FieldType, { name: string; hint: string }>> = {
  text: { name: 'Text', hint: 'text' },
  long_text: { name: 'Long text', hint: 'long text' },
  url: { name: 'URL', hint: 'url' },
  number: { name: 'Number', hint: 'number' },
  duration: { name: 'Duration', hint: 'duration' },
  date: { name: 'Date', hint: 'date' },
  time: { name: 'Time', hint: 'time' },
  timestamp: { name: 'Date and time', hint: 'date and time' },
  boolean: { name: 'Yes / no', hint: 'yes / no' },
  select: { name: 'Select', hint: 'select' },
  multi_select: { name: 'Multi-select', hint: 'multi-select' },
  tags: { name: 'Tags', hint: 'tags' },
  status: { name: 'Status', hint: 'open / done' },
  kind: { name: 'Kind', hint: 'task / reminder' },
  parent: { name: 'Parent', hint: 'task' },
};

/** [PROP-25] A type's name in a form (`name` by default), like `builtinName` for a field (ADR 068). */
export const typeLabel = (type: FieldType, form: 'name' | 'hint' = 'name'): string => TYPE_WORDS[type][form];

/** What a property's type needs, or null when it is one of `PROPERTY_TYPES`. */
export const propertyTypeProblem = (type: unknown): string | null =>
  (PROPERTY_TYPES as readonly unknown[]).includes(type) ? null : `“${String(type)}” isn’t a property type.`;

/**
 * A property's id and its key, as distinct types (B-01, lesson 5): the id names a property for good, while a
 * key can change and repeat, so a key is resolved to an id only where a person types one.
 */
export type PropId = string & { readonly __brand: 'PropId' };
export type PropKey = string & { readonly __brand: 'PropKey' };

/**
 * The one way a string becomes a property's id or key: where a property is decoded from storage or created, and in
 * tests (signature `prop-brand`). Text a person types stays a string and reaches a property
 * through `propertyByKey`. A key so made may still be one `keyProblem` refuses (a flagged property, [PROP-22]).
 */
export const asPropId = (stored: string): PropId => stored as PropId;
export const asPropKey = (stored: string): PropKey => stored as PropKey;

/** What the filter package needs to know about a custom property. */
export interface FilterProperty {
  id: PropId;
  key: PropKey;
  /** The name people see (e.g. "Waiting on"); filters use the key. */
  name?: string;
  type: PropertyType;
  options?: readonly SelectOption[];
}

export interface FieldInfo {
  /** Name in the AST and column name in `tasks_v`. */
  name: string;
  /** Name in the text syntax. */
  alias: string;
  /** ADR 068: what people read. `label` in lists, titles and tooltips ("Due date"); `shortLabel` in a
   * pane's row ("Due"); `word` in running text the spec words that way (quick entry's "due fri").
   * A custom property's name is all three. */
  label: string;
  shortLabel: string;
  word: string;
  type: FieldType;
  /** Whether inversion may change this field ([INV-22]). */
  settable: boolean;
  /** [DATA-31] Carried down a branch when switched on; `byDefault` is ADR 020's default ([PROP-17]). */
  inherit?: { byDefault: boolean };
  /** [PROP-13] ADR 190, ADR 201: a row can show it as a chip, drawn as `look` (an icon, or the date); `byDefault`: one of the default chips until set otherwise. */
  chip?: { byDefault: boolean; look: 'icon' | 'date' };
  /** [PROP-04] Shown among Settings → Properties' built-in rows, in the catalogue's order. Absent: not shown. */
  inSettings?: true;
  /** [UI-21] [VIEW-11] Offered as a view's sort field, in this place among the built-ins (custom properties follow). */
  sortRank?: number;
  /** [DROP-06] Settable by inversion but not by a view's rule (ADR 076). Absent: a rule may set it when `settable`. */
  inRules?: false;
  /** [CMD-37] Set by quick entry; `aliases` are the words that name it after `/` besides its label; `kind` `repeat`: its value is a repeat phrase ([CMD-60]). */
  quick?: { aliases: readonly string[]; kind?: 'repeat' };
  /** [DATA-05] One of the task's own text columns a patch writes (`updateTasksTx`), each checked by `taskFieldProblem`. */
  patched?: true;
  /** [CMD-29] Holds the time of the write that made the task (or a later one), so sorted newest first a new task comes first. */
  stampedNow?: true;
  property?: FilterProperty;
}

/** The built-in fields, the one list every other is derived from (R-01). */
const CATALOGUE = [
  {
    name: 'title',
    inSettings: true,
    alias: 'title',
    label: 'Title',
    shortLabel: 'Title',
    word: 'title',
    type: 'text',
    settable: false,
    sortRank: 4,
    patched: true,
  },
  {
    name: 'notes',
    inSettings: true,
    alias: 'notes',
    label: 'Notes',
    shortLabel: 'Notes',
    word: 'notes',
    type: 'long_text',
    settable: false,
    patched: true,
    chip: { byDefault: true, look: 'icon' },
  }, // ADR 190
  {
    name: 'status',
    inSettings: true,
    alias: 'status',
    label: 'Status',
    shortLabel: 'Status',
    word: 'status',
    type: 'status',
    settable: true,
    sortRank: 5,
    patched: true,
  },
  {
    name: 'kind',
    inSettings: true,
    alias: 'kind',
    label: 'Kind',
    shortLabel: 'Kind',
    word: 'kind',
    type: 'kind',
    settable: true,
    sortRank: 9,
    patched: true,
  }, // [DATA-69] ADR 260: never inherited, no quick-entry word (decision 8)
  {
    name: 'completed_at',
    alias: 'completed',
    label: 'Completed',
    shortLabel: 'Completed',
    word: 'completed',
    type: 'timestamp',
    settable: false,
    sortRank: 8,
  },
  {
    name: 'do_date',
    inSettings: true,
    alias: 'do',
    label: 'Do date',
    shortLabel: 'Do date',
    word: 'do',
    type: 'date',
    settable: true,
    inherit: { byDefault: false },
    sortRank: 1,
    quick: { aliases: ['do'] },
    patched: true,
    chip: { byDefault: false, look: 'date' },
  }, // ADR 201
  {
    name: 'do_time',
    alias: 'do_time',
    label: 'Do time',
    shortLabel: 'Time',
    word: 'time',
    type: 'time',
    settable: true,
    inRules: false,
    patched: true,
  },
  {
    name: 'due_date',
    inSettings: true,
    alias: 'due',
    label: 'Due date',
    shortLabel: 'Due',
    word: 'due',
    type: 'date',
    settable: true,
    inherit: { byDefault: true },
    sortRank: 2,
    quick: { aliases: ['due'] },
    patched: true,
    chip: { byDefault: true, look: 'date' },
  }, // ADR 201
  {
    name: 'deadline',
    inSettings: true,
    alias: 'deadline',
    label: 'Deadline',
    shortLabel: 'Deadline',
    word: 'deadline',
    type: 'date',
    settable: true,
    inherit: { byDefault: true },
    sortRank: 3,
    quick: { aliases: [] },
    patched: true,
    chip: { byDefault: true, look: 'date' },
  }, // ADR 201
  {
    name: 'tags',
    inSettings: true,
    alias: 'tags',
    label: 'Tags',
    shortLabel: 'Tags',
    word: 'tags',
    type: 'tags',
    settable: true,
    quick: { aliases: ['tag'] },
  },
  {
    name: 'inbox',
    inSettings: true,
    alias: 'inbox',
    label: 'Inbox',
    shortLabel: 'Inbox',
    word: 'inbox',
    type: 'boolean',
    settable: true,
    inherit: { byDefault: true },
    quick: { aliases: [] },
  }, // [DATA-28]
  {
    name: 'someday',
    inSettings: true,
    alias: 'someday',
    label: 'Someday',
    shortLabel: 'Someday',
    word: 'someday',
    type: 'boolean',
    settable: true,
    inherit: { byDefault: true },
    quick: { aliases: [] },
  }, // [DATA-30]
  {
    name: 'repeats',
    inSettings: true,
    alias: 'repeats',
    label: 'Repeats',
    shortLabel: 'Repeats',
    word: 'repeats',
    type: 'boolean',
    settable: false,
    quick: { aliases: ['repeat'], kind: 'repeat' },
    chip: { byDefault: true, look: 'icon' },
  }, // [FILT-24] ADR 204 decision 15: read-only; [CMD-60] `/repeat` reads a phrase
  {
    name: 'parent_id',
    alias: 'parent',
    label: 'Parent',
    shortLabel: 'Parent',
    word: 'parent',
    type: 'parent',
    settable: true,
    inRules: false,
  },
  {
    name: 'created_at',
    alias: 'created',
    label: 'Created',
    shortLabel: 'Created',
    word: 'created',
    type: 'timestamp',
    settable: false,
    sortRank: 6,
    stampedNow: true,
  },
  {
    name: 'updated_at',
    alias: 'updated',
    label: 'Updated',
    shortLabel: 'Updated',
    word: 'updated',
    type: 'timestamp',
    settable: false,
    sortRank: 7,
    stampedNow: true,
  },
  {
    name: 'created_by',
    alias: 'created_by',
    label: 'Created by',
    shortLabel: 'Created by',
    word: 'created by',
    type: 'text',
    settable: false,
  },
  {
    name: 'updated_by',
    alias: 'updated_by',
    label: 'Updated by',
    shortLabel: 'Updated by',
    word: 'updated by',
    type: 'text',
    settable: false,
  },
  {
    name: 'depth',
    alias: 'depth',
    label: 'Depth',
    shortLabel: 'Depth',
    word: 'depth',
    type: 'number',
    settable: false,
  },
  {
    name: 'child_count',
    alias: 'child_count',
    label: 'Subtasks',
    shortLabel: 'Subtasks',
    word: 'subtasks',
    type: 'number',
    settable: false,
  },
  {
    name: 'open_child_count',
    alias: 'open_child_count',
    label: 'Open subtasks',
    shortLabel: 'Open subtasks',
    word: 'open subtasks',
    type: 'number',
    settable: false,
  },
] as const satisfies readonly FieldInfo[];
type Builtin = (typeof CATALOGUE)[number];

export const BUILTIN_FIELDS: readonly FieldInfo[] = CATALOGUE;
/** The built-in dates: do, due and deadline. */
export type DateField = Extract<Builtin, { type: 'date' }>['name'];
/** The built-in yes/no fields, read in filters by their name alone ([DATA-28], [DATA-30], [FILT-24]). */
export type YesNoField = Extract<Builtin, { type: 'boolean' }>['name'];
/** The built-in yes/no fields a person, a rule or quick entry sets (Inbox, Someday): the settable ones, never `repeats` ([FILT-24]). */
export type FlagField = Extract<Builtin, { type: 'boolean'; settable: true }>['name'];
export type InheritableField = Extract<Builtin, { inherit: object }>['name'];
/** [PROP-13] ADR 190: the built-in fields a row can show as a chip. */
export type ChipField = Extract<Builtin, { chip: object }>['name'];

const named = <T extends string>(match: (f: Builtin) => boolean) => CATALOGUE.filter(match).map((f) => f.name as T);
export const DATE_FIELDS: readonly DateField[] = named((f) => f.type === 'date');
/** R-460: a built-in date's short word (`do`, `due`, `deadline`): its alias in a filter, the date a repeat names, a reminder's kind. */
export type DateWord = Extract<Builtin, { type: 'date' }>['alias'];
const DATE_ENTRIES = CATALOGUE.filter((f) => f.type === 'date').map(
  (f) => [f.alias as DateWord, f.name as DateField] as const,
);
/** The date words, in the catalogue's order (do, due, deadline). */
export const DATE_WORDS: readonly DateWord[] = DATE_ENTRIES.map(([w]) => w);
/** Each date word's field. */
export const DATE_FIELD_OF_WORD: Readonly<Record<DateWord, DateField>> = Object.fromEntries(DATE_ENTRIES) as Record<
  DateWord,
  DateField
>;
export const isDateWord = (w: unknown): w is DateWord => (DATE_WORDS as readonly unknown[]).includes(w);
export const YES_NO_FIELDS: readonly YesNoField[] = named((f) => f.type === 'boolean');
export const FLAG_FIELDS: readonly FlagField[] = named((f) => f.type === 'boolean' && f.settable);
/** R-162: the built-in fields stored as text (a date, a time and a parent's id among them): a decoded task's text or null. */
const TEXT_TYPES = ['text', 'long_text', 'date', 'time', 'timestamp', 'parent'] as const satisfies readonly FieldType[];
export type TextStoredField = Extract<Builtin, { type: (typeof TEXT_TYPES)[number] }>['name'];
export const TEXT_STORED_FIELDS: readonly TextStoredField[] = named((f) =>
  (TEXT_TYPES as readonly FieldType[]).includes(f.type),
);
/** [PROP-04] The built-ins Settings → Properties lists, in the catalogue's order. */
export type SettingsField = Extract<Builtin, { inSettings: true }>['name'];
export const SETTINGS_FIELDS: readonly SettingsField[] = named((f) => 'inSettings' in f);
export const isSettingsField = (name: string): name is SettingsField =>
  (SETTINGS_FIELDS as readonly string[]).includes(name);
/** [DATA-31] The built-in fields that can be inherited down a branch. */
export const INHERITABLE_FIELDS: readonly InheritableField[] = named((f) => 'inherit' in f);
/** [PROP-13] ADR 190: the built-in fields a row can show as a chip, with their catalogue entries. */
type ChipBuiltin = Extract<Builtin, { chip: object }>;
export const CHIP_FIELDS: readonly ChipBuiltin[] = CATALOGUE.flatMap((f) => ('chip' in f ? [f] : []));

/** [DATA-05] The task's own text columns a patch writes (`updateTasksTx`), each checked by `taskFieldProblem`. */
export type PatchedField = Extract<Builtin, { patched: true }>['name'];
export const PATCHED_FIELDS: readonly PatchedField[] = named((f) => 'patched' in f);
/** [UI-21] [VIEW-11] The built-ins a view can be sorted by, in the order they are offered. */
export const SORT_FIELDS: readonly FieldInfo[] = CATALOGUE.flatMap((f) => ('sortRank' in f ? [f] : [])).sort(
  (a, b) => a.sortRank - b.sortRank,
);
/** [DROP-06] The built-ins a view's rule may change: the settable ones, but those a rule leaves alone (ADR 076). */
export const RULE_FIELDS: readonly FieldInfo[] = CATALOGUE.filter((f) => f.settable && !('inRules' in f));
/** [CMD-37] A built-in quick entry sets: a date, the tags or a yes/no, with the words that name it after `/`. */
export type QuickBuiltin = Extract<Builtin, { quick: object }>;
export const QUICK_FIELDS: readonly QuickBuiltin[] = CATALOGUE.flatMap((f) => ('quick' in f ? [f] : []));
/** [CMD-29] The built-ins that hold the time of the write that made a task (or a later one). */
export type StampedField = Extract<Builtin, { stampedNow: true }>['name'];
export const STAMPED_FIELDS: readonly string[] = named<StampedField>((f) => 'stampedNow' in f);

export const isDateField = (name: string): name is DateField => (DATE_FIELDS as readonly string[]).includes(name);
export const isFlagField = (name: string): name is FlagField => (FLAG_FIELDS as readonly string[]).includes(name);
/** [DATA-31] Whether `name` is a built-in field that can be inherited: by the catalogue's own list, never `in` (a prototype key isn't one, R-149). */
export const isInheritableField = (name: string): name is InheritableField =>
  (INHERITABLE_FIELDS as readonly string[]).includes(name);
/** [PROP-13] ADR 190: whether `name` is a built-in field a row can show as a chip (the catalogue's list, never `in`). */
export const isChipField = (name: string): name is ChipField => CHIP_FIELDS.some((f) => f.name === name);

export const STATUS_VALUES = ['open', 'done'] as const; // ADR 024: no cancelled
/** [DATA-06] A task's status as read: a stored value other than `done` reads as `open` (core's `status.ts`, ADR 113). */
export type Status = (typeof STATUS_VALUES)[number];

/** [DATA-69] ADR 260: what a task is, a task (the default) or a reminder; stored only for a reminder (core's `task-kind.ts`). */
export const TASK_KINDS = ['task', 'reminder'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

/**
 * [FILT-17] The built-in types whose values are a fixed set of words, each type with its words: one rule for every such field
 * (its values checked, read in a value box and written as words), not a copy per field.
 */
const FIXED_WORDS = { status: STATUS_VALUES, kind: TASK_KINDS } as const satisfies Partial<
  Record<FieldType, readonly string[]>
>;
/** [FILT-17] A type whose values are a fixed set of words. */
export type FixedWordsType = keyof typeof FIXED_WORDS;
/** [FILT-17] One of a fixed-words type's words: `FixedWord<'status'>` is `open` or `done`. */
export type FixedWord<T extends FixedWordsType> = (typeof FIXED_WORDS)[T][number];
/** [FILT-17] Whether a type's values are a fixed set of words (by the table's own keys, never `in`: a prototype key isn't one). */
export const isFixedWordsType = (type: FieldType): type is FixedWordsType => Object.hasOwn(FIXED_WORDS, type);
/** [FILT-17] A type's fixed words, or undefined for a type whose values aren't a fixed set of words. */
export const fixedWords = (type: FieldType): readonly string[] | undefined =>
  isFixedWordsType(type) ? FIXED_WORDS[type] : undefined;

/**
 * Words with a meaning in the text syntax. Property keys may not use them ([DATA-26]). The relative dates and spans are the
 * catalogue's (`NAMED_REL_DATES`, `NAMED_REL_RANGES`, R-523), so a new one is reserved with it.
 */
export const KEYWORDS = [
  ...STATUS_VALUES,
  'no',
  'has',
  'in',
  'not',
  'within',
  'contains',
  'has_any',
  'has_all',
  'has_none',
  'true',
  'false',
  ...NAMED_REL_DATES,
  ...NAMED_REL_RANGES,
  'next', // [FILT-26] `next 3d`, `next fri`
  'past',
  'last', // [FILT-26] `last fri`, `last week`
  'now',
  'under',
  'under_or_self',
  'sql',
  'id',
  'inbox',
  'someday',
] as const;

/** [DATA-31] The column of `tasks_v` with a field's or a property's own value (R-59). */
export const ownColumn = (name: string): string => `${name}__own`;

/** [DATA-31] The column of `tasks_v` with the id of the task a field's value comes from (R-59). */
export const fromColumn = (name: string): string => `${name}__from`;

/** [UI-44] The column of `tasks_v` with what a flag would be if the task followed its parent (ADR 151): the parent's value. */
export const parentColumn = (name: string): string => `${name}__parent`;

/** [UI-44] The column of `tasks_v` with the id of the ancestor `parentColumn`'s value comes from, if any (ADR 151). */
export const parentFromColumn = (name: string): string => `${name}__pfrom`;

/** [FILT-03] The column of `tasks_v` with a select's option rank (R-59). */
export const rankColumn = (name: string): string => `${name}__rank`;

/**
 * [DATA-45] Each built-in date's group (ADR 200 section E): its time of day, and for a fixed time its zone and instant. The
 * group moves together; its follower (the do time, or a fixed time's instant) is carried down a branch with the date.
 */
export const DATE_GROUPS = {
  do_date: { time: 'do_time' },
  due_date: { time: 'due_time', zone: 'due_zone', at: 'due_at' },
  deadline: { time: 'deadline_time', zone: 'deadline_zone', at: 'deadline_at' },
} as const satisfies Record<DateField, { time: string; zone?: string; at?: string }>;
export type DateGroupColumns = (typeof DATE_GROUPS)[DateField];
/** [DATA-45] The column that follows a date down a branch: the floating do time, or a fixed time's instant. */
export const followerOf = (f: DateField): string => {
  const g: DateGroupColumns = DATE_GROUPS[f];
  return 'at' in g ? g.at : g.time;
};
/** [PROP-27] A date property's group in `tasks_v`, fixed like a deadline's (D122): its time, zone and instant, each with its `__own`. */
export const propertyDateGroup = (key: string): { time: string; zone: string; at: string } => ({
  time: `${key}__time`,
  zone: `${key}__zone`,
  at: `${key}__at`,
});

/**
 * [DATA-45] [PROP-27] The `tasks_v` columns of a date field's group: a built-in date's (`DATE_GROUPS`) or a date property's
 * (`propertyDateGroup`); undefined for any other field. The one lookup every reader of a date's time goes through.
 */
export function dateGroupOf(
  field: Pick<FieldInfo, 'name' | 'type' | 'property'>,
): { time: string; zone?: string; at?: string } | undefined {
  if (isDateField(field.name)) return DATE_GROUPS[field.name];
  return field.type === 'date' && field.property ? propertyDateGroup(field.name) : undefined;
}

/**
 * [DATA-48] The `tasks_v` column with the instant of a field's fixed time (`due_at`, `deadline_at`, a date property's
 * `<key>__at`), which decides the day the date is on where it reads; undefined for any other field (a do date is floating).
 */
export const instantColumnOf = (field: Pick<FieldInfo, 'name' | 'type' | 'property'>): string | undefined => {
  const g = dateGroupOf(field);
  return g && 'at' in g ? g.at : undefined;
};
/** [DATA-45] `tasks_v`'s columns of the date groups that no filter names as a field: each effective, and the task's own. */
const DATE_GROUP_COLUMNS: readonly string[] = [
  ...Object.values(DATE_GROUPS).flatMap((g: DateGroupColumns): string[] => ('at' in g ? [g.time, g.zone, g.at] : [])),
  ...DATE_FIELDS.map(followerOf),
];

/** [DATA-45] A series' count and a done copy's columns (ADR 200 decision 50). */
const REPEAT_COLUMNS = ['repeat_done', 'repeat_of', 'repeat_date', 'copy_of'];

/** `tasks_v`'s columns that no filter names as a field ([DATA-14], [DATA-16]). */
const OTHER_COLUMNS = [
  'id',
  'order_key',
  'recurrence',
  'deleted_at',
  'purged_at',
  'creation_undone',
  'root_id',
  'ancestor_ids',
  'is_leaf',
  ...new Set(DATE_GROUP_COLUMNS.flatMap((c) => [c, ownColumn(c)]).filter((c) => c !== 'do_time')),
  ...REPEAT_COLUMNS,
];

/**
 * Every built-in column of `tasks_v` (ADR 069): the fields, the others, the inheritable fields'
 * own values and sources ([DATA-31]), and what each flag's parent gives ([UI-44], ADR 151). Core's projection test checks it against the real projection.
 */
export const TASKS_V_COLUMNS: ReadonlySet<string> = new Set([
  ...OTHER_COLUMNS,
  ...BUILTIN_FIELDS.map((f) => f.name),
  ...INHERITABLE_FIELDS.flatMap((f) => [ownColumn(f), fromColumn(f)]),
  ...FLAG_FIELDS.flatMap((f) => [parentColumn(f), parentFromColumn(f)]), // [UI-44] ADR 151
]);

/** Fields core adds to task rows after the query: the open and done tasks below each ([UI-10], ADR 262). */
export const ROW_FIELDS: readonly string[] = ['open_descendant_count', 'done_descendant_count'];

/** [DATA-26] Names a key may not take: the columns, the fields core adds, the text names, the keywords (`now` among them, ADR 035). */
const RESERVED_NAMES: ReadonlySet<string> = new Set([
  ...TASKS_V_COLUMNS,
  ...ROW_FIELDS,
  ...BUILTIN_FIELDS.map((f) => f.alias),
  ...KEYWORDS,
]);

/** [DATA-26] The prefixes kept for ADR 035's date columns. */
const RESERVED_PREFIXES = ['do_', 'due_', 'deadline_'];

/** [DATA-11], [DATA-26] Why a key can't be a property's key, or null when it can (ADR 069). */
export function keyProblem(key: string): string | null {
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return 'A key uses lowercase letters, digits and _, starting with a letter.';
  if (key.includes('__')) return 'A key can’t contain “__”: the app names its own columns that way.';
  if (RESERVED_NAMES.has(key)) return `“${key}” is a name the app uses.`;
  const prefix = RESERVED_PREFIXES.find((p) => key.startsWith(p));
  return prefix ? `Keys starting with “${prefix}” are kept for the app’s own date columns.` : null;
}

/** Everything that depends on the user's data: custom properties and task titles. */
export interface SchemaContext {
  properties: readonly FilterProperty[];
  /** Resolves `under:"Title"` in text. Optional: without it, only `under:id:"…"` works. */
  tasks?: {
    idsByTitle: (title: string) => readonly string[];
    titleOf: (id: string) => string | undefined;
  };
}

/** A built-in field by its name (not its alias). */
export const builtinField = (name: string): FieldInfo | undefined => BUILTIN_FIELDS.find((f) => f.name === name);

/** A built-in field's name as people read it (ADR 068); an unknown name is shown as it is. */
export const builtinName = (name: string, form: 'label' | 'shortLabel' | 'word' = 'label'): string =>
  builtinField(name)?.[form] ?? name;

/** A custom property as a field: filters use its key; people read its name ([UI-21], ADR 068). */
export function propertyField(p: FilterProperty): FieldInfo {
  const name = p.name ?? p.key;
  return {
    name: p.key,
    alias: p.key,
    label: name,
    shortLabel: name,
    word: name,
    type: p.type,
    settable: true,
    property: p,
  };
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
  boolean: ['eq', 'neq'], // never empty: not set reads as no ([FILT-16], ADR 071)
  multi_select: ['contains', 'has_any', 'has_all', 'has_none', ...COMMON],
  tags: ['contains', 'has_any', 'has_all', 'has_none', ...COMMON],
  status: ['eq', 'neq', 'in', 'nin'],
  kind: ['eq', 'neq', 'in', 'nin'],
  parent: COMMON,
};

/** Every column of tasks_v for this schema: what raw SQL fragments may reference ([FILT-18]). */
export function tasksViewColumns(ctx: SchemaContext): { columns: ReadonlySet<string>; json: ReadonlySet<string> } {
  const columns = new Set(
    [
      ...TASKS_V_COLUMNS,
      // [DATA-31] every property's own value and its source.
      ...ctx.properties.flatMap((p) => [
        p.key,
        ownColumn(p.key),
        fromColumn(p.key),
        ...(p.type === 'select' ? [rankColumn(p.key)] : []),
      ]),
      // [PROP-27] a date property's time, zone and instant, each effective and its own (D122)
      ...ctx.properties
        .filter((p) => p.type === 'date')
        .flatMap((p) => Object.values(propertyDateGroup(p.key)).flatMap((c) => [c, ownColumn(c)])),
    ].map((c) => c.toLowerCase()),
  );
  // ADR 094: the columns that always hold JSON (or nothing), the only ones a JSON function may read.
  const json = new Set([
    'tags',
    'ancestor_ids',
    ...ctx.properties.filter((p) => p.type === 'multi_select').flatMap((p) => [p.key, ownColumn(p.key)]),
  ]);
  return { columns, json };
}

export const isMultiValue = (t: FieldType) => t === 'tags' || t === 'multi_select';

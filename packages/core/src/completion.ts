// [CMD-43] Completion while typing a task (ADR 075, move 3): which fields, tags, options and dates are
// offered for the word at the caret, and in what order; Enter takes the first. ui draws the list, keeps
// the first 12, and words the hints.
import {
  addDays,
  findField,
  formatConditionValue,
  readBoxItems,
  shortWeekday,
  type Literal,
  startOfNextWeek,
  type FieldInfo,
  type SchemaContext,
  type SelectOption,
} from '@cinnabar/filter';
import type { PropertyDef } from './query';
import type { Weekdays } from './repeat-rule';
import type { QuickField } from './quick-entry';
import { fieldsFor } from './quick-scan';
import { repeatLabel, suggestionsOn } from './repeat-choices';
import { tagChoices } from './tags';

export type CompletionItem = {
  /** Unique in the list: `field:<key>`, `tag:<tag>`, `option:<id>`, `date:<words>`, `repeat:<phrase>`. */
  id: string;
  label: string;
  /** What replaces the word. */
  insert: string;
  /** Set on the first item of a group. */
  group?: string;
} & (
  | { kind: 'field'; field: QuickField['kind'] }
  | { kind: 'tag' }
  | { kind: 'option' }
  | { kind: 'date'; date: string }
  | { kind: 'repeat' }
);

export interface Completion {
  /** The word being completed, [start, end) in characters. */
  start: number;
  end: number;
  items: CompletionItem[];
}

export interface CompletionContext {
  properties: readonly PropertyDef[];
  tags: readonly string[];
  /** Dates are offered after a date field only when given: today (YYYY-MM-DD) and the week start ([DATA-27], 1 = Monday … 7 = Sunday). */
  dates?: { today: string; weekStart: number; workdays: Weekdays } | undefined;
  /** [CMD-60] A done task's row edit: Repeats isn't offered (`QuickEntryContext.noRepeat`). */
  noRepeat?: boolean | undefined;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** [CMD-34] The existing tags a word matches, best first, as the tag picker ranks them; none for several words or a word that can't be a tag. */
function tagMatches(query: string, tags: readonly string[]): { tags: string[]; create?: string } {
  const choices = tagChoices(query, tags);
  return choices.kind === 'tags' ? choices : { tags: [] }; // the picker says why; completion offers nothing
}

/** A select's options whose label holds the typed text, in their order. */
const optionMatches = (query: string, options: readonly SelectOption[]) =>
  options.filter((o) => o.label.toLowerCase().includes(query.toLowerCase()));

/** [CMD-34] Tags for a word, as the tag picker offers them: existing ones best match first, then "Create #…". */
function tagItems(query: string, tags: readonly string[], prefix: string): CompletionItem[] {
  const choices = tagMatches(query, tags);
  const item = (t: string, label = `#${t}`): CompletionItem => ({
    kind: 'tag',
    id: `tag:${t}`,
    label,
    insert: `${prefix}${t} `,
  });
  return [
    ...choices.tags.map((t) => item(t)),
    ...(choices.create ? [item(choices.create, `Create #${choices.create}`)] : []),
  ];
}

/** The fields after `/`, by name or alias; the first property starts the group "Your properties". */
function fieldItems(query: string, fields: readonly QuickField[]): CompletionItem[] {
  let grouped = false;
  return fields
    .filter((f) => !query || [f.name, ...f.aliases].some((n) => n.toLowerCase().includes(query)))
    .map((f) => {
      const group = f.property && !grouped ? 'Your properties' : undefined;
      if (group) grouped = true;
      return {
        kind: 'field',
        field: f.kind,
        id: `field:${f.key}`,
        label: f.name,
        insert: `/${f.name} `,
        ...(group ? { group } : {}),
      };
    });
}

/**
 * [CMD-43] The dates: Today, Tomorrow, the five days after tomorrow by weekday, Next week (the first
 * day of next week, ADR 072). Each inserts words quick entry reads as that date; narrowed by what's typed.
 */
function dateItems(query: string, today: string, weekStart: number): CompletionItem[] {
  const days: [string, string, string][] = [
    ['Today', 'today', today],
    ['Tomorrow', 'tomorrow', addDays(today, 1)],
  ];
  for (let n = 2; n <= 6; n++) {
    const d = addDays(today, n);
    days.push([shortWeekday(d), shortWeekday(d).toLowerCase(), d]);
  }
  days.push(['Next week', 'next week', startOfNextWeek(today, weekStart)]); // as the date pickers' Next week
  return days
    .filter(([label, words]) => !query || label.toLowerCase().includes(query) || words.includes(query))
    .map(([label, words, date]) => ({ kind: 'date', date, id: `date:${words}`, label, insert: `${words} ` }));
}

/** [CMD-43] [CMD-60] A repeat's suggestions from today, as the repeat picker offers them for a task with no date ([UI-102]); narrowed by what's typed. */
function repeatItems(query: string, dates: NonNullable<CompletionContext['dates']>): CompletionItem[] {
  return suggestionsOn(dates.today, dates)
    .filter((phrase) => !query || phrase.toLowerCase().includes(query))
    .map((phrase) => ({ kind: 'repeat', id: `repeat:${phrase}`, label: repeatLabel(phrase), insert: `${phrase} ` }));
}

/** The values offered after `/field ` for a field that has a list: tags, a select's options, dates, a repeat's suggestions. */
function valueItems(
  word: string,
  before: string,
  fields: readonly QuickField[],
  ctx: CompletionContext,
): CompletionItem[] | null {
  const listed = (x: QuickField) =>
    x.kind === 'tags' ||
    x.kind === 'select' ||
    x.kind === 'multi_select' ||
    ((x.kind === 'date' || x.kind === 'repeat') && ctx.dates !== undefined);
  const f = fields.find(
    (x) =>
      listed(x) && [x.name, ...x.aliases].some((n) => new RegExp(`(^|\\s)/${escape(n.toLowerCase())} $`).test(before)),
  );
  if (!f) return null;
  const q = word.toLowerCase();
  if (f.kind === 'tags') return tagItems(word.replace(/^#/, ''), ctx.tags, '');
  if (f.kind === 'date' && ctx.dates) return dateItems(q, ctx.dates.today, ctx.dates.weekStart);
  if (f.kind === 'repeat' && ctx.dates) return repeatItems(q, ctx.dates);
  return optionMatches(q, f.property?.options ?? []).map((o) => ({
    kind: 'option',
    id: `option:${o.id}`,
    label: o.label,
    insert: `${o.label} `,
  }));
}

/**
 * [CMD-43] The completion list for the word the caret is at the end of: fields after `/`, tags after
 * `#`, and tags, a select's options or dates after `/field `. Null when there's nothing to complete.
 */
export function completionItems(text: string, caret: number, ctx: CompletionContext): Completion | null {
  if (/\S/.test(text[caret] ?? '')) return null; // only at the end of a word
  const start = text.slice(0, caret).search(/\S*$/);
  const word = text.slice(start, caret);
  const fields = fieldsFor(ctx.properties, ctx.noRepeat);
  const items = word.startsWith('#')
    ? tagItems(word.slice(1), ctx.tags, '#')
    : word.startsWith('/')
      ? fieldItems(word.slice(1).toLowerCase(), fields)
      : valueItems(word, text.slice(0, start).toLowerCase(), fields, ctx);
  return items?.length ? { start, end: caret, items } : null;
}

/**
 * A value box of the view editor: its field, whether it holds a list ("is one of" and its kin, `LIST_OPS`) or one value,
 * and whether it is a rule's, which reads an option by its label alone ([PROP-20]) rather than as filter text does.
 */
export interface ValueBox {
  field: string;
  list: boolean;
  rule?: boolean;
}

/**
 * [UI-97] The item being typed, the cursor at its end, and the values the box's other items name: in a list, the item
 * the cursor is in, read with the box's grammar (`readBoxItems`); else the whole text, with no others.
 */
function typedItem(
  box: ValueBox,
  text: string,
  caret: number,
  schema: SchemaContext,
): { start: number; word: string; others: Set<Literal> } | null {
  const found = box.list
    ? itemAtCaret(box, text, caret, schema)
    : !text.slice(caret).trim()
      ? { start: text.search(/\S|$/), others: new Set<Literal>() }
      : null;
  const word = found ? text.slice(found.start, caret).trimEnd() : '';
  return found && word && !word.startsWith('"') ? { ...found, word } : null;
}

/**
 * [UI-97] In a list box, the unquoted item the cursor is at the end of (read from the text up to the cursor, whatever
 * follows it), and what the other items name (read from the whole text, or before the cursor while the rest isn't a
 * list's items yet). Null when the cursor is inside an item, between items, or the text before it isn't a list's items.
 */
function itemAtCaret(
  box: ValueBox,
  text: string,
  caret: number,
  schema: SchemaContext,
): { start: number; others: Set<Literal> } | null {
  const before = readBoxItems(schema, box.field, text.slice(0, caret));
  const item = before?.at(-1);
  if (!before || !item || item.quoted || !/^\s*(,|$)/.test(text.slice(caret))) return null; // an unquoted item runs to the next comma: the cursor inside one
  const all = readBoxItems(schema, box.field, text) ?? before;
  return {
    start: item.from,
    others: new Set(all.flatMap((i) => (i.from === item.from || i.value === undefined ? [] : [i.value]))),
  };
}

/** [UI-97] What matches a typed item, each with the text that replaces it (`written`). */
function boxItems(
  field: FieldInfo,
  word: string,
  tags: readonly string[],
  written: (value: string) => string,
): CompletionItem[] {
  if (field.type === 'tags')
    return tagMatches(word.replace(/^#/, ''), tags).tags.map((t) => ({
      kind: 'tag',
      id: `tag:${t}`,
      label: `#${t}`,
      insert: written(t),
    }));
  return optionMatches(word, field.property?.options ?? []).map((o) => ({
    kind: 'option',
    id: `option:${o.id}`,
    label: o.label,
    insert: written(o.id),
  }));
}

/** The field with only the options `keep` keeps. */
const keepOptions = (
  field: FieldInfo,
  keep: (o: SelectOption, i: number, all: readonly SelectOption[]) => boolean,
): FieldInfo =>
  field.property
    ? { ...field, property: { ...field.property, options: (field.property.options ?? []).filter(keep) } }
    : field;

/** [UI-97] The options a rule's box can name: its label reads as the first option that has it (`findOption`), so a later one is left out. */
const nameableOptions = (field: FieldInfo): FieldInfo =>
  keepOptions(field, (o, i, all) => all.findIndex((x) => x.label === o.label) === i);

/**
 * [UI-97] ADR 198: what a value box for tags or options offers for the item being typed, and what replaces it when taken
 * (written as the box writes a value, `formatConditionValue`). Null when there is nothing to offer: another field, the
 * cursor inside an item, an empty item or one that starts with a quote, no match. Existing tags only, never "Create":
 * a new tag is typed and kept as typed.
 */
export function valueBoxCompletion(
  box: ValueBox,
  text: string,
  caret: number,
  ctx: { schema: SchemaContext; tags: readonly string[] },
): Completion | null {
  const field = findField(ctx.schema, box.field);
  const listed = field && (field.type === 'tags' || field.type === 'select' || field.type === 'multi_select');
  const item = listed ? typedItem(box, text, caret, ctx.schema) : null;
  if (!field || !item) return null;
  const label = (value: string) => field.property?.options?.find((o) => o.id === value)?.label ?? value; // a rule's box: a tag as it is, an option by its label
  const written = (value: string) =>
    box.rule
      ? label(value)
      : formatConditionValue(
          { field: field.name, op: box.list ? 'in' : 'eq', value: box.list ? [value] : value },
          ctx.schema,
        );
  const offered = keepOptions(box.rule ? nameableOptions(field) : field, (o) => !item.others.has(o.id)); // not one already in the box
  const items = boxItems(
    offered,
    item.word,
    ctx.tags.filter((t) => !item.others.has(t)),
    written,
  );
  return items.length ? { start: item.start, end: caret, items } : null;
}

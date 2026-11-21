// [PROP-15] [PROP-20] [PROP-21] [UI-13] [UI-75] The one value codec (R-02, ADR 071): text read as a value
// of a property's type, and a value shown as text. Every place a value is typed or shown uses it: the panes,
// the property picker, quick entry, the rule editor, converting values, the chips.
import {
  findField,
  findOption,
  formatBoxList,
  formatDuration,
  formatNumber,
  formatYesNo,
  isIsoDate,
  isTimeOfDay,
  parseDuration,
  parseNumber,
  parseYesNo,
  readBoxList,
  type SchemaContext,
  type SelectOption,
} from '@cinnabar/filter';
import { dateValue, dateValueGroup } from './date-group';
import type { PropertyDef } from './query';

/** [PROP-20] The durations shown as examples wherever one is typed (the panes, the picker, a rule). */
export const DURATION_EXAMPLE = '15m, 1h 30m…';

/**
 * [PROP-20] What typed text that isn't a value of the type is called, which never saves or clears the value:
 * "Not a duration" (with its example), "Not a number", "Not yes or no" (Q71), and "Not a value it can hold" for the rest.
 */
export function notAValue(type: PropertyDef['type']): { text: string; example?: string } {
  if (type === 'duration') return { text: 'Not a duration', example: DURATION_EXAMPLE };
  return {
    text: type === 'number' ? 'Not a number' : type === 'boolean' ? 'Not yes or no' : 'Not a value it can hold',
  };
}

/** [PROP-20] Q71: typed text that is no option of a select, the property by its name: "“High” isn't an option of Energy". */
export const notAnOption = (text: string, property: string): string => `“${text}” isn’t an option of ${property}`;

/** [PROP-20] The panes' note under a field whose text isn't a value: "Not a duration: 15m, 1h 30m…". */
export function notAValueNote(type: PropertyDef['type']): string {
  const { text, example } = notAValue(type);
  return example ? `${text}: ${example}` : text;
}

/** What the codec needs of a property: its type and, for selects, its options. */
type Typed = { type: PropertyDef['type'] | string; options?: readonly SelectOption[] | undefined };

type Reader = (t: string, options: readonly SelectOption[], zone: string | undefined) => unknown;
const asText: Reader = (t) => t;
const option = (options: readonly SelectOption[], s: string) => findOption(options, s)?.id;

/** One reader per type ([PROP-20]): undefined when the text isn't a value of the type. */
const READ: Record<string, Reader> = {
  text: asText,
  long_text: asText,
  url: asText,
  number: (t) => parseNumber(t),
  duration: (t) => parseDuration(t),
  date: (t, _, zone) => (isIsoDate(t) ? t : timedDate(t, zone)),
  boolean: (t) => parseYesNo(t),
  select: (t, options) => option(options, t),
  multi_select: (t, options) => {
    // B-121: a list as a box holds it, a label with a comma quoted ([UI-20])
    const ids = readBoxList(t)
      ?.filter((s) => s.trim())
      .map((s) => option(options, s));
    return ids?.every(Boolean) ? ids : undefined;
  },
};

/** [PROP-15] [PROP-27] A date property's text form with a time, `YYYY-MM-DD HH:MM`, read in `zone` (the clock's); none without one. */
function timedDate(t: string, zone: string | undefined): unknown {
  const [date, time, extra] = t.split(' ');
  return zone !== undefined && extra === undefined && isIsoDate(date) && isTimeOfDay(time)
    ? (dateValue(date, time, zone) ?? undefined)
    : undefined;
}

const TEXT_TYPES: readonly string[] = ['text', 'long_text', 'url'];

/**
 * Text read as a value of `p`'s type: undefined when it isn't one. Text types keep what was typed; others are trimmed. Empty text is
 * the caller's (it clears). `zone`: the clock's, in which a date with a time ([PROP-15]'s text form) is read; without it, none is.
 */
export const parseValue = (p: Typed, text: string, zone?: string): unknown =>
  READ[p.type]?.(TEXT_TYPES.includes(p.type) ? text : text.trim(), p.options ?? [], zone);

type Writer = (v: unknown, p: Typed & { name?: string | undefined }, style: 'text' | 'chip' | 'edit') => string | null;
/** [DATA-12] What a value naming an option the property no longer has shows as (ADR 087 decision 5). */
const UNKNOWN_OPTION = 'Unknown option';
/** [DATA-12] Whether `id` names an option `p` still has: an id that doesn't (deleted on another device) reads as none (R-502: the one answer). */
export const isKnownOption = (p: Typed, id: unknown): boolean => p.options?.some((o) => o.id === id) ?? false;
const label = (p: Typed, id: unknown) => p.options?.find((o) => o.id === id)?.label ?? UNKNOWN_OPTION;

/** [DATA-12] Whether a select or multi-select value names an option `p` no longer has (removed on another device). */
export function namesUnknownOption(p: Typed, v: unknown): boolean {
  if ((p.type !== 'select' && p.type !== 'multi_select') || v === null || v === undefined || v === '') return false;
  return (Array.isArray(v) ? v : [v]).some((id) => !isKnownOption(p, id));
}

/** [DATA-12] The ids of the options `p` has, in its order: the list a reader that needs them all at once takes (`listGroupingOf`; review F1 of 23988b4). */
export const knownOptionIds = (p: Typed): string[] => (p.options ?? []).map((o) => o.id);

/** [DATA-12] A multi-select list with only the options `p` still has: what a pick writes (ADR 087 decision 5). */
export const knownOptions = (p: Typed, list: readonly string[]): string[] => list.filter((id) => isKnownOption(p, id));

/** One writer per type ([UI-13], [PROP-21], [UI-75]); anything else is shown as it is. */
const WRITE: Record<string, Writer> = {
  select: (v, p) => label(p, v),
  // A list of option ids; one id alone (a rule adds or removes one option) reads as a list of one. Typed back ('edit': a
  // pane, *Convert values*) it is written as a box holds a list (B-121: a label with a comma quoted); shown, as labels.
  multi_select: (v, p, style) => {
    const labels = (Array.isArray(v) ? v : [v]).map((id) => label(p, id));
    return style === 'edit' ? formatBoxList(labels) : labels.join(', ');
  },
  duration: (v) => formatDuration(Number(v)),
  number: (v) => (typeof v === 'number' ? formatNumber(v) : String(v)), // a stored value of another type is shown as it is
  boolean: (v, p, style) => (style === 'chip' ? (v === true ? (p.name ?? null) : null) : formatYesNo(v === true)),
  date: (v) => {
    // [PROP-15] [PROP-27] D124: a time as set, `YYYY-MM-DD HH:MM`; a stored value of another form as it is
    if (typeof v === 'string') return v;
    const g = dateValueGroup(v);
    return g.date === null ? JSON.stringify(v) : g.time === null ? g.date : `${g.date} ${g.time}`;
  },
};

/**
 * A value of `p` as text: `text` everywhere text is shown (rules, toasts, summaries: `1h 30m`, option labels,
 * yes/no); `chip` for a row's chip (nothing when empty, a yes/no's name when yes); `edit` for text read back:
 * a field being typed into ('' when empty) and converting values ([PROP-15]), a multi-select quoted as a box's list.
 */
export function formatValue(
  p: Typed & { name?: string | undefined },
  v: unknown,
  style: 'text' | 'chip' | 'edit' = 'text',
): string | null {
  const empty = v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);
  if (empty) return style === 'chip' ? null : '';
  const write = WRITE[p.type];
  return write ? write(v, p, style) : String(v); // a writer may answer null (a chip for no)
}

/**
 * [UI-13] [PROP-21] A field's value as text, by the field's name (a built-in) or key (a property): `formatValue`
 * for whatever field it is, so a rule and a toast write `yes`, `1h 30m`, an option's label alike. Undefined for a
 * field the schema doesn't know.
 */
export function fieldValueText(ctx: SchemaContext, field: string, v: unknown): string | undefined {
  const f = findField(ctx, field);
  return f ? (formatValue({ type: f.type, options: f.property?.options }, v) ?? '') : undefined;
}

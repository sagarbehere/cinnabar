// [AGENT-10] [AGENT-23] ADR 250 decision 4: a write tool's fields as phrases, each read by the reader the app has for that
// field: a date, and a date property's value, by the date picker's (`parseDateTimeInput`: "fri 5pm"), any other property's
// value by its editor's (`parseValue`: a select by its option's label). `create_task` and `update_task` read them here, so a
// phrase reads the same in both, and a value that can't be read is refused in the same words.
import { DATE_GROUPS, type DateField } from '@cinnabar/filter';
import { dateEditValue, type DateEdit } from '../../date-group';
import { parseDateTimeInput, type TypedDate } from '../../dates';
import type { ListDelta } from '../../list-delta';
import { propertyByKey, type Schema } from '../../query';
import { parseValue } from '../../values';

/** [AGENT-10] [AGENT-23] Where a phrase is read: the home zone's today and the week's start ([AGENT-15]). */
export interface PhraseDay {
  today: string;
  weekStart: number;
}

/** [AGENT-10] [AGENT-23] A value read, or why it can't be one, in the words the call is answered with. */
type ValueRead = { value: unknown } | { problem: string };

/** [AGENT-10] [AGENT-23] A value given that `key` can't hold, quoted once as given: a list's labels, a delta's, by commas. */
function notAValueText(key: string, given: string | readonly string[] | ListDelta): string {
  const labels =
    typeof given === 'string' ? [given] : 'length' in given ? given : [...(given.add ?? []), ...(given.remove ?? [])];
  return `“${labels.join(', ')}” isn’t a value ${key} can hold.`;
}

/** [CMD-21] A date's phrase as its picker reads it: a day (with the time typed beside it), a time alone, or null to clear. */
function readPhrase(name: string, phrase: string, day: PhraseDay): TypedDate | null | string {
  const typed = parseDateTimeInput(phrase, day.today, day.weekStart);
  return typed === undefined ? `“${phrase}” isn’t a date for ${name}.` : typed;
}

/** [AGENT-10] A new task's date (a built-in one's or a date property's): a day, the time typed with it; or why it can't be one. */
function newDay(name: string, phrase: string, day: PhraseDay): TypedDate | string {
  const typed = readPhrase(name, phrase, day);
  if (typeof typed === 'string') return typed;
  if (typed === null) return `“${phrase}” isn’t a date for ${name}.`;
  if (!typed.dated) return `“${phrase}” names no day for ${name}: give one with the time, as “today ${phrase}”.`;
  return typed;
}

/** [AGENT-10] A new task's date: the day the phrase names, its time with it; or why it can't be one. */
export function newTaskDate(field: DateField, phrase: string, day: PhraseDay): Record<string, string> | string {
  const typed = newDay(field, phrase, day);
  if (typeof typed === 'string') return typed;
  return { [field]: typed.date, ...(typed.time === null ? {} : { [DATE_GROUPS[field].time]: typed.time }) };
}

/**
 * [AGENT-23] [DATA-46] [DATA-47] [PROP-27] A date edited by a phrase, as its picker sends it (a built-in date's or a date
 * property's): a day alone (the task keeps its time), a time alone (it keeps its day; today's for one without), both, or
 * the date cleared (`null`, or a phrase that clears).
 */
function editOf(name: string, phrase: string | null, day: PhraseDay): DateEdit | string {
  const typed = phrase === null ? null : readPhrase(name, phrase, day);
  if (typeof typed === 'string') return typed;
  if (typed === null) return { date: null };
  if (!typed.dated) return { time: typed.time };
  return { date: typed.date, ...(typed.time === null ? {} : { time: typed.time }) };
}

/** [AGENT-23] A built-in date edited by a phrase (`editOf`), as the task's columns it sets; or why it can't be read. */
export function dateEdit(
  field: DateField,
  phrase: string | null,
  day: PhraseDay,
): Record<string, string | null> | string {
  const edit = editOf(field, phrase, day);
  if (typeof edit === 'string') return edit;
  return {
    ...(edit.date === undefined ? {} : { [field]: edit.date }),
    ...(edit.time === undefined ? {} : { [DATE_GROUPS[field].time]: edit.time }),
  };
}

/** A select's option by its label (or id), as its editor reads one; undefined when the property has none such. */
const optionOf = (options: Parameters<typeof parseValue>[0]['options'], v: string) =>
  parseValue({ type: 'select', options: options ?? [] }, v) as string | undefined;

/**
 * [AGENT-10] [PROP-20] [PROP-27] A new task's property value as its editor reads it: a select by its option's label, each of
 * a list alike; a date property's by the date picker's, as a new task's dates are (a date edit, its time set when written).
 */
export function readValue(schema: Schema, key: string, value: string | readonly string[], day: PhraseDay): ValueRead {
  const p = propertyByKey(schema, key, { flagged: false });
  if (p.type === 'date' && typeof value === 'string') {
    const typed = newDay(key, value, day);
    if (typeof typed === 'string') return { problem: typed };
    return { value: dateEditValue({ date: typed.date, ...(typed.time === null ? {} : { time: typed.time }) }) };
  }
  const read =
    typeof value !== 'string'
      ? ((ids) => (p.type === 'multi_select' && ids.every((id) => id !== undefined) ? ids : undefined))(
          value.map((v) => optionOf(p.options, v)),
        )
      : parseValue(p, value);
  return read === undefined ? { problem: notAValueText(key, value) } : { value: read };
}

/**
 * [AGENT-16] [AGENT-23] A property's value as `update_task` sets it: a value as its editor reads it (a date property's as its
 * picker's edit, `editOf`), `null` to clear, or a multi-select's options added and removed by label. A multi-select given one
 * value goes to the update as given, which refuses it naming the delta form.
 */
export function readValueEdit(
  schema: Schema,
  key: string,
  value: string | null | ListDelta,
  day: PhraseDay,
): ValueRead {
  if (value === null) return { value: null };
  const p = propertyByKey(schema, key, { flagged: false });
  if (p.type === 'multi_select' && typeof value === 'string') return { value };
  if (p.type === 'date' && typeof value === 'string') {
    const edit = editOf(key, value, day);
    return typeof edit === 'string' ? { problem: edit } : { value: dateEditValue(edit) };
  }
  const read =
    typeof value === 'string' ? parseValue(p, value) : p.type === 'multi_select' ? deltaOf(p, value) : undefined;
  return read === undefined ? { problem: notAValueText(key, value) } : { value: read };
}

/** A multi-select's options added and removed, by label; undefined when one isn't an option. */
function deltaOf(p: ReturnType<typeof propertyByKey>, value: ListDelta) {
  const ids = (list: readonly string[] | undefined) => list?.map((v) => optionOf(p.options, v));
  const [add, remove] = [ids(value.add), ids(value.remove)];
  if ([...(add ?? []), ...(remove ?? [])].some((id) => id === undefined)) return undefined;
  return { ...(add ? { add } : {}), ...(remove ? { remove } : {}) };
}

// [AGENT-10] [AGENT-23] ADR 250 decision 4: a write tool's fields as phrases, each read by the reader the app has for that
// field: a date by its picker's (`parseDateTimeInput`: "fri 5pm"), a property's value by its editor's (`parseValue`: a
// select by its option's label). `create_task` and `update_task` read them here, so a phrase reads the same in both.
import { DATE_GROUPS, type DateField } from '@cinnabar/filter';
import { parseDateTimeInput, type TypedDate } from '../../dates';
import type { ListDelta } from '../../list-delta';
import { propertyByKey, type Schema } from '../../query';
import { parseValue } from '../../values';

/** [AGENT-10] [AGENT-23] Where a phrase is read: the home zone's today and the week's start ([AGENT-15]). */
export interface PhraseDay {
  today: string;
  weekStart: number;
}

/** [CMD-21] A date's phrase as its picker reads it: a day (with the time typed beside it), a time alone, or null to clear. */
function readPhrase(field: DateField, phrase: string, day: PhraseDay): TypedDate | null | string {
  const typed = parseDateTimeInput(phrase, day.today, day.weekStart);
  return typed === undefined ? `“${phrase}” isn’t a date for ${field}.` : typed;
}

/** [AGENT-10] A new task's date: the day the phrase names, its time with it; or why it can't be one. */
export function newTaskDate(field: DateField, phrase: string, day: PhraseDay): Record<string, string> | string {
  const typed = readPhrase(field, phrase, day);
  if (typeof typed === 'string') return typed;
  if (typed === null) return `“${phrase}” isn’t a date for ${field}.`;
  if (!typed.dated) return `“${phrase}” names no day for ${field}: give one with the time, as “today ${phrase}”.`;
  return { [field]: typed.date, ...(typed.time === null ? {} : { [DATE_GROUPS[field].time]: typed.time }) };
}

/**
 * [AGENT-23] [DATA-46] [DATA-47] A date edited by a phrase, as its picker sends it: a day alone (the task keeps its time),
 * a time alone (it keeps its day; today's for one without), both, or the date cleared (`null`, or a phrase that clears).
 */
export function dateEdit(
  field: DateField,
  phrase: string | null,
  day: PhraseDay,
): Record<string, string | null> | string {
  const typed = phrase === null ? null : readPhrase(field, phrase, day);
  if (typeof typed === 'string') return typed;
  const time = DATE_GROUPS[field].time;
  if (typed === null) return { [field]: null };
  if (!typed.dated) return { [time]: typed.time };
  return { [field]: typed.date, ...(typed.time === null ? {} : { [time]: typed.time }) };
}

/** A select's option by its label (or id), as its editor reads one; undefined when the property has none such. */
const optionOf = (options: Parameters<typeof parseValue>[0]['options'], v: string) =>
  parseValue({ type: 'select', options: options ?? [] }, v) as string | undefined;

/** [AGENT-10] [PROP-20] A property's value as its editor reads it: a select by its option's label, each of a list alike. */
export function readValue(schema: Schema, key: string, value: string | readonly string[], zone: string): unknown {
  const p = propertyByKey(schema, key, { flagged: false });
  if (typeof value !== 'string') {
    const ids = value.map((v) => optionOf(p.options, v));
    return p.type === 'multi_select' && ids.every((id) => id !== undefined) ? ids : undefined;
  }
  return parseValue(p, value, zone);
}

/**
 * [AGENT-16] [AGENT-23] A property's value as `update_task` sets it: a value as its editor reads it, `null` to clear, or a
 * multi-select's options added and removed by label. Undefined when it can't be read; a multi-select given one value goes
 * to the update as given, which refuses it naming the delta form.
 */
export function readValueEdit(schema: Schema, key: string, value: string | null | ListDelta, zone: string): unknown {
  if (value === null) return null;
  const p = propertyByKey(schema, key, { flagged: false });
  if (p.type === 'multi_select' && typeof value === 'string') return value;
  if (typeof value === 'string') return parseValue(p, value, zone);
  if (p.type !== 'multi_select') return undefined;
  const ids = (list: readonly string[] | undefined) => list?.map((v) => optionOf(p.options, v));
  const [add, remove] = [ids(value.add), ids(value.remove)];
  if ([...(add ?? []), ...(remove ?? [])].some((id) => id === undefined)) return undefined;
  return { ...(add ? { add } : {}), ...(remove ? { remove } : {}) };
}

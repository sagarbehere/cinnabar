// [DATA-51] [DATA-53] A task's repeat as stored (ADR 200 decision 19): `recurrence`, a whole JSON value, and
// `repeat_done`, read tolerantly, as every stored value is (§4 rule 3): what doesn't read is "can't be read" or 0.
import { isRecord, type DateField } from '@cinnabar/filter';
import { parsedJson } from './json';
import { readRule, type RepeatRule } from './repeat-rule';

/** What the next occurrence counts from (ADR 200 decision 23): the schedule, or the day of completing (`after done`). */
export type RepeatFrom = 'schedule' | 'completion';
/** The date that repeats (ADR 200 decision 22). */
export type RepeatAnchor = 'do' | 'due' | 'deadline';

/** [DATA-53] The task's own date each anchor names. */
export const ANCHOR_FIELD: Readonly<Record<RepeatAnchor, DateField>> = { do: 'do_date', due: 'due_date', deadline: 'deadline' };
const FROMS: readonly RepeatFrom[] = ['schedule', 'completion'];
const isAnchor = (v: unknown): v is RepeatAnchor => typeof v === 'string' && Object.hasOwn(ANCHOR_FIELD, v);

/** [DATA-51] A repeat that reads: its rule, what it counts from, and the date it repeats. */
export interface StoredRepeat {
  rule: RepeatRule;
  from: RepeatFrom;
  anchor: RepeatAnchor;
}

/** [DATA-51] A stored `recurrence`: none (null), a repeat that reads, or one that can't be read, which nothing acts on. */
export function readRecurrence(stored: unknown): StoredRepeat | null | 'unreadable' {
  if (stored === null || stored === undefined) return null;
  const value = typeof stored === 'string' ? parsedJson(stored)?.value : stored;
  if (!isRecord(value) || value.v !== 1) return 'unreadable';
  const rule = readRule(value.rule);
  const from = FROMS.find((f) => f === value.from);
  return rule && from && isAnchor(value.anchor) ? { rule, from, anchor: value.anchor } : 'unreadable';
}

/** [DATA-51] The occurrences a series has completed or skipped, as stored: 0 unless an integer of 0 or more. */
export const repeatDoneOf = (stored: unknown): number => (typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0 ? stored : 0);

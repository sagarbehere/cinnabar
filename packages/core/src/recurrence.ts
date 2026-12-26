// [DATA-51] [DATA-53] A task's repeat as stored (ADR 200 decision 19): `recurrence`, a whole JSON value, and
// `repeat_done`, read tolerantly, as every stored value is (§4 rule 3): what doesn't read is "can't be read" or 0.
import {
  DATE_FIELD_OF_WORD,
  isDateWord,
  isRecord,
  type DateField,
  type DateWord,
  type IsoDate,
} from '@cinnabar/filter';
import { parsedJson } from './json';
import { readRule, writeRule, type RepeatRule } from './repeat-rule';
import { statusOf } from './status';

/** What the next occurrence counts from (ADR 200 decision 23): the schedule, or the day of completing (`after done`). */
export type RepeatFrom = 'schedule' | 'completion';
/** The date that repeats (ADR 200 decision 22): a date's word, as the catalogue names it (R-460). */
export type RepeatAnchor = DateWord;

/** [DATA-53] The task's own date each anchor names. */
export const ANCHOR_FIELD: Readonly<Record<RepeatAnchor, DateField>> = DATE_FIELD_OF_WORD;
/** [DATA-51] What a repeat may count from, as stored. */
export const REPEAT_FROMS: readonly RepeatFrom[] = ['schedule', 'completion'];
const isAnchor = isDateWord;

/** [DATA-51] A repeat that reads: its rule, what it counts from, and the date it repeats. */
export interface StoredRepeat {
  rule: RepeatRule;
  from: RepeatFrom;
  anchor: RepeatAnchor;
}

/** [DATA-51] [FILT-24] Whether a repeat is stored, one that reads or one that can't be read (R-426): what `repeats` says, and what *Remove repeat* removes. */
export const hasRepeat = (stored: unknown): boolean => stored !== null && stored !== undefined;

/** [CMD-60] Whether a row edit of `task` reads a typed repeat: not a done task's, as *Repeat…* isn't offered there ([CMD-58]; R-432); its write and the row editor ask this. */
export const rowEditTakesRepeat = (task: { status?: unknown }): boolean => statusOf(task.status) !== 'done';

/**
 * [UI-104] D140: the repeat of a stored task that still repeats as a toast says it, or null: open (a done one has ended, or
 * repeats only once reopened) and its repeat read (nothing acts on one that can't be read, [DATA-51]). Deleting it "no
 * longer repeats"; reopening its occurrence "still repeats", on its anchor's date.
 */
export function stillRepeats(row: { status?: unknown; recurrence?: unknown }): StoredRepeat | null {
  const repeat = readRecurrence(row.recurrence);
  return statusOf(row.status) === 'open' && repeat !== null && repeat !== 'unreadable' ? repeat : null;
}

/** [DATA-51] A stored `recurrence`: none (null), a repeat that reads, or one that can't be read, which nothing acts on. */
export function readRecurrence(stored: unknown): StoredRepeat | null | 'unreadable' {
  if (stored === null || stored === undefined) return null;
  const value = typeof stored === 'string' ? parsedJson(stored)?.value : stored;
  if (!isRecord(value) || value.v !== 1) return 'unreadable';
  const rule = readRule(value.rule);
  const from = REPEAT_FROMS.find((f) => f === value.from);
  return rule && from && isAnchor(value.anchor) ? { rule, from, anchor: value.anchor } : 'unreadable';
}

/** [DATA-58] [DATA-61] A series moved on, by a completion or a skip: its next date and the occurrences passed over (ADR 204 decision 8, B-132). */
export interface SeriesMove {
  next: IsoDate;
  skipped: number;
}

/** [DATA-61] A repeat removed: the rule and the count, together (`docs/architecture.md` §4 rule 6). */
export const NO_REPEAT = { recurrence: null, repeat_done: null } as const;

/** [DATA-51] A repeat as `recurrence` stores it, the one writer of the whole value (ADR 200 decision 19; set by [DATA-53]). */
export const storedRecurrence = (repeat: StoredRepeat): string =>
  recurrenceText(writeRule(repeat.rule), repeat.from, repeat.anchor);

/** [DATA-51] The stored shape of `recurrence` around a rule's text, read or not (a test writes what another device might, R-419). */
export const recurrenceText = (rule: string, from: string, anchor: string): string =>
  JSON.stringify({ v: 1, rule, from, anchor });

/** [DATA-51] Whether a stored count reads: an integer from 0 to the largest safe one (tasks_v reads it so too, R-410). */
const isCount = (stored: unknown): stored is number =>
  typeof stored === 'number' && Number.isSafeInteger(stored) && stored >= 0;

/**
 * ADR 250 decision 11: whether a stored repeat is wholly of a form this version reads: none, or one `readRecurrence` reads
 * with no key beyond `storedRecurrence`'s (which rebuilds the value without any other, so a rewrite would lose it).
 */
export function knownRecurrence(stored: unknown): boolean {
  if (stored === null || stored === undefined) return true;
  const value = typeof stored === 'string' ? parsedJson(stored)?.value : stored;
  return (
    readRecurrence(stored) !== 'unreadable' &&
    isRecord(value) &&
    Object.keys(value).every((k) => ['v', 'rule', 'from', 'anchor'].includes(k))
  );
}

/** ADR 250 decision 11: whether a stored count of repeats reads: absent, or a count. */
export const knownRepeatDone = (stored: unknown): boolean => stored === null || isCount(stored);

/** [DATA-51] The occurrences a series has completed or skipped, as stored: 0 unless it reads. */
export const repeatDoneOf = (stored: unknown): number => (isCount(stored) ? stored : 0);

/**
 * [EXP-11] ADR 200 decision 33: what an import refuses of a task's repeat, as its readers read it: a repeat that can't be
 * read ([DATA-51], [DATA-52]), and a count that isn't an integer of 0 or more.
 */
export function repeatProblems(row: { recurrence?: unknown; repeat_done?: unknown }): string[] {
  const out: string[] = [];
  if (readRecurrence(row.recurrence ?? null) === 'unreadable') out.push('Its repeat can’t be read.');
  if (row.repeat_done != null && !isCount(row.repeat_done))
    out.push('Its count of repeats isn’t a whole number of 0 or more.');
  return out;
}

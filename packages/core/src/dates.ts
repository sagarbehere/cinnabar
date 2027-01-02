// [CMD-14] [CMD-21] Natural-language dates ("tmrw", "next fri", "oct 5"), for the date pickers and
// quick entry ([CMD-39]).
import {
  addDays,
  dateParts,
  isIsoDate,
  isoDate,
  namedWeekday,
  startOfNextWeek,
  startOfWeek,
  weekday,
  weekdayNamed,
} from '@cinnabar/filter';
import { casual } from 'chrono-node';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate()); // chrono's local date, its parts as read (R-408)

/**
 * Parses what the user typed into a floating local date, relative to `today` (YYYY-MM-DD, the
 * device's local date) and the week-start setting ([DATA-27], 1 = Monday … 7 = Sunday). Returns
 * null to clear ("none", "clear", empty), undefined if not a date.
 */
export function parseDateInput(text: string, today: string, weekStart: number): string | null | undefined {
  const typed = parseDateTimeInput(text, today, weekStart);
  return typed === null || typed === undefined ? typed : typed.date; // [CMD-21] a time typed is read as the picker reads it, then dropped
}

/** [CMD-21] A date with the time of day typed with it (`HH:MM`), or none (ADR 200 decision 9). */
export interface TypedDate {
  date: string;
  time: string | null;
  /** Whether the text named a day; a time typed alone (`5pm`) didn't, and `date` is then today ([DATA-47]). */
  dated: boolean;
}

/**
 * [CMD-21] What a date's picker reads (a built-in date's or a date property's): the date, with the time typed beside it (`fri 5pm`, `17:00`; a time alone is
 * `dated: false`, its date today's, for a picker to send the time alone, [DATA-47]); null to clear, undefined if not a date. A time needs am/pm or a colon (`at 4` is no date, Q-H).
 */
export function parseDateTimeInput(text: string, today: string, weekStart: number): TypedDate | null | undefined {
  const t = text.trim().toLowerCase();
  if (CLEARS.has(t)) return null;
  const r = readDate(t, today, weekStart);
  if (!r || (r.time !== null && !r.timeWritten)) return undefined;
  return { date: r.date, time: r.time, dated: r.dated };
}

const CLEARS = new Set(['', 'none', 'clear', 'no date']);

/** [CMD-21] [DATA-47] A typed date that is a time alone (`5pm`): it names no day, so each task keeps its own date. */
export const isTimeAlone = (typed: TypedDate): typed is TypedDate & { time: string } =>
  !typed.dated && typed.time !== null;

/**
 * [CMD-57] What the date picker's time box reads: a time alone as the line reads one ([CMD-21]), or a bare hour (`9` → 09:00,
 * which the line refuses, Q-H); null when it is empty; undefined when it isn't a time (a day named in it is the line's).
 */
export function parseTimeBox(text: string, today: string, weekStart: number): string | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  const typed = parseDateTimeInput(/^\d{1,2}$/.test(t) ? `${t}:00` : t, today, weekStart);
  return typed && isTimeAlone(typed) ? typed.time : undefined;
}

/** [CMD-57] What the time box says while its text isn't a time and a pick waits. */
export const TIME_BOX_PROBLEM = 'Not a time: try 9, 17:30 or 5pm';

/** [CMD-57] The time box against its reading when the picker opened: not a time; unchanged (nothing to send, Q-N); or a time or none to send. */
export type TimeBoxEdit = { reads: false } | { reads: true; time?: string | null };

/** [CMD-57] The box's edit: `opened` is the text it opened with, so a time shown as `5:00 pm` for 17:00 reads as unchanged. */
export function timeBoxEdit(text: string, opened: string, today: string, weekStart: number): TimeBoxEdit {
  const now = parseTimeBox(text, today, weekStart);
  if (now === undefined) return { reads: false };
  return now === parseTimeBox(opened, today, weekStart) ? { reads: true } : { reads: true, time: now };
}

/**
 * [CMD-57] What a date picker sends that its time box acts on (R-452: decided here, not in ui): a date, with a time or none
 * only when typed or changed in the box (Q-N); a time alone, or *No time* ([CMD-21] [DATA-47]: each task keeps its own
 * date); a clear. A picker's own pick type embeds it.
 */
export type DatePick =
  { kind: 'date'; date: string; time?: string | null } | { kind: 'time'; time: string | null } | { kind: 'clear' };
type DateOnly = { kind: 'date'; date: string; time?: string | null };
const isDateOnly = (p: { kind: string }): p is DateOnly => p.kind === 'date';

/** [CMD-57] A date pick with the time box's time: only when the box changed, and only where the pick has no time of its own (`fri 5pm` keeps 17:00). */
export function withTimeBox<P extends { kind: string }>(pick: P, edit: TimeBoxEdit): P {
  if (!isDateOnly(pick) || pick.time !== undefined || !edit.reads || edit.time === undefined) return pick;
  return { ...pick, time: edit.time };
}

/** [CMD-57] A date picked waits while the time box doesn't read, so what was typed there isn't dropped unsaid (a pick with its own time, or a clear, doesn't). */
export const waitsForBox = (pick: DatePick | { kind: string }, edit: TimeBoxEdit): boolean =>
  isDateOnly(pick) && pick.time === undefined && !edit.reads;

/**
 * [CMD-57] Enter in the time box, or *No time* (an edit of `time: null`), on what the line typed (its top pick, or none): a date
 * or a time alone with the box's time when it changed, else the line's own; a clear as typed; with nothing typed, the time alone
 * (each task keeps its own date, [DATA-47]). Null when there is nothing to send (the box doesn't read, or nothing typed or
 * changed). Another kind of pick on the line counts as nothing typed.
 */
export function timeBoxPick<P extends { kind: string }>(
  line: P | DatePick | null,
  edit: TimeBoxEdit,
): P | DatePick | null {
  if (!edit.reads) return null;
  const time = edit.time;
  if (line?.kind === 'clear') return line;
  if (line && isDateOnly(line)) return time === undefined ? line : { kind: 'date', date: line.date, time };
  if (line?.kind === 'time') return time === undefined ? line : { kind: 'time', time };
  return time === undefined ? null : { kind: 'time', time };
}

/** [CMD-57] D110, review F2 of 99a015a: the zone the box names, only while it reads as it opened (a time typed is this device's). */
export const timeBoxZone = (edit: TimeBoxEdit, zone: string | undefined): string | null =>
  edit.reads && edit.time === undefined ? (zone ?? null) : null;

/**
 * [CMD-38] [CMD-39] Quick entry's reading of a built-in date: a phrase that names a day, with a time written beside it or none
 * (`fri 5pm`, `tomorrow`); a time alone (`5pm`) or a bare hour (`fri at 4`) isn't one.
 */
export function parseDateTimePhrase(text: string, today: string, weekStart: number): TypedDate | undefined {
  const r = readDate(text.trim().toLowerCase(), today, weekStart);
  if (!r || (r.time !== null && (!r.timeWritten || !r.dated))) return undefined;
  return { date: r.date, time: r.time, dated: true };
}

/**
 * [CMD-38] Quick entry's reading of a date phrase at the start of the text (ADR 268): as `parseDateTimePhrase`, but only one
 * that names a day, so no day is made up for words of a title: not a month alone ("May rent"), a part of the day ("Morning
 * run"), a length of time ("3 days of meals"), a period ("this month invoices") or a fraction ("1/2 cup sugar").
 */
export function parseOpeningDate(text: string, today: string, weekStart: number): TypedDate | undefined {
  const t = text.trim().toLowerCase();
  if (UNIT.test(t) && !COUNTED.test(t)) return undefined;
  const r = readDate(t, today, weekStart);
  if (!r || r.spansDays || (FRACTION.test(t) && !onItsWeekday(t, r.date))) return undefined;
  return (r.dated || PART_OF_TODAY.test(t)) && !r.monthOnly ? parseDateTimePhrase(t, today, weekStart) : undefined;
}

/** [CMD-38] Whether a phrase spans days ("monday - friday", "oct 5 to oct 9"): at the start of the text, all of it is the title's. */
export const spansDays = (text: string, today: string, weekStart: number): boolean =>
  readDate(text.trim().toLowerCase(), today, weekStart)?.spansDays ?? false;

/** [CMD-38] A day and month as `3/4`, which a title's fraction looks like; with its year, or the weekday it falls on (`mon 10/12`), it is a date. */
const FRACTION = /(?:^|\s)\d{1,2}\/\d{1,2}(?=\s|$)/;

/** Whether `t` names the weekday `date` falls on. */
const onItsWeekday = (t: string, date: string) => t.split(/\s+/).some((w) => weekdayNamed(w) === weekday(date));

/** [CMD-38] A part of today, which chrono reads as no day of its own; `morning` alone isn't one ("Morning run"). */
const PART_OF_TODAY = /^this (?:morning|afternoon|evening)$/;

/** [CMD-38] A unit of days or longer, short forms too (`3 days`, `3d`, `2 yr`, `this month`), or a bare `weekend`. */
const UNIT =
  /(?:^|[\s\d])(?:d|days?|w|wks?|weeks?|fortnights?|mos?|months?|qtrs?|quarters?|y|yrs?|years?)(?=\s|$)|^weekend\b/;
/** [CMD-38] The phrases with a unit that do say when: `in 3 days`, `next week`, `next month`, `day after tomorrow`, `2 weeks from now`. */
const COUNTED = /\b(?:in|within|next week|next month|day after tomorrow|from now)\b/;

/** [CMD-39] Whether a phrase ends in a filler word, which the title keeps when words follow it ("Friday at Bob's"). */
export const endsInFiller = (phrase: string): boolean => FILLER.has(phrase.split(' ').at(-1) ?? '');

/** A date as read; `time` its time of day when one was read, `timeWritten` whether it was written with am/pm or a colon. */
interface ReadDate {
  date: string;
  time: string | null;
  timeWritten: boolean;
  /** Whether the phrase names a day, not only a time. */
  dated: boolean;
  /** Whether it names a month (a year with it or none) and no day in it, so its day is chrono's own (`may`). */
  monthOnly: boolean;
  /** Whether it ends on a later day than it starts (`mon - fri`), only its first being read. */
  spansDays: boolean;
}

function readDate(t: string, today: string, weekStart: number): ReadDate | undefined {
  if (t === '') return undefined;
  if (isIsoDate(t as unknown))
    return { date: t, time: null, timeWritten: false, dated: true, monthOnly: false, spansDays: false }; // as unknown: so a failed check doesn't narrow `t` to never
  const { y, m, day: d } = dateParts(today);
  // [CMD-21] chrono reads "day after tomorrow" as just "tomorrow" unless it starts with "the".
  const input = t.replace(/^day (after tomorrow|before yesterday)\b/, 'the day $1');
  // [CMD-21] Next matching date, unless the input points back in time.
  const results = casual.parse(input, new Date(y, m - 1, d, 12, 0), { forwardDate: !PAST.test(input) });
  if (results.length !== 1) return undefined;
  const [r] = results as [(typeof results)[number]];
  // [CMD-21] All or nothing: every word chrono didn't read must be a filler word.
  const rest = `${input.slice(0, r.index)} ${input.slice(r.index + r.text.length)}`;
  if (rest.split(/[\s,.]+/).some((w) => w && !FILLER.has(w))) return undefined;
  const week = weekDate(r, today, weekStart);
  return {
    date: week ?? dayRead(r, today),
    ...timeOf(r),
    dated: week !== undefined || DAY_PARTS.some((p) => r.start.isCertain(p)),
    monthOnly: namesMonthOnly(r),
    spansDays: endsOnLaterDay(r),
  };
}

type Parsed = ReturnType<typeof casual.parse>[number];

/** Whether it ends on a later day; a span of hours past midnight (`fri 10pm - 2am`) is its first day's. */
function endsOnLaterDay({ start, end }: Parsed): boolean {
  if (!end || iso(end.date()) === iso(start.date())) return false;
  const hours = (end.date().getTime() - start.date().getTime()) / 3_600_000;
  return !(start.isCertain('hour') && end.isCertain('hour') && hours < 24);
}

/** A month by its name, with no day; "next month" is counted from today, so its day is today's. */
const namesMonthOnly = (r: Parsed): boolean =>
  r.start.isCertain('month') && !r.start.isCertain('day') && !r.start.isCertain('weekday') && !/\bmonth\b/.test(r.text);

/** [CMD-21] The date read; a time read alone (`9am`) is today's, where chrono would take the next 9 am. */
const dayRead = (r: Parsed, today: string): string =>
  DAY_PARTS.some((p) => r.start.isCertain(p)) ? iso(r.start.date()) : today;
const DAY_PARTS = ['day', 'weekday', 'month', 'year'] as const;

/** [CMD-21] The time of day read, from chrono's parsed hour and minute, never its local `Date` (ADR 200 decision 9). */
function timeOf(r: Parsed): Pick<ReadDate, 'time' | 'timeWritten'> {
  if (!r.start.isCertain('hour')) return { time: null, timeWritten: false };
  const time = `${pad(r.start.get('hour') ?? 0)}:${pad(r.start.get('minute') ?? 0)}`;
  return { time, timeWritten: TIME_WRITTEN.test(r.text) };
}
/** [CMD-21] Q-H: a time is written with am/pm or a colon (`5pm`, `5:30 pm`, `17:00`), or as noon; never a bare hour (`at 4`), nor "midnight", whose day is ambiguous (D106). */
const TIME_WRITTEN = /\d(:\d{2}|\s*[ap]\.?m\b)|\bnoon\b/;

/**
 * [CMD-21] "next week" and "last week" (a time may follow) start on the week start, as the filter's `next week` does (ADR
 * 072); [FILT-26] "next fri" and "last fri" are the filter's own reading of them (`namedWeekday`: that day in next week by
 * the week start; the last one before today), so the same words name the same day in both places (ADR 221 decision 3).
 */
function weekDate(r: Parsed, today: string, weekStart: number): string | undefined {
  const which = /^(next|last) /.exec(r.text)?.[1];
  if (!which) return undefined;
  if (/^(next|last) week\b/.test(r.text))
    return which === 'next' ? startOfNextWeek(today, weekStart) : addDays(startOfWeek(today, weekStart), -7);
  // review F1 of a1852af: the day chrono read, whatever its spelling (`thurs`), so none falls back to chrono's own reading
  const weekdayRead = r.start.isCertain('weekday') && !r.start.isCertain('day') ? r.start.get('weekday') : null;
  if (weekdayRead === null || weekdayRead === undefined) return undefined;
  const day = weekdayRead === 0 ? 7 : weekdayRead; // chrono counts from Sunday = 0; the app from Monday = 1
  return namedWeekday(today, day, which === 'next' ? 'next_week' : 'last', weekStart);
}

const PAST = /\b(last|ago|previous|past)\b/;
const FILLER = new Set(['on', 'by', 'at', 'due']);

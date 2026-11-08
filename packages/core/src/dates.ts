// [CMD-14] [CMD-21] Natural-language dates ("tmrw", "next fri", "oct 5"), for the date pickers and
// quick entry ([CMD-39]).
import { addDays, isIsoDate, startOfNextWeek, startOfWeek } from '@cinnabar/filter';
import { casual } from 'chrono-node';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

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
 * [CMD-21] What a built-in date's picker reads: the date, with the time typed beside it (`fri 5pm`, `17:00`; a time alone is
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

/**
 * [CMD-21] [CMD-38] R-389: whether text is a time alone, written as the picker's line reads one (am/pm, with or without
 * dots, a colon, noon; never a bare hour or "midnight"). Quick entry asks this, so the two readers can't disagree.
 */
export function isWrittenTime(text: string, today: string, weekStart: number): boolean {
  const typed = parseDateTimeInput(text, today, weekStart);
  return !!typed && !typed.dated && typed.time !== null;
}

/**
 * [CMD-57] What the date picker's time box reads: a time alone as the line reads one ([CMD-21]), or a bare hour (`9` → 09:00,
 * which the line refuses, Q-H); null when it is empty; undefined when it isn't a time (a day named in it is the line's).
 */
export function parseTimeBox(text: string, today: string, weekStart: number): string | null | undefined {
  const t = text.trim();
  if (t === '') return null;
  const typed = parseDateTimeInput(/^\d{1,2}$/.test(t) ? `${t}:00` : t, today, weekStart);
  return typed && !typed.dated && typed.time !== null ? typed.time : undefined;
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
 * [CMD-38] [CMD-39] Quick entry's reading of a built-in date: a phrase that names a day, with a time written beside it or none
 * (`fri 5pm`, `tomorrow`); a time alone (`5pm`) or a bare hour (`fri at 4`) isn't one.
 */
export function parseDateTimePhrase(text: string, today: string, weekStart: number): TypedDate | undefined {
  const r = readDate(text.trim().toLowerCase(), today, weekStart);
  if (!r || (r.time !== null && (!r.timeWritten || !r.dated))) return undefined;
  return { date: r.date, time: r.time, dated: true };
}

/**
 * [CMD-39] A date phrase with no time in it, or undefined: "tomorrow" is a date, "tomorrow 5pm"
 * isn't (a date property's value in quick entry, until date properties have times).
 */
export function parseDatePhrase(text: string, today: string, weekStart: number): string | undefined {
  const r = readDate(text.trim().toLowerCase(), today, weekStart);
  return r && r.time === null ? r.date : undefined;
}

/** A date as read; `time` its time of day when one was read, `timeWritten` whether it was written with am/pm or a colon. */
interface ReadDate {
  date: string;
  time: string | null;
  timeWritten: boolean;
  /** Whether the phrase names a day, not only a time. */
  dated: boolean;
}

function readDate(t: string, today: string, weekStart: number): ReadDate | undefined {
  if (t === '') return undefined;
  if (isIsoDate(t as unknown)) return { date: t, time: null, timeWritten: false, dated: true }; // as unknown: so a failed check doesn't narrow `t` to never
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  // [CMD-21] chrono reads "day after tomorrow" as just "tomorrow" unless it starts with "the".
  const input = t.replace(/^day (after tomorrow|before yesterday)\b/, 'the day $1');
  // [CMD-21] Next matching date, unless the input points back in time.
  const results = casual.parse(input, new Date(y, m - 1, d, 12, 0), { forwardDate: !PAST.test(input) });
  if (results.length !== 1) return undefined;
  const [r] = results as [(typeof results)[number]];
  // [CMD-21] All or nothing: every word chrono didn't read must be a filler word.
  const rest = `${input.slice(0, r.index)} ${input.slice(r.index + r.text.length)}`;
  if (rest.split(/[\s,.]+/).some((w) => w && !FILLER.has(w))) return undefined;
  const week = weekDate(r.text, today, weekStart);
  return { date: week ?? dayRead(r, today), ...timeOf(r), dated: week !== undefined || DAY_PARTS.some((p) => r.start.isCertain(p)) };
}

type Parsed = ReturnType<typeof casual.parse>[number];

/** [CMD-21] The date read; a time read alone (`9am`) is today's, where chrono would take the next 9 am. */
const dayRead = (r: Parsed, today: string): string => (DAY_PARTS.some((p) => r.start.isCertain(p)) ? iso(r.start.date()) : today);
const DAY_PARTS = ['day', 'weekday', 'month', 'year'] as const;

/** [CMD-21] The time of day read, from chrono's parsed hour and minute, never its local `Date` (ADR 200 decision 9). */
function timeOf(r: Parsed): Pick<ReadDate, 'time' | 'timeWritten'> {
  if (!r.start.isCertain('hour')) return { time: null, timeWritten: false };
  const time = `${pad(r.start.get('hour') ?? 0)}:${pad(r.start.get('minute') ?? 0)}`;
  return { time, timeWritten: TIME_WRITTEN.test(r.text) };
}
/** [CMD-21] Q-H: a time is written with am/pm or a colon (`5pm`, `5:30 pm`, `17:00`), or as noon; never a bare hour (`at 4`), nor "midnight", whose day is ambiguous (D106). */
const TIME_WRITTEN = /\d(:\d{2}|\s*[ap]\.?m\b)|\bnoon\b/;

/** [CMD-21] "next week" and "last week" (a time may follow) start on the week start, as the filter's `next_week` does (ADR 072). */
function weekDate(read: string, today: string, weekStart: number): string | undefined {
  const which = /^(next|last) week\b/.exec(read)?.[1];
  if (!which) return undefined;
  return which === 'next' ? startOfNextWeek(today, weekStart) : addDays(startOfWeek(today, weekStart), -7);
}

const PAST = /\b(last|ago|previous|past)\b/;
const FILLER = new Set(['on', 'by', 'at', 'due']);

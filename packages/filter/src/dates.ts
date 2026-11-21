// Relative dates are resolved against a caller-supplied local "today" ([DATA-03], [FILT-02], [FILT-09]).
import type { DayRange, RelDate } from './ast';

export type IsoDate = string; // YYYY-MM-DD, a floating local date

export interface TimeContext {
  /** Today in the device's local timezone. */
  today: IsoDate;
  /** [DATA-27] 1 = Monday … 7 = Sunday: the setting, else `DEFAULT_WEEK_START`, chosen by the caller (ADR 073). */
  weekStart: number;
  /** The instant (ISO 8601 UTC) at which a date starts, from the caller's clock (ADR 073): filter never reads the host's zone. */
  dayStart: (date: IsoDate) => string;
  /** [FILT-09] [FILT-22] The clock's instant when the filter runs, as epoch ms; filters read it truncated to the minute (`nowInstant`). */
  now: number;
  /** [FILT-22] The date and time of day an instant shows in the clock's zone, `YYYY-MM-DD HH:MM`: how a floating do time is compared. */
  localDateTime: (instant: string) => string;
}

/** [DATA-27] The week start when the setting was never set: Monday. */
export const DEFAULT_WEEK_START = 1;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isIsoDate = (s: unknown): s is IsoDate => {
  if (typeof s !== 'string') return false;
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toISOString().slice(0, 10) === s;
};

// Date arithmetic on floating dates uses UTC internally so no timezone can shift a day.
const toUtc = (d: IsoDate) => {
  const m = DATE_RE.exec(d);
  if (!m) throw new Error(`invalid date ${d}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};
const fromUtc = (d: Date): IsoDate => d.toISOString().slice(0, 10);

/** A minute, in milliseconds: minutes are whole in every zone. */
export const MINUTE_MS = 60_000;

/**
 * [FILT-09] [UI-100] The start of the minute an instant (epoch ms) falls in: 09:30:40 → 09:30. The one rule of "now, to
 * the minute" (ADR 200 decision 11): a filter's now, and core's minute for chips, the reactive minute and the planner.
 */
export const minuteStart = (ms: number): number => Math.floor(ms / MINUTE_MS) * MINUTE_MS;

/** [FILT-22] [DATA-50] An instant (epoch ms) in the stored form: `2026-11-09T16:00:00.000Z`. */
export const instantOf = (ms: number): string => new Date(ms).toISOString();

/** [FILT-23] D120: a date and time of day on the clock (`YYYY-MM-DD HH:MM`) moved by `minutes` of the clock, no zone in it. */
export function addClockMinutes(local: string, minutes: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(local);
  if (!m) throw new Error(`invalid local time ${local}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]) + minutes);
  return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
}

/** A date's year, month (1 to 12) and day, as numbers (R-408: read here, nowhere else). */
interface DateParts {
  y: number;
  m: number;
  day: number;
}
export function dateParts(d: IsoDate): DateParts {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  return { y, m, day };
}
/** The date of year `y`, month `m` (1 to 12), day `day`. */
export const isoDate = (y: number, m: number, day: number): IsoDate =>
  `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

/** "3 Mar": a day and month as the app shows them ([UI-05]; a yearly repeat's day, [CMD-59]). */
export const dayMonthText = (m: number, day: number): string => `${day} ${SHORT_MONTH_NAMES[m - 1] as string}`;
/** "3 Oct", or "3 Oct 2027" with its year: the app's short date (`formatShortDate`; a repeat's end, [CMD-59], R-408). */
export function shortDateText(d: IsoDate, withYear: boolean): string {
  const { y, m, day } = dateParts(d);
  return withYear ? `${dayMonthText(m, day)} ${y}` : dayMonthText(m, day);
}

/** [DATA-17] The days from `a` to `b` (negative when `b` is earlier). */
export const daysBetween = (a: IsoDate, b: IsoDate): number =>
  Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);

/** [DATA-54] How many days month `m` (1 to 12) of year `y` has. */
export const monthLength = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();

export const addDays = (d: IsoDate, n: number): IsoDate => {
  const x = toUtc(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fromUtc(x);
};

/** [DATA-27] The days of the week, Monday first (1 = Monday, as the week-start setting counts). */
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** The months of the year, January first (shown in dates, and read and written in repeat phrases, [CMD-59]). */
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** "Mon", "Jan": the short names, as dates are shown and repeat phrases write them ([CMD-59]). */
export const SHORT_WEEKDAY_NAMES = WEEKDAY_NAMES.map((n) => n.slice(0, 3));
export const SHORT_MONTH_NAMES = MONTH_NAMES.map((n) => n.slice(0, 3));

/** [CMD-59] A typed name, short or whole, in any case, as its number in `names` from 1 (`fri` → 5 of the weekdays), or undefined. */
function numberOfName(word: string, names: readonly string[]): number | undefined {
  const w = word.toLowerCase();
  const i = names.findIndex((n) => n.toLowerCase() === w || n.slice(0, 3).toLowerCase() === w);
  return i === -1 ? undefined : i + 1;
}
/** [CMD-59] A weekday named short or whole (`mon`, `Monday`): 1 = Monday … 7 = Sunday. */
export const weekdayNamed = (word: string): number | undefined => numberOfName(word, WEEKDAY_NAMES);
/** [CMD-59] A month named short or whole (`mar`, `March`): 1 to 12. */
export const monthNamed = (word: string): number | undefined => numberOfName(word, MONTH_NAMES);

/** ISO weekday, 1 = Monday … 7 = Sunday. */
export const weekday = (d: IsoDate): number => ((toUtc(d).getUTCDay() + 6) % 7) + 1;

/** "Sat": a date's weekday, short (shown, and typed: quick entry reads it). */
export const shortWeekday = (d: IsoDate): string => SHORT_WEEKDAY_NAMES[weekday(d) - 1] as string;

/** Whether `date` is in another year than `today`, so its text names the year. */
const otherYear = (date: IsoDate, today: IsoDate): boolean => dateParts(date).y !== dateParts(today).y;
/** "3 Oct", with the year when it isn't today's. */
export const formatShortDate = (date: IsoDate, today: IsoDate): string => shortDateText(date, otherYear(date, today));
/** "Sat 3 Oct", with the year when it isn't today's: the day a date is shown as, here so the app, ui and the agent share it (R-469). */
export const formatDayDate = (date: IsoDate, today: IsoDate): string =>
  `${shortWeekday(date)} ${formatShortDate(date, today)}`;

export const startOfWeek = (d: IsoDate, weekStart: number): IsoDate => addDays(d, -((weekday(d) - weekStart + 7) % 7));
export const endOfWeek = (d: IsoDate, weekStart: number): IsoDate => addDays(startOfWeek(d, weekStart), 6);
/** [CMD-21] [CMD-43] What "next week" means everywhere: the first day of next week by the week start (ADR 072). */
export const startOfNextWeek = (d: IsoDate, weekStart: number): IsoDate => addDays(startOfWeek(d, weekStart), 7);
const startOfMonth = (d: IsoDate): IsoDate => `${d.slice(0, 8)}01`;
const endOfMonth = (d: IsoDate): IsoDate => {
  const x = toUtc(startOfMonth(d));
  x.setUTCMonth(x.getUTCMonth() + 1);
  x.setUTCDate(0);
  return fromUtc(x);
};

export function resolveRelDate(rel: RelDate, ctx: Pick<TimeContext, 'today' | 'weekStart'>): IsoDate {
  const { today, weekStart } = ctx;
  if (typeof rel === 'object') return addDays(today, rel.offsetDays);
  switch (rel) {
    case 'today':
      return today;
    case 'tomorrow':
      return addDays(today, 1);
    case 'yesterday':
      return addDays(today, -1);
    case 'start_of_week':
      return startOfWeek(today, weekStart);
    case 'end_of_week':
      return endOfWeek(today, weekStart);
    case 'start_of_month':
      return startOfMonth(today);
    case 'end_of_month':
      return endOfMonth(today);
  }
}

/** Inclusive `[start, end]` range of local dates. */
export function resolveRelRange(rel: DayRange, ctx: Pick<TimeContext, 'today' | 'weekStart'>): [IsoDate, IsoDate] {
  const { today, weekStart } = ctx;
  if (typeof rel === 'object') {
    return 'nextDays' in rel ? [today, addDays(today, rel.nextDays)] : [addDays(today, -rel.pastDays), today];
  }
  switch (rel) {
    case 'this_week':
      return [startOfWeek(today, weekStart), endOfWeek(today, weekStart)];
    case 'next_week': {
      const start = startOfNextWeek(today, weekStart);
      return [start, addDays(start, 6)];
    }
    case 'this_month':
      return [startOfMonth(today), endOfMonth(today)];
  }
}

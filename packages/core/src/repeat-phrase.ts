// [CMD-59] The repeat phrases (ADR 200 decision 39; D126–D130): a lenient reader and the one canonical writer,
// over the closed rule set of [DATA-52].
import {
  dateParts,
  dayMonthText,
  monthNamed,
  shortDateText,
  SHORT_MONTH_NAMES,
  SHORT_WEEKDAY_NAMES,
  weekdayNameOf,
  weekday,
  weekdayNamed,
  type IsoDate,
} from '@cinnabar/filter';
import { parseDateTimeInput } from './dates';
import type { RepeatAnchor, RepeatFrom } from './recurrence';
import { listText, plural } from './plural';
import {
  dayInMonth,
  inMonthOrder,
  inWeekOrder,
  isoDayOf,
  nthAmong,
  REPEAT_MAX,
  sameDays,
  weekdayCode,
  weekFrom,
  type MonthlyOn,
  type Nth,
  type RepeatEnd,
  type RepeatRule,
  type Weekday,
  type Weekdays,
  type YearlyOn,
} from './repeat-rule';

/** A repeat to write as a phrase; `anchor` null when the task's dates choose it ([CMD-59], D126). */
export interface Repeat {
  rule: RepeatRule;
  from: RepeatFrom;
  anchor: RepeatAnchor | null;
}

/** [CMD-59] What a phrase reads as: `from due` or `from deadline`, or no anchor (D126: there is no `from do`). */
export interface TypedRepeat extends Repeat {
  anchor: Exclude<RepeatAnchor, 'do'> | null;
}

/**
 * What a phrase is read against: today, the week start ([DATA-27], 1 = Monday) and the Workdays ([DATA-62], what
 * `workday` means), and the date whose day `every week` takes (D130), or how to find it from the date the phrase names to
 * repeat (ADR 204 decision 2: the anchor's own date).
 */
export interface PhraseContext {
  today: IsoDate;
  weekStart: number;
  workdays: Weekdays;
  day: IsoDate | ((anchor: TypedRepeat['anchor']) => IsoDate);
}

/** [CMD-59] A typed phrase's repeat, or undefined when it isn't one. */
export function parseRepeat(text: string, ctx: PhraseContext): TypedRepeat | undefined {
  const typed = piecesOf(text.trim().toLowerCase().replace(/\s+/g, ' '), ctx);
  const day = typed && (typeof ctx.day === 'function' ? ctx.day(typed.anchor) : ctx.day);
  const rule =
    typed && day && typed.rest.startsWith('every ')
      ? ruleOf(typed.rest.slice('every '.length), typed.end, { ...ctx, day })
      : undefined;
  return typed && rule && { rule, from: typed.from, anchor: typed.anchor };
}

interface Pieces {
  rest: string;
  from: RepeatFrom;
  anchor: TypedRepeat['anchor'];
  end: RepeatEnd;
}

/** `after done`, an end and `from …`, taken from the end of the text in any order, each once; `rest` is the rule. */
function piecesOf(text: string, ctx: PhraseContext): Pieces | undefined {
  const p: Pieces = { rest: text, from: 'schedule', anchor: null, end: null };
  const seen = new Set<string>();
  for (;;) {
    const piece = endPiece(p.rest, ctx);
    if (!piece) return p;
    if (piece === 'unread' || seen.has(piece.kind)) return undefined;
    seen.add(piece.kind);
    p.rest = piece.rest;
    if (piece.kind === 'from') p.from = 'completion';
    if (piece.kind === 'anchor') p.anchor = piece.anchor;
    if (piece.kind === 'end') p.end = piece.end;
  }
}

type Piece = { rest: string } & (
  { kind: 'from' } | { kind: 'anchor'; anchor: 'due' | 'deadline' } | { kind: 'end'; end: RepeatEnd }
);

/** The last piece of the text, if it ends with one; 'unread' when it is one whose value doesn't read. */
function endPiece(text: string, ctx: PhraseContext): Piece | 'unread' | undefined {
  let m = /^(.*) after (?:done|completion)$/.exec(text);
  if (m) return { rest: m[1] as string, kind: 'from' };
  m = /^(.*) from (due|deadline)$/.exec(text);
  if (m) return { rest: m[1] as string, kind: 'anchor', anchor: m[2] as 'due' | 'deadline' };
  m = /^(.*) (\d+) times?$/.exec(text);
  if (m) {
    const count = numberOf(m[2] as string);
    return count === undefined ? 'unread' : { rest: m[1] as string, kind: 'end', end: { kind: 'count', count } };
  }
  m = /^(.*) until (.+)$/.exec(text); // the last `until`: the pieces after it were taken first
  if (!m) return undefined;
  // [CMD-14] the next one on or after today (D127); a day, never a time (`until 5pm`, `until fri 5pm` aren't ends)
  const typed = parseDateTimeInput(m[2] as string, ctx.today, ctx.weekStart);
  return typed?.dated && typed.time === null
    ? { rest: m[1] as string, kind: 'end', end: { kind: 'until', date: typed.date } }
    : 'unread';
}

/** An interval or count as typed: 1 to 999. */
function numberOf(text: string): number | undefined {
  const n = Number(text);
  return /^\d+$/.test(text) && n >= 1 && n <= REPEAT_MAX ? n : undefined;
}

const UNIT = /^(?:(\d+) )?(day|week|month|year)s?(?: on (.+))?$/;

function ruleOf(body: string, end: RepeatEnd, ctx: PhraseContext & { day: IsoDate }): RepeatRule | undefined {
  const weekStart = weekdayCode(ctx.weekStart) as Weekday; // [DATA-27] the setting's reader gives 1 to 7
  if (WORKDAY_WORDS.has(body))
    return { freq: 'weekly', interval: 1, weekStart, days: nonEmpty(inWeekOrder(ctx.workdays, weekStart)), end };
  const m = UNIT.exec(body);
  if (!m) {
    const days = weekdaysOf(body);
    return days && { freq: 'weekly', interval: 1, weekStart, days: nonEmpty(inWeekOrder(days, weekStart)), end };
  }
  const interval = m[1] === undefined ? 1 : numberOf(m[1]);
  return interval === undefined
    ? undefined
    : unitRule(m[2] as string, interval, m[3], { end, weekStart, day: ctx.day, workdays: ctx.workdays });
}

/** `every [N] day|week|month|year [on …]`; without `on`, a week, month or year takes `day`'s (D130). */
function unitRule(
  unit: string,
  interval: number,
  on: string | undefined,
  { end, weekStart, day, workdays }: { end: RepeatEnd; weekStart: Weekday; day: IsoDate; workdays: Weekdays },
): RepeatRule | undefined {
  switch (unit) {
    case 'day':
      return on === undefined ? { freq: 'daily', interval, end } : undefined;
    case 'week': {
      const days = on === undefined ? [weekdayCode(weekday(day)) as Weekday] : weekdaysOf(on);
      return days && { freq: 'weekly', interval, weekStart, days: nonEmpty(inWeekOrder(days, weekStart)), end };
    }
    case 'month': {
      const monthly =
        on === undefined ? ({ kind: 'days', days: [dateParts(day).day] } as const) : monthlyOn(on, workdays);
      return monthly && { freq: 'monthly', interval, on: monthly, end };
    }
    default: {
      const date =
        on === undefined
          ? { month: dateParts(day).m, on: { kind: 'day', day: dateParts(day).day } as const }
          : yearlyOn(on);
      return date && { freq: 'yearly', interval, ...date, end };
    }
  }
}

/** [CMD-59] The words for the Workdays ([DATA-62]): both read, `workday` shown (D165). */
const WORKDAY_WORDS = new Set(['workday', 'weekday']);

const nonEmpty = <T>(xs: T[]): readonly [T, ...T[]] => xs as unknown as readonly [T, ...T[]];

/** Items of a list as typed: `a, b and c`, `a, b, and c`, `a and b`. */
const itemsOf = (text: string): string[] => text.split(/ ?, ?(?:and )?| and /);

/** [CMD-59] A weekday named short or whole. */
function weekdayOf(word: string): Weekday | undefined {
  const n = weekdayNamed(word);
  return n === undefined ? undefined : weekdayCode(n);
}

function weekdaysOf(text: string): Weekday[] | undefined {
  const days = itemsOf(text).map((w) => weekdayOf(w));
  return days.every((d): d is Weekday => d !== undefined) ? days : undefined;
}

const ORDINAL_WORDS = new Map<string, Nth>([
  ['first', 1],
  ['second', 2],
  ['third', 3],
  ['fourth', 4],
  ['fifth', 5],
  ['last', -1],
]);
const withoutThe = (text: string): string => text.replace(/^the /, '');

/** A day of the month as typed: `1st`, `15`, `the 31st`; undefined when it isn't one. */
function monthDayOf(text: string): number | undefined {
  const m = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(text);
  const n = Number(m?.[1]);
  return m && n >= 1 && n <= 31 ? n : undefined;
}

/** An ordinal of a weekday or workday: `1st` to `5th`, `first` to `fifth`, or `last`. */
function nthOf(word: string): Nth | undefined {
  const nth = ORDINAL_WORDS.get(word) ?? monthDayOf(word);
  return nth !== undefined && (nth === -1 || nth <= 5) ? (nth as Nth) : undefined;
}

/**
 * [CMD-59] A monthly rule's `on …`: one ordinal weekday (`the 2nd tue`, `the last fri`), an ordinal workday (`the last
 * workday`, ADR 210 decision 2) or ordinal day of weekdays named (`the last of sun, mon, tue, wed and thu`, D168), or
 * days of the month (`the 1st and last day`).
 */
function monthlyOn(text: string, workdays: Weekdays): MonthlyOn | undefined {
  const t = withoutThe(text);
  const of = /^(\S+) of (.+)$/.exec(t);
  if (of) {
    const nth = nthOf(of[1] as string);
    const days = weekdaysOf(of[2] as string);
    return nth !== undefined && days ? nthAmong(nth, days) : undefined;
  }
  const m = /^(\S+) (\S+)$/.exec(t);
  const weekday = m && weekdayOf(m[2] as string);
  if (m && (weekday || WORKDAY_WORDS.has(m[2] as string))) {
    const nth = nthOf(m[1] as string);
    if (nth === undefined) return undefined;
    return weekday ? { kind: 'weekday', nth, weekday } : nthAmong(nth, workdays);
  }
  const days = itemsOf(text).map((t) => {
    const item = withoutThe(t);
    return item === 'last day' ? -1 : monthDayOf(item);
  });
  return days.every((d): d is number => d !== undefined)
    ? { kind: 'days', days: nonEmpty(inMonthOrder(days)) }
    : undefined;
}

/** [CMD-59] A yearly rule's `on …`: `3 mar`, `mar 3`, `the 3rd of march`, a day the month can have; or `the 4th thu of nov` (ADR 210 decision 1). */
function yearlyOn(text: string): { month: number; on: YearlyOn } | undefined {
  const t = withoutThe(text);
  const w = /^(\S+) (\S+) (?:of|in) ([a-z]+)$/.exec(t);
  const weekday = w && weekdayOf(w[2] as string);
  if (w && weekday) {
    const nth = nthOf(w[1] as string);
    const month = monthNamed(w[3] as string);
    return nth !== undefined && month !== undefined ? { month, on: { kind: 'weekday', nth, weekday } } : undefined;
  }
  const m = /^(\S+) (?:of )?([a-z]+)$/.exec(t);
  const dayFirst = m && { day: monthDayOf(m[1] as string), month: monthNamed(m[2] as string) };
  const n = /^([a-z]+) (\S+)$/.exec(t);
  const monthFirst = n && { day: monthDayOf(n[2] as string), month: monthNamed(n[1] as string) };
  const date = dayFirst?.day !== undefined && dayFirst.month !== undefined ? dayFirst : monthFirst;
  return date?.day !== undefined && date.month !== undefined && dayInMonth(date.month, date.day)
    ? { month: date.month, on: { kind: 'day', day: date.day } }
    : undefined;
}

/** "1st", "2nd", "3rd", "11th", "22nd": the phrase's ordinal, and the builder's (R-428). */
export function nthText(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : (({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th');
  return `${n}${suffix}`;
}

/** A weekday's short name in a phrase and the builder ("Mon"). */
export const dayName = (d: Weekday): string => SHORT_WEEKDAY_NAMES[isoDayOf(d) - 1] as string;
/** A weekday's whole name ("Monday"). */
export const longDayName = (d: Weekday): string => weekdayNameOf(isoDayOf(d));
/** [UI-22] The week's days from its start, each with its whole name: Settings' Workdays row and the repeat builder's days. */
export const weekRows = (weekStart: number): { code: Weekday; name: string }[] =>
  weekFrom(weekStart).map((code) => ({ code, name: longDayName(code) }));
const every = (interval: number, unit: string): string =>
  interval === 1 ? `every ${unit}` : `every ${interval} ${unit}s`;

/** [UI-103] [UI-104] [CMD-60] What a task's repeat is called wherever a sentence names it: "Repeats every Mon". */
export const repeatsText = (phrase: string): string => `Repeats ${phrase}`;

/** [CMD-59] The one canonical phrase of a repeat (D128), `workday` naming the current Workdays ([DATA-62], ADR 210 decision 5). */
export function formatRepeat(repeat: Repeat, workdays: Weekdays): string {
  const { rule } = repeat;
  const parts = [rulePhrase(rule, workdays)];
  if (repeat.from === 'completion') parts.push('after done');
  if (rule.end?.kind === 'count') parts.push(plural(rule.end.count, 'time', 'times'));
  if (rule.end?.kind === 'until') parts.push(`until ${shortDateText(rule.end.date, true)}`); // the app's short date, always with its year (D127, R-408)
  if (repeat.anchor === 'due' || repeat.anchor === 'deadline') parts.push(`from ${repeat.anchor}`);
  return parts.join(' ');
}

const ordinal = (nth: Nth): string => (nth === -1 ? 'last' : nthText(nth));
const monthName = (m: number): string => SHORT_MONTH_NAMES[m - 1] as string;

function rulePhrase(rule: RepeatRule, workdays: Weekdays): string {
  switch (rule.freq) {
    case 'daily':
      return every(rule.interval, 'day');
    case 'weekly': {
      const days = inWeekOrder(rule.days, rule.weekStart);
      if (rule.interval !== 1) return `${every(rule.interval, 'week')} on ${listText(days.map(dayName))}`;
      return sameDays(days, workdays) ? 'every workday' : `every ${listText(days.map(dayName))}`;
    }
    case 'monthly':
      return `${every(rule.interval, 'month')} on the ${monthlyText(rule.on, workdays)}`;
    case 'yearly':
      return rule.on.kind === 'day'
        ? `${every(rule.interval, 'year')} on ${dayMonthText(rule.month, rule.on.day)}`
        : `${every(rule.interval, 'year')} on the ${ordinal(rule.on.nth)} ${dayName(rule.on.weekday)} of ${monthName(rule.month)}`;
  }
}

function monthlyText(on: MonthlyOn, workdays: Weekdays): string {
  switch (on.kind) {
    case 'weekday':
      return `${ordinal(on.nth)} ${dayName(on.weekday)}`;
    case 'workday': // D168: named when they aren't the Workdays
      return sameDays(on.days, workdays)
        ? `${ordinal(on.nth)} workday`
        : `${ordinal(on.nth)} of ${listText(on.days.map(dayName))}`;
    case 'days':
      return listText(inMonthOrder(on.days).map((d) => (d === -1 ? 'last day' : nthText(d))));
  }
}

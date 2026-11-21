// [DATA-52] The closed rule set (ADR 200 decision 20; D129): the RRULEs the repeat phrases write ([CMD-59]),
// one writer, and a reader that takes exactly what the writer writes.
import { addDays, dateParts, isIsoDate, isoDate, weekday, type IsoDate } from '@cinnabar/filter';

/** RFC 5545's weekdays, Monday first: index + 1 is the ISO weekday ([DATA-27]'s week start counts so). */
export const WEEKDAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** A monthly rule's weekday: the 1st to the 5th of the month, or the last (-1). */
export type Nth = 1 | 2 | 3 | 4 | 5 | -1;
const NTHS: readonly Nth[] = [1, 2, 3, 4, 5, -1];

/** How a series ends: never (null), after a number of occurrences, or on a date (the last day one may fall on). */
export type RepeatEnd = null | { kind: 'count'; count: number } | { kind: 'until'; date: IsoDate };

/** Weekdays, at least one. */
export type Weekdays = readonly [Weekday, ...Weekday[]];

/**
 * A monthly rule's days: days of the month (1 to 31, -1 the last), one weekday with its ordinal, or the month's nth day
 * among `days` (ADR 210 decision 2: a numbered workday, its days stored, Monday first).
 */
export type MonthlyOn =
  | { kind: 'days'; days: readonly [number, ...number[]] }
  | { kind: 'weekday'; nth: Nth; weekday: Weekday }
  | { kind: 'workday'; nth: Nth; days: Weekdays };

/**
 * [DATA-52] ADR 210, review F6 of 23b7af7: a month's nth day among `days`, in the one spelling the closed set has: over
 * a single day, that numbered weekday (`BYDAY=1MO`), never `BYDAY=MO;BYSETPOS=1`; over several, Monday first.
 */
export function nthAmong(nth: Nth, days: readonly Weekday[]): MonthlyOn {
  const [first, ...rest] = inWeekOrder(days, 'MO');
  if (first === undefined) throw new Error('a numbered workday counts at least one weekday');
  return rest.length ? { kind: 'workday', nth, days: [first, ...rest] } : { kind: 'weekday', nth, weekday: first };
}

/** A yearly rule's day in its month: a date, or one weekday with its ordinal (ADR 210 decision 1). */
export type YearlyOn = { kind: 'day'; day: number } | { kind: 'weekday'; nth: Nth; weekday: Weekday };

/** [DATA-52] A rule of the closed set; `interval` 1 to 999 (`INTERVAL` is written only from 2). */
export type RepeatRule =
  | { freq: 'daily'; interval: number; end: RepeatEnd }
  | { freq: 'weekly'; interval: number; weekStart: Weekday; days: readonly [Weekday, ...Weekday[]]; end: RepeatEnd }
  | { freq: 'monthly'; interval: number; on: MonthlyOn; end: RepeatEnd }
  | { freq: 'yearly'; interval: number; month: number; on: YearlyOn; end: RepeatEnd };

/** The largest interval and count (D129). */
export const REPEAT_MAX = 999;

/** The last day each month can have (February's 29th included). */
const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** [DATA-52] Whether `day` is a day `month` (1 to 12) can have. */
export const dayInMonth = (month: number, day: number): boolean =>
  Number.isInteger(month) &&
  month >= 1 &&
  month <= 12 &&
  Number.isInteger(day) &&
  day >= 1 &&
  day <= (MONTH_DAYS[month - 1] as number);

/** R-409: a weekday's ISO number (1 = Monday … 7 = Sunday, as [DATA-27]'s week start counts) and its RFC 5545 code. */
export const isoDayOf = (code: Weekday): number => WEEKDAYS.indexOf(code) + 1;
/** The code of ISO weekday `isoDay` (1 to 7); undefined for any other number. */
export const weekdayCode = (isoDay: number): Weekday | undefined => WEEKDAYS[isoDay - 1];
/** How many days after `weekStart` weekday `code` falls in its week (0 to 6): a week's order, for the phrases and the engine alike. */
export const placeInWeek = (code: Weekday, weekStart: Weekday): number =>
  (isoDayOf(code) - isoDayOf(weekStart) + 7) % 7;

/** [UI-102] The week's seven days in order from week start `weekStart` (an ISO weekday, [DATA-27]). */
export const weekFrom = (weekStart: number): Weekday[] => inWeekOrder(WEEKDAYS, weekdayCode(weekStart) as Weekday);

/** Weekdays in week order from `weekStart`, each once. */
export function inWeekOrder(days: readonly Weekday[], weekStart: Weekday): Weekday[] {
  return [...new Set(days)].sort((a, b) => placeInWeek(a, weekStart) - placeInWeek(b, weekStart));
}

/** Days of the month ascending, the last day (-1) last, each once. */
export function inMonthOrder(days: readonly number[]): number[] {
  const place = (d: number) => (d === -1 ? 32 : d);
  return [...new Set(days)].sort((a, b) => place(a) - place(b));
}

const FREQS = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' } as const;

/** [DATA-52] The one writer of a rule's text: its parts in the closed set's order, days in their order. */
export function writeRule(rule: RepeatRule): string {
  const parts = [`FREQ=${FREQS[rule.freq]}`];
  if (rule.interval !== 1) parts.push(`INTERVAL=${rule.interval}`);
  parts.push(...byParts(rule));
  if (rule.end?.kind === 'count') parts.push(`COUNT=${rule.end.count}`);
  if (rule.end?.kind === 'until') parts.push(`UNTIL=${rule.end.date.replaceAll('-', '')}`);
  return parts.join(';');
}

function byParts(rule: RepeatRule): string[] {
  switch (rule.freq) {
    case 'daily':
      return [];
    case 'weekly':
      return [`WKST=${rule.weekStart}`, `BYDAY=${inWeekOrder(rule.days, rule.weekStart).join(',')}`];
    case 'monthly':
      if (rule.on.kind === 'days') return [`BYMONTHDAY=${inMonthOrder(rule.on.days).join(',')}`];
      if (rule.on.kind === 'weekday') return [`BYDAY=${rule.on.nth}${rule.on.weekday}`];
      return [`BYDAY=${inWeekOrder(rule.on.days, 'MO').join(',')}`, `BYSETPOS=${rule.on.nth}`];
    case 'yearly':
      return [
        `BYMONTH=${rule.month}`,
        rule.on.kind === 'day' ? `BYMONTHDAY=${rule.on.day}` : `BYDAY=${rule.on.nth}${rule.on.weekday}`,
      ];
  }
}

/**
 * [DATA-52] The rule a stored text holds, or undefined when it can't be read: only the text the writer writes for
 * what it reads (D129), so another spelling of the same rule, a part out of order or any other part is refused.
 */
export function readRule(text: unknown): RepeatRule | undefined {
  if (typeof text !== 'string') return undefined;
  const parts = partsOf(text);
  const rule = parts && ruleOf(parts);
  return rule && writeRule(rule) === text ? rule : undefined;
}

/** `K=V` parts by key; undefined when one isn't of that form. A key twice is refused by the writer's comparison. */
function partsOf(text: string): Map<string, string> | undefined {
  const parts = new Map<string, string>();
  for (const part of text.split(';')) {
    const m = /^([A-Z]+)=(.+)$/.exec(part);
    if (!m) return undefined;
    parts.set(m[1] as string, m[2] as string);
  }
  return parts;
}

/** A whole number written without a sign or a leading zero, from 1 to `max`. */
function count(text: string | undefined, max: number): number | undefined {
  if (text === undefined || !/^[1-9]\d*$/.test(text)) return undefined;
  const n = Number(text);
  return n <= max ? n : undefined;
}

const isWeekday = (s: string | undefined): s is Weekday => (WEEKDAYS as readonly string[]).includes(s ?? '');

function ruleOf(parts: Map<string, string>): RepeatRule | undefined {
  const interval = parts.has('INTERVAL') ? count(parts.get('INTERVAL'), REPEAT_MAX) : 1;
  const end = endOf(parts);
  if (interval === undefined || end === undefined) return undefined;
  switch (parts.get('FREQ')) {
    case 'DAILY':
      return { freq: 'daily', interval, end };
    case 'WEEKLY':
      return weeklyOf(parts, interval, end);
    case 'MONTHLY':
      return monthlyOf(parts, interval, end);
    case 'YEARLY':
      return yearlyOf(parts, interval, end);
    default:
      return undefined;
  }
}

function endOf(parts: Map<string, string>): RepeatEnd | undefined {
  const c = parts.get('COUNT');
  const u = parts.get('UNTIL');
  if (c !== undefined)
    return u === undefined && count(c, REPEAT_MAX) !== undefined ? { kind: 'count', count: Number(c) } : undefined;
  if (u === undefined) return null;
  const m = /^(\d{4})(\d{2})(\d{2})$/.exec(u); // RFC 5545's DATE form, YYYYMMDD
  const date = m ? isoDate(Number(m[1]), Number(m[2]), Number(m[3])) : '';
  return isIsoDate(date) ? { kind: 'until', date } : undefined;
}

function weeklyOf(parts: Map<string, string>, interval: number, end: RepeatEnd): RepeatRule | undefined {
  const weekStart = parts.get('WKST');
  const days = parts.get('BYDAY')?.split(',') ?? [];
  if (!isWeekday(weekStart) || !days.every(isWeekday)) return undefined;
  const [first, ...rest] = days;
  return first === undefined ? undefined : { freq: 'weekly', interval, weekStart, days: [first, ...rest], end };
}

/** A numbered workday's `BYDAY`: two or more weekdays without a number (one is `BYDAY=1MO`'s, review F6 of 23b7af7). */
function severalWeekdays(byDay: string | undefined): Weekdays | undefined {
  const [first, ...rest] = byDay?.split(',') ?? [];
  return isWeekday(first) && rest.length && rest.every(isWeekday) ? [first, ...rest] : undefined;
}

/** `BYDAY`'s one weekday with its ordinal (`2TU`, `-1FR`). */
function nthWeekdayOf(byDay: string | undefined): { nth: Nth; weekday: Weekday } | undefined {
  const m = byDay === undefined ? null : /^(-1|[1-5])([A-Z]{2})$/.exec(byDay);
  const nth = Number(m?.[1]) as Nth;
  const weekday = m?.[2];
  return NTHS.includes(nth) && isWeekday(weekday) ? { nth, weekday } : undefined;
}

function monthlyOf(parts: Map<string, string>, interval: number, end: RepeatEnd): RepeatRule | undefined {
  const byDay = parts.get('BYDAY');
  const setPos = parts.get('BYSETPOS');
  if (setPos !== undefined) {
    const nth = (setPos === '-1' ? -1 : count(setPos, 5)) as Nth | undefined;
    const days = severalWeekdays(byDay);
    return nth === undefined || !days
      ? undefined
      : { freq: 'monthly', interval, on: { kind: 'workday', nth, days }, end };
  }
  if (byDay !== undefined) {
    const on = nthWeekdayOf(byDay);
    return on && { freq: 'monthly', interval, on: { kind: 'weekday', ...on }, end };
  }
  const days =
    parts
      .get('BYMONTHDAY')
      ?.split(',')
      .map((d) => (d === '-1' ? -1 : count(d, 31))) ?? [];
  const [first, ...rest] = days;
  if (first === undefined || !rest.every((d): d is number => d !== undefined)) return undefined;
  return { freq: 'monthly', interval, on: { kind: 'days', days: [first, ...rest] }, end };
}

function yearlyOf(parts: Map<string, string>, interval: number, end: RepeatEnd): RepeatRule | undefined {
  const month = count(parts.get('BYMONTH'), 12);
  if (month === undefined) return undefined;
  if (parts.has('BYDAY')) {
    const on = nthWeekdayOf(parts.get('BYDAY'));
    return on && { freq: 'yearly', interval, month, on: { kind: 'weekday', ...on }, end };
  }
  const day = count(parts.get('BYMONTHDAY'), 31);
  return day !== undefined && dayInMonth(month, day)
    ? { freq: 'yearly', interval, month, on: { kind: 'day', day }, end }
    : undefined;
}

/** [DATA-62] The Workdays when none is set: Monday to Friday. */
export const DEFAULT_WORKDAYS: Weekdays = ['MO', 'TU', 'WE', 'TH', 'FR'];

/** [DATA-62] Whether two sets of weekdays are the same days, whatever their order. */
export const sameDays = (a: readonly Weekday[], b: readonly Weekday[]): boolean =>
  inWeekOrder(a, 'MO').join(',') === inWeekOrder(b, 'MO').join(',');

/**
 * [UI-102] R-423, D141: what a day gives a repeat, read once for the picker's suggestions and the builder's start: its
 * weekday; its day of the month, the last day (-1) on a month's last; its weekday of the month, the last (-1) on a 5th; its
 * month and day in the year.
 */
export function dayParts(day: IsoDate): { weekday: Weekday; monthDay: number; nth: Nth; month: number; day: number } {
  const { m, day: date } = dateParts(day);
  const nth = Math.ceil(date / 7);
  return {
    weekday: weekdayCode(weekday(day)) as Weekday,
    monthDay: dateParts(addDays(day, 1)).day === 1 ? -1 : date,
    nth: (nth === 5 ? -1 : nth) as Nth,
    month: m,
    day: date,
  };
}

// [DATA-54] [DATA-55] The recurrence engine (ADR 200 decision 35's spike: our own, over the closed rule set of
// [DATA-52]): occurrences over floating dates, period by period from a start date.
import { addDays, dateParts, isoDate as iso, monthLength, startOfWeek, weekday, type IsoDate } from '@cinnabar/filter';
import {
  inMonthOrder,
  inWeekOrder,
  isoDayOf,
  placeInWeek,
  type MonthlyOn,
  type Nth,
  type RepeatRule,
  type Weekday,
  type YearlyOn,
} from './repeat-rule';
/** [DATA-54] The horizon past which a series has no occurrence (ADR 200 decision 20): the same day ten years on, 28 Feb for 29 Feb. */
export function tenYearsAfter(d: IsoDate): IsoDate {
  const { y, m, day } = dateParts(d);
  return iso(y + 10, m, Math.min(day, monthLength(y + 10, m)));
}

/** The days of month (y, m) on any of the weekdays `codes`, ascending. */
export function weekdaysIn(y: number, m: number, codes: readonly Weekday[]): number[] {
  const len = monthLength(y, m);
  const first = weekday(iso(y, m, 1));
  const isoDays = new Set(codes.map(isoDayOf));
  return Array.from({ length: len }, (_, i) => i + 1).filter((d) => isoDays.has(((first - 1 + d - 1) % 7) + 1));
}

/** The nth (1 to 5, or -1 the last) of `days`; none when there aren't that many. */
const nthOf = (days: readonly number[], nth: Nth): number[] => {
  const day = nth === -1 ? days.at(-1) : days[nth - 1];
  return day === undefined ? [] : [day];
};

/** The days of month (y, m) a monthly rule falls on, ascending: a day the month lacks is skipped (ADR 200 decision 23). */
function monthDays(on: MonthlyOn, y: number, m: number): number[] {
  const len = monthLength(y, m);
  switch (on.kind) {
    case 'days':
      return [
        ...new Set(
          inMonthOrder(on.days)
            .map((d) => (d === -1 ? len : d))
            .filter((d) => d <= len),
        ),
      ].sort((a, b) => a - b);
    case 'weekday':
      return nthOf(weekdaysIn(y, m, [on.weekday]), on.nth);
    case 'workday': // [DATA-52] ADR 210 decision 2: the nth of the month's days on those weekdays
      return nthOf(weekdaysIn(y, m, on.days), on.nth);
  }
}

/** The day of month (y, m) a yearly rule falls on in its month: its date when the month has it, or its numbered weekday (ADR 210 decision 1). */
function yearDays(on: YearlyOn, y: number, m: number): number[] {
  if (on.kind === 'weekday') return monthDays(on, y, m);
  return on.day <= monthLength(y, m) ? [on.day] : [];
}

/** Each period's first day and its dates, ascending, period after period from `start`'s day, week, month or year. */
function* periods(rule: RepeatRule, start: IsoDate): Generator<{ from: IsoDate; dates: IsoDate[] }> {
  const { y, m } = dateParts(start);
  for (let p = 0; ; p++) {
    switch (rule.freq) {
      case 'daily': {
        const d = addDays(start, p * rule.interval);
        yield { from: d, dates: [d] };
        break;
      }
      case 'weekly': {
        const ws = addDays(startOfWeek(start, isoDayOf(rule.weekStart)), 7 * rule.interval * p);
        yield {
          from: ws,
          dates: inWeekOrder(rule.days, rule.weekStart).map((d) => addDays(ws, placeInWeek(d, rule.weekStart))),
        };
        break;
      }
      case 'monthly': {
        const k = m - 1 + rule.interval * p;
        const [yy, mm] = [y + Math.floor(k / 12), (k % 12) + 1];
        yield { from: iso(yy, mm, 1), dates: monthDays(rule.on, yy, mm).map((d) => iso(yy, mm, d)) };
        break;
      }
      case 'yearly': {
        const yy = y + rule.interval * p;
        yield { from: iso(yy, 1, 1), dates: yearDays(rule.on, yy, rule.month).map((d) => iso(yy, rule.month, d)) };
        break;
      }
    }
  }
}

/** [DATA-54] The next occurrence, and how many were passed over to reach it. */
export interface Next {
  date: IsoDate;
  skipped: number;
}

/**
 * [DATA-54] [DATA-55] The first occurrence after `start` (never `start` itself) that is on or after `notBefore`, and how
 * many occurrences came between; null when there is none: past `UNTIL`, or none within ten years of the later of the
 * two. `COUNT` is the caller's, against `repeat_done` (ADR 200 decision 20).
 */
export function nextOccurrence(rule: RepeatRule, start: IsoDate, notBefore: IsoDate): Next | null {
  const horizon = tenYearsAfter(notBefore > start ? notBefore : start);
  const until = rule.end?.kind === 'until' ? rule.end.date : null;
  let skipped = 0;
  for (const { from, dates } of periods(rule, start)) {
    if (from > horizon) return null;
    for (const d of dates) {
      if (d <= start) continue;
      if (d > horizon) return null; // a period begun within the horizon can hold days past it (29 Feb 2036, from 1 Jan 2026)
      if (until !== null && d > until) return null;
      if (d >= notBefore) return { date: d, skipped };
      skipped++;
    }
  }
  return null; // the generator never ends: the horizon returns first
}

/**
 * [DATA-53] A repeat's first occurrence (ADR 204 decision 4): the first day on or after `onOrAfter` that the rule's days
 * allow, found with the interval taken as 1, so the rule's interval then counts from that day's period (`nextOccurrence`
 * counts from its start's); null past `UNTIL` (the horizon of ten years only bounds the search: with its interval taken
 * as 1, every rule of the closed set has a day within four years). It is the first toward `COUNT`.
 */
export function firstOccurrence(rule: RepeatRule, onOrAfter: IsoDate): IsoDate | null {
  const horizon = tenYearsAfter(onOrAfter);
  const until = rule.end?.kind === 'until' ? rule.end.date : null;
  for (const { from, dates } of periods({ ...rule, interval: 1 }, onOrAfter)) {
    if (from > horizon) return null;
    const d = dates.find((x) => x >= onOrAfter);
    if (d === undefined) continue;
    return d > horizon || (until !== null && d > until) ? null : d;
  }
  return null; // the generator never ends: the horizon returns first
}

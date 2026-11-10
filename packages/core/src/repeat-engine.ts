// [DATA-54] [DATA-55] The recurrence engine (ADR 200 decision 35's spike: our own, over the closed rule set of
// [DATA-52]): occurrences over floating dates, period by period from a start date.
import { addDays, monthLength, startOfWeek, weekday, type IsoDate } from '@cinnabar/filter';
import { inMonthOrder, inWeekOrder, WEEKDAYS, type RepeatRule, type Weekday } from './repeat-rule';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number): IsoDate => `${y}-${pad(m)}-${pad(d)}`;
const isoWeekday = (d: Weekday) => WEEKDAYS.indexOf(d) + 1;
/** Ten years, the horizon past which a series has no occurrence (ADR 200 decision 20). */
const TEN_YEARS_DAYS = 3653;

/** The days of month (y, m) a monthly rule falls on, ascending: a day the month lacks is skipped (ADR 200 decision 23). */
function monthDays(rule: Extract<RepeatRule, { freq: 'monthly' }>, y: number, m: number): number[] {
  const len = monthLength(y, m);
  if (rule.on.kind === 'days') return [...new Set(inMonthOrder(rule.on.days).map((d) => (d === -1 ? len : d)).filter((d) => d <= len))].sort((a, b) => a - b);
  const firstDay = 1 + ((isoWeekday(rule.on.weekday) - weekday(iso(y, m, 1)) + 7) % 7);
  const day = rule.on.nth === -1 ? firstDay + 7 * Math.floor((len - firstDay) / 7) : firstDay + 7 * (rule.on.nth - 1);
  return day <= len ? [day] : [];
}

/** Each period's first day and its dates, ascending, period after period from `start`'s day, week, month or year. */
function* periods(rule: RepeatRule, start: IsoDate): Generator<{ from: IsoDate; dates: IsoDate[] }> {
  const [y, m] = start.split('-').map(Number) as [number, number];
  for (let p = 0; ; p++) {
    switch (rule.freq) {
      case 'daily': {
        const d = addDays(start, p * rule.interval);
        yield { from: d, dates: [d] };
        break;
      }
      case 'weekly': {
        const ws = addDays(startOfWeek(start, isoWeekday(rule.weekStart)), 7 * rule.interval * p);
        yield { from: ws, dates: inWeekOrder(rule.days, rule.weekStart).map((d) => addDays(ws, (isoWeekday(d) - isoWeekday(rule.weekStart) + 7) % 7)) };
        break;
      }
      case 'monthly': {
        const k = m - 1 + rule.interval * p;
        const [yy, mm] = [y + Math.floor(k / 12), (k % 12) + 1];
        yield { from: iso(yy, mm, 1), dates: monthDays(rule, yy, mm).map((d) => iso(yy, mm, d)) };
        break;
      }
      case 'yearly': {
        const yy = y + rule.interval * p;
        yield { from: iso(yy, 1, 1), dates: rule.day <= monthLength(yy, rule.month) ? [iso(yy, rule.month, rule.day)] : [] };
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
  const horizon = addDays(notBefore > start ? notBefore : start, TEN_YEARS_DAYS);
  const until = rule.end?.kind === 'until' ? rule.end.date : null;
  let skipped = 0;
  for (const { from, dates } of periods(rule, start)) {
    if (from > horizon) return null;
    for (const d of dates) {
      if (d <= start) continue;
      if (until !== null && d > until) return null;
      if (d >= notBefore) return { date: d, skipped };
      skipped++;
    }
  }
  return null; // the generator never ends: the horizon returns first
}

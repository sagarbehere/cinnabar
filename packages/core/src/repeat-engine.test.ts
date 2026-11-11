import fc from 'fast-check';
import { addDays, daysBetween, monthLength, startOfWeek, weekday } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { ruleArb } from './arbitraries';
import { nextOccurrence, tenYearsAfter } from './repeat-engine';
import { readRule, WEEKDAYS, type RepeatRule } from './repeat-rule';

const rule = (text: string) => readRule(text) as RepeatRule;
const after = (text: string, start: string, notBefore = addDays(start, 1)) => nextOccurrence(rule(text), start, notBefore);

/**
 * An oracle that knows nothing of periods: whether day `d` is an occurrence of `r` started on `start`, by the rule's
 * definition (its days, and the interval counted from `start`'s day, week, month or year).
 */
function isOccurrence(r: RepeatRule, start: string, d: string): boolean {
  const [y0, m0] = start.split('-').map(Number) as [number, number];
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const months = (y - y0) * 12 + (m - m0);
  switch (r.freq) {
    case 'daily':
      return daysBetween(start, d) % r.interval === 0;
    case 'weekly': {
      const ws = WEEKDAYS.indexOf(r.weekStart) + 1;
      const weeks = daysBetween(startOfWeek(start, ws), startOfWeek(d, ws)) / 7;
      return weeks % r.interval === 0 && r.days.includes(WEEKDAYS[weekday(d) - 1] as (typeof WEEKDAYS)[number]);
    }
    case 'monthly': {
      if (months % r.interval !== 0) return false;
      const len = monthLength(y, m);
      if (r.on.kind === 'days') return r.on.days.some((x) => (x === -1 ? len : x) === day);
      if (WEEKDAYS[weekday(d) - 1] !== r.on.weekday) return false;
      return r.on.nth === -1 ? day + 7 > len : Math.ceil(day / 7) === r.on.nth;
    }
    case 'yearly':
      return (y - y0) % r.interval === 0 && m === r.month && day === r.day;
  }
}

describe('the recurrence engine', () => {
  it.each([
    // ADR 200 decision 23's worked examples (from completion: the start is the day of completing), and rrule.js's answers
    // for each in the spike (docs/archive/2026-11-10-repeat-engine-spike.md)
    ['FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO,TH', '2026-11-09', '2026-11-12'],
    ['FREQ=DAILY;INTERVAL=3', '2026-11-11', '2026-11-14'],
    ['FREQ=MONTHLY;BYMONTHDAY=1', '2026-11-20', '2026-12-01'],
    ['FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU', '2026-11-11', '2026-11-24'],
    ['FREQ=MONTHLY;BYMONTHDAY=31', '2026-01-31', '2026-03-31'],
    ['FREQ=MONTHLY;BYMONTHDAY=15,-1', '2026-02-15', '2026-02-28'],
    ['FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=29', '2024-02-29', '2028-02-29'],
    ['FREQ=MONTHLY;BYDAY=5FR', '2026-01-30', '2026-05-29'],
    ['FREQ=MONTHLY;BYDAY=-1FR', '2026-11-27', '2026-12-25'],
    ['FREQ=MONTHLY;INTERVAL=3;BYDAY=2TU', '2026-11-10', '2027-02-09'],
    ['FREQ=WEEKLY;WKST=SU;BYDAY=SU,WE', '2026-11-11', '2026-11-15'],
  ])('[DATA-55] %s after %s is %s', (text, start, next) => {
    expect(after(text, start)).toEqual({ date: next, skipped: 0 });
  });

  it('[DATA-54] passed-over occurrences are counted; an end date and ten empty years end the series', () => {
    expect(after('FREQ=WEEKLY;WKST=MO;BYDAY=MO', '2026-10-05', '2026-11-10')).toEqual({ date: '2026-11-16', skipped: 5 });
    expect(after('FREQ=DAILY', '2026-11-01', '2026-11-01')).toEqual({ date: '2026-11-02', skipped: 0 }); // never the start itself
    expect(after('FREQ=DAILY;UNTIL=20261112', '2026-11-10', '2026-11-12')).toEqual({ date: '2026-11-12', skipped: 1 });
    expect(after('FREQ=DAILY;UNTIL=20261112', '2026-11-12')).toBeNull();
    expect(after('FREQ=YEARLY;INTERVAL=4;BYMONTH=2;BYMONTHDAY=29', '2025-03-01')).toBeNull(); // 2029, 2033, …: never a leap year
    expect(after('FREQ=YEARLY;INTERVAL=20;BYMONTH=3;BYMONTHDAY=1', '2026-03-01')).toBeNull(); // the next is 20 years away
    expect(after('FREQ=YEARLY;INTERVAL=5;BYMONTH=2;BYMONTHDAY=29', '2026-01-01')).toBeNull(); // 29 Feb 2036: in a year begun within ten years, but past them (the full run of fe27e6f)
    expect(after('FREQ=YEARLY;INTERVAL=5;BYMONTH=2;BYMONTHDAY=29', '2026-03-01')).toEqual({ date: '2036-02-29', skipped: 0 }); // within ten years of 1 Mar 2026
    expect(after('FREQ=YEARLY;INTERVAL=10;BYMONTH=2;BYMONTHDAY=29', '2026-02-28', '2026-02-28')).toBeNull(); // 29 Feb 2036: ten years and a day (3,653 days, review F1 of c6b4b95)
    expect(after('FREQ=YEARLY;INTERVAL=10;BYMONTH=3;BYMONTHDAY=1', '2026-03-01', '2026-03-01')).toEqual({ date: '2036-03-01', skipped: 0 }); // the day ten years on is within them
    expect(after('FREQ=YEARLY;INTERVAL=5;BYMONTH=2;BYMONTHDAY=29;UNTIL=20360229', '2026-03-01')).toEqual({ date: '2036-02-29', skipped: 0 }); // UNTIL and the horizon both reached on the day
    expect(after('FREQ=YEARLY;INTERVAL=5;BYMONTH=2;BYMONTHDAY=29;UNTIL=20360101', '2026-03-01')).toBeNull(); // UNTIL first
    expect(tenYearsAfter('2028-02-29')).toBe('2038-02-28');
    expect(after('FREQ=YEARLY;INTERVAL=10;BYMONTH=2;BYMONTHDAY=28', '2028-02-29', '2028-02-29')).toEqual({ date: '2038-02-28', skipped: 0 }); // from 29 Feb, the horizon is 28 Feb: that day is within it
    expect(after('FREQ=YEARLY;INTERVAL=10;BYMONTH=2;BYMONTHDAY=29', '2028-02-29', '2028-02-29')).toBeNull(); // 2038 has no 29 Feb; 2048's is past it
    expect(after('FREQ=MONTHLY;INTERVAL=121;BYMONTHDAY=1', '2028-02-29', '2028-02-29')).toBeNull(); // 1 Mar 2038, the day after the horizon (review F1 of 3eb19bd)
    expect(after('FREQ=MONTHLY;INTERVAL=120;BYMONTHDAY=28', '2028-02-29', '2028-02-29')).toEqual({ date: '2038-02-28', skipped: 0 }); // on it
  });

  it('[DATA-54] [DATA-55] the next occurrence is the first day the rule names after the start on or after the bound, the skipped those before it', () => {
    const day = fc.date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2032-12-31T00:00:00Z'), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
    const small = ruleArb.filter((r) => r.interval <= 6 && r.end === null);
    fc.assert(
      fc.property(small, day, fc.integer({ min: -20, max: 200 }), (r, start, late) => {
        const notBefore = addDays(start, late);
        const got = nextOccurrence(r, start, notBefore);
        // walk day by day, up to the ten years past the later date after which there is none ([DATA-54], decision 20)
        const limit = tenYearsAfter(notBefore > start ? notBefore : start);
        let skipped = 0;
        for (let d = addDays(start, 1); d <= limit; d = addDays(d, 1)) {
          if (!isOccurrence(r, start, d)) continue;
          if (d >= notBefore) {
            expect(got).toEqual({ date: d, skipped });
            return;
          }
          skipped++;
        }
        expect(got).toBeNull();
      }),
      { numRuns: 300 },
    );
  });
});

import { describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from './testing';
import {
  addDays,
  formatDayDate,
  formatShortDate,
  monthNamed,
  addMonths,
  namedWeekday,
  resolveRelDate,
  resolveRelRange,
  shortWeekday,
  weekdayName,
  weekdayNameOf,
  shortWeekdayOf,
  monthNameOf,
  shortMonthOf,
  SHORT_MONTH_NAMES,
  SHORT_WEEKDAY_NAMES,
  weekdayNamed,
} from './dates';

describe('the names of weekdays and months', () => {
  it('[CMD-59] a weekday or month is read by its short or whole name, in any case', () => {
    expect(weekdayNamed('mon')).toBe(1);
    expect(weekdayNamed('Sunday')).toBe(7);
    expect(weekdayNamed('FRI')).toBe(5);
    expect(weekdayNamed('fr')).toBeUndefined();
    expect(weekdayNamed('mar')).toBeUndefined();
    expect(monthNamed('mar')).toBe(3);
    expect(monthNamed('December')).toBe(12);
    expect(monthNamed('sept')).toBeUndefined();
    expect(monthNamed('mon')).toBeUndefined();
  });

  it('[CMD-59] [UI-98] the short names are the first three letters, as dates show them', () => {
    expect(SHORT_WEEKDAY_NAMES).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(SHORT_MONTH_NAMES.slice(0, 3)).toEqual(['Jan', 'Feb', 'Mar']);
    expect(shortWeekday('2026-11-10')).toBe('Tue');
    expect([weekdayName('2026-11-10'), weekdayNameOf(1), weekdayNameOf(7)]).toEqual(['Tuesday', 'Monday', 'Sunday']);
    expect([shortWeekdayOf(1), shortWeekdayOf(7), monthNameOf(1), monthNameOf(12), shortMonthOf(3)]).toEqual([
      'Mon',
      'Sun',
      'January',
      'December',
      'Mar',
    ]);
  });
});

describe('a date as the app shows it (R-469)', () => {
  it('[UI-05] the short date names the year only when it isn’t today’s', () => {
    expect(formatShortDate(FIXTURE_TODAY, addDays(FIXTURE_TODAY, 14))).toBe('27 Sep');
    expect(formatShortDate(addDays(FIXTURE_TODAY, -270), FIXTURE_TODAY)).toBe('31 Dec 2025');
  });
  it('[UI-05] the day date is the short weekday and the short date', () => {
    expect(formatDayDate(addDays(FIXTURE_TODAY, 6), FIXTURE_TODAY)).toBe('Sat 3 Oct');
    expect(formatDayDate(addDays(FIXTURE_TODAY, 99), FIXTURE_TODAY)).toBe('Mon 4 Jan 2027');
  });
});

describe('spans of days from today (ADR 222)', () => {
  const ctx = { today: FIXTURE_TODAY, weekStart: 1 };
  it('[FILT-25] next Nd is today through the day today+Nd names; past Nd the day today-Nd names through today; 0 is today', () => {
    for (const n of [0, 1, 7, 30]) {
      expect(resolveRelRange({ nextDays: n }, ctx)).toEqual([FIXTURE_TODAY, resolveRelDate({ offsetDays: n }, ctx)]);
      expect(resolveRelRange({ pastDays: n }, ctx)).toEqual([resolveRelDate({ offsetDays: -n }, ctx), FIXTURE_TODAY]);
    }
    expect([resolveRelRange({ nextDays: 0 }, ctx), resolveRelRange({ nextDays: 7 }, ctx)]).toEqual([
      [FIXTURE_TODAY, FIXTURE_TODAY],
      [FIXTURE_TODAY, '2026-10-04'],
    ]);
  });
});

describe('calendar words (ADR 221)', () => {
  const ctx = (today: string, weekStart = 1) => ({ today, weekStart });
  it('[FILT-26] a month on is the same day, or the month’s last day when it has none; a year is twelve months', () => {
    expect([
      addMonths('2026-01-31', 1),
      addMonths('2028-01-31', 1),
      addMonths('2026-03-31', -1),
      addMonths('2026-12-15', 1),
      addMonths('2026-01-15', -1),
    ]).toEqual(['2026-02-28', '2028-02-29', '2026-02-28', '2027-01-15', '2025-12-15']);
    expect(resolveRelDate({ offset: 1, unit: 'y' }, ctx('2028-02-29'))).toBe('2029-02-28');
    expect(resolveRelDate({ offset: 2, unit: 'w' }, ctx(FIXTURE_TODAY))).toBe('2026-10-11');
    expect(resolveRelDate({ offset: -1, unit: 'm' }, ctx(FIXTURE_TODAY))).toBe('2026-08-27');
  });

  it('[FILT-26] a day’s name is the coming one, that day in next week by the week start, or the last before today', () => {
    const friday = '2026-10-02';
    const saturday = '2026-10-03';
    expect([
      namedWeekday(friday, 5, 'coming', 1),
      namedWeekday(friday, 5, 'next_week', 1),
      namedWeekday(friday, 5, 'last', 1),
    ]).toEqual(['2026-10-02', '2026-10-09', '2026-09-25']);
    // the owner, 2026-11-23: on a Saturday the coming Friday is already in next week, so `fri` and `next fri` agree
    expect([namedWeekday(saturday, 5, 'coming', 1), namedWeekday(saturday, 5, 'next_week', 1)]).toEqual([
      '2026-10-09',
      '2026-10-09',
    ]);
    // weeks from Sunday: on Sunday 4 Oct, next week is 11–17 Oct, so `next mon` is the 12th
    expect(namedWeekday('2026-10-04', 1, 'next_week', 7)).toBe('2026-10-12');
    // a Sunday (the fixture's today), weeks from Monday: Monday is tomorrow, last Monday six days ago
    expect([namedWeekday(FIXTURE_TODAY, 1, 'coming', 1), namedWeekday(FIXTURE_TODAY, 1, 'last', 1)]).toEqual([
      '2026-09-28',
      '2026-09-21',
    ]);
    expect(resolveRelDate({ weekday: 7, which: 'coming' }, ctx(FIXTURE_TODAY))).toBe(FIXTURE_TODAY);
  });

  it('[FILT-26] [FILT-02] periods are whole weeks by the week start, whole months and whole years; edges likewise', () => {
    const at = ctx(FIXTURE_TODAY); // Sunday 27 Sep 2026, weeks from Monday
    expect([
      resolveRelRange('last_week', at),
      resolveRelRange('next_month', at),
      resolveRelRange('last_month', at),
      resolveRelRange('this_year', at),
      resolveRelRange('next_year', at),
      resolveRelRange('last_year', at),
    ]).toEqual([
      ['2026-09-14', '2026-09-20'],
      ['2026-10-01', '2026-10-31'],
      ['2026-08-01', '2026-08-31'],
      ['2026-01-01', '2026-12-31'],
      ['2027-01-01', '2027-12-31'],
      ['2025-01-01', '2025-12-31'],
    ]);
    expect(resolveRelRange('last_week', ctx(FIXTURE_TODAY, 7))).toEqual(['2026-09-20', '2026-09-26']); // weeks from Sunday
    expect([resolveRelDate('start_of_year', at), resolveRelDate('end_of_year', at)]).toEqual([
      '2026-01-01',
      '2026-12-31',
    ]);
  });

  it('[FILT-26] [FILT-25] a span of weeks, months or years runs from today to the day today+N of that unit names', () => {
    const at = ctx('2026-01-31');
    expect([
      resolveRelRange({ next: 1, unit: 'm' }, at),
      resolveRelRange({ past: 2, unit: 'w' }, at),
      resolveRelRange({ next: 0, unit: 'y' }, at),
    ]).toEqual([
      ['2026-01-31', '2026-02-28'],
      ['2026-01-17', '2026-01-31'],
      ['2026-01-31', '2026-01-31'],
    ]);
  });
});

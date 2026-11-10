import { describe, expect, it } from 'vitest';
import { monthNamed, shortWeekday, SHORT_MONTH_NAMES, SHORT_WEEKDAY_NAMES, weekdayNamed } from './dates';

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
  });
});

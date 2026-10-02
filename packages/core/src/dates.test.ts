import { describe, expect, it } from 'vitest';
import { parseDateInput } from './dates';

describe('date input', () => {
  it('[CMD-14] the do-date picker understands natural language', () => {
    const today = '2026-09-27';
    expect(parseDateInput('tmrw', today)).toBe('2026-09-28');
    expect(parseDateInput('tomorrow', today)).toBe('2026-09-28');
    expect(parseDateInput('next fri', today)).toBe('2026-10-02');
    expect(parseDateInput('in 3 days', today)).toBe('2026-09-30');
    expect(parseDateInput('oct 5', today)).toBe('2026-10-05');
    expect(parseDateInput('today', today)).toBe('2026-09-27');
    expect(parseDateInput('2026-12-24', today)).toBe('2026-12-24');
    expect(parseDateInput('clear', today)).toBeNull();
    expect(parseDateInput('purple', today)).toBeUndefined();
  });

  it('[CMD-21] typed dates are all or nothing, with the past only when asked for', () => {
    const today = '2026-09-28'; // a Monday
    // Words that aren't part of the date: no match rather than a guess.
    expect(parseDateInput('first monday of nov', today)).toBeUndefined();
    expect(parseDateInput('dentist fri', today)).toBeUndefined();
    expect(parseDateInput('fri or sat', today)).toBeUndefined();
    // Allowed extras: a leading on/by/at/due, and a time (dropped).
    expect(parseDateInput('by friday', today)).toBe('2026-10-02');
    expect(parseDateInput('on oct 5', today)).toBe('2026-10-05');
    expect(parseDateInput('due tmrw', today)).toBe('2026-09-29');
    expect(parseDateInput('tomorrow 5pm', today)).toBe('2026-09-29');
    // "the" is optional.
    expect(parseDateInput('day after tomorrow', today)).toBe('2026-09-30');
    expect(parseDateInput('the day after tomorrow', today)).toBe('2026-09-30');
    expect(parseDateInput('day before yesterday', today)).toBe('2026-09-26');
    // The past only when the input points back.
    expect(parseDateInput('last fri', today)).toBe('2026-09-25');
    expect(parseDateInput('2 days ago', today)).toBe('2026-09-26');
    expect(parseDateInput('yesterday', today)).toBe('2026-09-27');
    // Otherwise the next matching date.
    expect(parseDateInput('fri', today)).toBe('2026-10-02');
    expect(parseDateInput('next fri', today)).toBe('2026-10-09');
    expect(parseDateInput('sep 1', today)).toBe('2027-09-01');
    expect(parseDateInput('in 2 weeks', today)).toBe('2026-10-12');
    expect(parseDateInput('10/5', today)).toBe('2026-10-05');
  });
});

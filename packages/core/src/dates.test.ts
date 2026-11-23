import { describe, expect, it } from 'vitest';
import {
  addDays,
  DEFAULT_WEEK_START as MONDAY,
  namedWeekday,
  resolveRelRange,
  startOfNextWeek,
} from '@cinnabar/filter';
import {
  isTimeAlone,
  parseDateInput,
  parseDateTimeInput,
  parseDateTimePhrase,
  parseTimeBox,
  timeBoxEdit,
  timeBoxPick,
  timeBoxZone,
  waitsForBox,
  withTimeBox,
} from './dates';
import { parseQuickEntry } from './quick-entry';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { NOT_TIMES, WRITTEN_TIMES } from './testing';

describe('a date typed with a time (ADR 200 decision 9)', () => {
  it('[CMD-21] the picker keeps a time typed with the date, in either form, as typed; a time alone names no day (today’s date, `dated: false`)', () => {
    const today = FIXTURE_TODAY; // Sunday 27 September
    const read = (text: string) => parseDateTimeInput(text, today, MONDAY);
    expect(read('fri 5pm')).toEqual({ date: '2026-10-02', time: '17:00', dated: true });
    expect(read('tomorrow 5:30 pm')).toEqual({ date: '2026-09-28', time: '17:30', dated: true });
    expect(read('oct 5 17:00')).toEqual({ date: '2026-10-05', time: '17:00', dated: true });
    expect(read('5pm')).toEqual({ date: today, time: '17:00', dated: false });
    expect(read('9am')).toEqual({ date: today, time: '09:00', dated: false }); // chrono alone would take tomorrow's 9 am
    expect(read('9:00')).toEqual({ date: today, time: '09:00', dated: false });
    expect(read('next week 5pm')).toEqual({ date: startOfNextWeek(today, MONDAY), time: '17:00', dated: true });
    expect(read('tomorrow')).toEqual({ date: '2026-09-28', time: null, dated: true });
    expect(read('clear')).toBeNull();
    // Q-H: a bare hour isn't a time, and all-or-nothing still holds.
    expect(read('tomorrow at 4')).toBeUndefined();
    expect(parseDateInput('tomorrow at 4', today, MONDAY)).toBeUndefined(); // a date property's picker reads the line alike, then drops the time
    expect(parseDateInput('tomorrow 5pm', today, MONDAY)).toBe('2026-09-28');
    expect(read('fri noon')).toEqual({ date: '2026-10-02', time: '12:00', dated: true });
    expect(read('midnight')).toBeUndefined(); // its day is ambiguous (D106): 12am or 0:00 with the day
    // Quick entry's reading names a day: a time alone, or a bare hour, isn't a date there ([CMD-38]).
    expect(parseDateTimePhrase('fri 5pm', today, MONDAY)).toEqual({ date: '2026-10-02', time: '17:00', dated: true });
    expect(parseDateTimePhrase('5pm', today, MONDAY)).toBeUndefined();
    expect(parseDateTimePhrase('fri at 4', today, MONDAY)).toBeUndefined();
    expect(parseDateTimePhrase('fri', today, MONDAY)).toEqual({ date: '2026-10-02', time: null, dated: true });
    expect(read('dentist 5pm')).toBeUndefined();
  });
  it('[CMD-21] [DATA-47] a time alone, in each written form, dotted ones too (R-389), names no day', () => {
    const today = FIXTURE_TODAY;
    const alone = (text: string) => {
      const r = parseDateTimeInput(text, today, MONDAY);
      return !!r && isTimeAlone(r);
    };
    for (const [t, time] of WRITTEN_TIMES)
      expect([alone(t), parseDateTimeInput(t, today, MONDAY)?.time], t).toEqual([true, time]);
    for (const t of [...NOT_TIMES, 'fri 5pm', 'tomorrow']) expect(alone(t), t).toBe(false);
  });
});

describe('the date picker’s time box (ADR 200 decision 10)', () => {
  const box = (text: string) => parseTimeBox(text, FIXTURE_TODAY, MONDAY);
  it('[CMD-57] reads a time alone in either form, and a bare hour; empty is no time; a day or other words are not a time', () => {
    expect(box('9')).toBe('09:00');
    expect(box('17')).toBe('17:00');
    expect(box('0')).toBe('00:00');
    expect(box('9pm')).toBe('21:00');
    expect(box('9:30')).toBe('09:30');
    expect(box('5:30 pm')).toBe('17:30');
    expect(box('12am')).toBe('00:00');
    expect(box(' noon ')).toBe('12:00');
    expect(box('')).toBeNull();
    expect(box('  ')).toBeNull();
    for (const no of ['24', '25', '9:75', 'fri 5pm', 'tomorrow', 'midnight', 'none', 'soon', '123'])
      expect(box(no), no).toBeUndefined();
    // Every form the line reads as a time alone, the box reads too; and what it refuses, but the bare hour the box takes (Q-H).
    for (const [t, time] of WRITTEN_TIMES) expect(box(t), t).toBe(time);
    for (const no of NOT_TIMES.filter((t) => t !== '5')) expect(box(no), no).toBeUndefined();
  });
  it('[CMD-57] Q-N: changed means its reading changed since it opened, so the time shown in 12-hour form is unchanged', () => {
    const edit = (text: string, opened: string) => timeBoxEdit(text, opened, FIXTURE_TODAY, MONDAY);
    expect(edit('5:00 pm', '5:00 pm')).toEqual({ reads: true });
    expect(edit('17:00', '5:00 pm')).toEqual({ reads: true });
    expect(edit('17', '17:00')).toEqual({ reads: true });
    expect(edit('9', '17:00')).toEqual({ reads: true, time: '09:00' });
    expect(edit('', '17:00')).toEqual({ reads: true, time: null }); // emptied: the time is cleared
    expect(edit('', '')).toEqual({ reads: true }); // several tasks' box opens empty: left so, nothing is sent
    expect(edit('9', '')).toEqual({ reads: true, time: '09:00' });
    expect(edit('soon', '17:00')).toEqual({ reads: false });
  });
});

describe('date input', () => {
  it('[CMD-14] the do-date picker understands natural language', () => {
    const today = FIXTURE_TODAY;
    expect(parseDateInput('tmrw', today, MONDAY)).toBe('2026-09-28');
    expect(parseDateInput('tomorrow', today, MONDAY)).toBe('2026-09-28');
    expect(parseDateInput('next fri', today, MONDAY)).toBe('2026-10-02');
    expect(parseDateInput('in 3 days', today, MONDAY)).toBe('2026-09-30');
    expect(parseDateInput('oct 5', today, MONDAY)).toBe('2026-10-05');
    expect(parseDateInput('today', today, MONDAY)).toBe(FIXTURE_TODAY);
    expect(parseDateInput('2026-12-24', today, MONDAY)).toBe('2026-12-24');
    expect(parseDateInput('2026-02-31', today, MONDAY)).toBeUndefined(); // a date that doesn't exist (ADR 073: isIsoDate, not a regex)
    expect(parseDateInput('clear', today, MONDAY)).toBeNull();
    expect(parseDateInput('purple', today, MONDAY)).toBeUndefined();
  });

  it('[CMD-21] typed dates are all or nothing, with the past only when asked for', () => {
    const today = '2026-09-28'; // a Monday
    // Words that aren't part of the date: no match rather than a guess.
    expect(parseDateInput('first monday of nov', today, MONDAY)).toBeUndefined();
    expect(parseDateInput('dentist fri', today, MONDAY)).toBeUndefined();
    expect(parseDateInput('fri or sat', today, MONDAY)).toBeUndefined();
    // Allowed extras: a leading on/by/at/due, and a time (dropped).
    expect(parseDateInput('by friday', today, MONDAY)).toBe('2026-10-02');
    expect(parseDateInput('on oct 5', today, MONDAY)).toBe('2026-10-05');
    expect(parseDateInput('due tmrw', today, MONDAY)).toBe('2026-09-29');
    expect(parseDateInput('tomorrow 5pm', today, MONDAY)).toBe('2026-09-29');
    // "the" is optional.
    expect(parseDateInput('day after tomorrow', today, MONDAY)).toBe('2026-09-30');
    expect(parseDateInput('the day after tomorrow', today, MONDAY)).toBe('2026-09-30');
    expect(parseDateInput('day before yesterday', today, MONDAY)).toBe('2026-09-26');
    // The past only when the input points back.
    expect(parseDateInput('last fri', today, MONDAY)).toBe('2026-09-25');
    expect(parseDateInput('2 days ago', today, MONDAY)).toBe('2026-09-26');
    expect(parseDateInput('yesterday', today, MONDAY)).toBe('2026-09-27'); // arch-exception(fixture-date-literal): the answer for a Monday, not the fixture's day
    // Otherwise the next matching date.
    expect(parseDateInput('fri', today, MONDAY)).toBe('2026-10-02');
    expect(parseDateInput('next fri', today, MONDAY)).toBe('2026-10-09');
    expect(parseDateInput('sep 1', today, MONDAY)).toBe('2027-09-01');
    expect(parseDateInput('in 2 weeks', today, MONDAY)).toBe('2026-10-12');
    expect(parseDateInput('10/5', today, MONDAY)).toBe('2026-10-05');
  });

  it('[CMD-21] [FILT-26] "next fri" and "last fri" name the day the filter names, every day of a week and every week start (ADR 221)', () => {
    const names = ['mon', 'tuesday', 'wed', 'thurs', 'friday', 'sat', 'sun']; // `thurs`: a spelling only chrono reads (review F1 of a1852af)
    for (const weekStart of [1, 6, 7])
      for (let i = 0; i < 7; i += 1) {
        const today = addDays('2026-09-28', i);
        names.forEach((name, d) => {
          const at = `${name} on ${today}, weeks from ${weekStart}`;
          expect(parseDateInput(`next ${name}`, today, weekStart), at).toBe(
            namedWeekday(today, d + 1, 'next_week', weekStart),
          );
          expect(parseDateInput(`last ${name}`, today, weekStart), at).toBe(
            namedWeekday(today, d + 1, 'last', weekStart),
          );
          expect(parseDateInput(name, today, weekStart), at).toBe(namedWeekday(today, d + 1, 'coming', weekStart));
        });
      }
    expect(parseDateInput('next fri', '2026-10-03', 1)).toBe('2026-10-09'); // a Saturday: the Friday of next week
    for (const spelling of ['thu', 'thur', 'thurs', 'thursday', 'Thurs'])
      expect(parseDateInput(`next ${spelling}`, '2026-11-22', 7), spelling).toBe('2026-12-03'); // weeks from Sunday
  });

  it('[CMD-21] "next week" and "last week" start on the week start, as the filter’s next_week does (ADR 072)', () => {
    // Every combination of today (Mon 28 Sep … Sun 4 Oct) and week start (1 = Monday … 7 = Sunday).
    for (let d = 0; d < 7; d++) {
      const today = addDays('2026-09-28', d);
      for (let weekStart = 1; weekStart <= 7; weekStart++) {
        const at = `${today}, week start ${weekStart}`;
        const [nextWeek] = resolveRelRange('next_week', { today, weekStart });
        const [thisWeek] = resolveRelRange('this_week', { today, weekStart });
        expect(startOfNextWeek(today, weekStart), at).toBe(nextWeek);
        expect(parseDateInput('next week', today, weekStart), at).toBe(nextWeek);
        expect(parseDateInput('Next Week 5pm', today, weekStart), at).toBe(nextWeek); // a time is dropped
        expect(parseDateInput('last week', today, weekStart), at).toBe(addDays(thisWeek, -7));
        expect(parseQuickEntry('Plan due next week', { properties: [], today, weekStart }).values.due_date, at).toBe(
          nextWeek,
        );
        expect(parseDateTimePhrase('next week 5pm', today, weekStart), at).toMatchObject({
          date: nextWeek,
          time: '17:00',
        }); // [CMD-39] a date and its time, any date's ([PROP-27])
      }
    }
  });

  it('[CMD-21] other phrases keep their reading whatever the week start (a day’s name follows it: the test above)', () => {
    const today = '2026-10-03'; // a Saturday
    for (let weekStart = 1; weekStart <= 7; weekStart++) {
      expect(parseDateInput('tomorrow', today, weekStart)).toBe('2026-10-04');
      expect(parseDateInput('day after tomorrow', today, weekStart)).toBe('2026-10-05');
      expect(parseDateInput('next month', today, weekStart)).toBe('2026-11-03');
      expect(parseDateInput('in 2 weeks', today, weekStart)).toBe('2026-10-17');
      expect(parseDateInput('next weekend', today, weekStart)).toBe('2026-10-10');
      expect(parseDateInput('the next week', today, weekStart)).toBeUndefined(); // [CMD-21] "the" isn't a filler word
    }
  });
});

describe('what the date picker sends with its time box (ADR 200 decision 10; R-452)', () => {
  const fri = { kind: 'date', date: '2026-10-02' } as const;
  it('[CMD-57] a date picked takes the box’s time only when the box changed, and only where the line typed no time of its own', () => {
    expect(withTimeBox(fri, { reads: true })).toEqual(fri); // Q-N: unchanged, nothing sent
    expect(withTimeBox(fri, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' });
    expect(withTimeBox(fri, { reads: true, time: null })).toEqual({ ...fri, time: null }); // emptied: cleared
    expect(withTimeBox({ ...fri, time: '17:00' }, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '17:00' }); // `fri 5pm` keeps its own
    expect(withTimeBox({ kind: 'clear' }, { reads: true, time: '09:00' })).toEqual({ kind: 'clear' });
  });
  it('[CMD-57] Enter in the box takes what the line typed, with the box’s time when it changed; nothing typed, the time alone (review F1 of 96571b5)', () => {
    const fri5 = { ...fri, time: '17:00' };
    expect(timeBoxPick(fri, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' });
    expect(timeBoxPick(fri, { reads: true })).toEqual(fri);
    expect(timeBoxPick(fri5, { reads: true })).toEqual(fri5); // `fri 5pm` in the line, the box untouched: 17:00 kept
    expect(timeBoxPick(fri5, { reads: true, time: '09:00' })).toEqual({ ...fri, time: '09:00' }); // the box changed: Enter there sets its time
    expect(timeBoxPick(fri5, { reads: true, time: null })).toEqual({ ...fri, time: null }); // No time
    expect(timeBoxPick({ kind: 'time', time: '17:00' }, { reads: true })).toEqual({ kind: 'time', time: '17:00' }); // `5pm` in the line
    expect(timeBoxPick({ kind: 'time', time: '17:00' }, { reads: true, time: '09:00' })).toEqual({
      kind: 'time',
      time: '09:00',
    });
    expect(timeBoxPick({ kind: 'clear' }, { reads: true, time: '09:00' })).toEqual({ kind: 'clear' }); // `clear` typed: cleared, the group with it
    expect(timeBoxPick(null, { reads: true, time: '09:00' })).toEqual({ kind: 'time', time: '09:00' });
    expect(timeBoxPick(null, { reads: true, time: null })).toEqual({ kind: 'time', time: null }); // No time
    expect(timeBoxPick(null, { reads: true })).toBeNull();
    expect(timeBoxPick(fri, { reads: false })).toBeNull();
  });
  it('[CMD-57] a date pick waits while the box isn’t a time; one with its own time, a time alone or a clear doesn’t (review F2 of 96571b5)', () => {
    expect(waitsForBox(fri, { reads: false })).toBe(true);
    expect(waitsForBox(fri, { reads: true })).toBe(false);
    expect(waitsForBox({ ...fri, time: '17:00' }, { reads: false })).toBe(false);
    expect(waitsForBox({ kind: 'time', time: '17:00' }, { reads: false })).toBe(false);
    expect(waitsForBox({ kind: 'clear' }, { reads: false })).toBe(false);
  });
  it('[CMD-57] D110: the box names the zone its time was set in only while it reads as it opened (review F2 of 99a015a)', () => {
    expect(timeBoxZone({ reads: true }, 'Asia/Kolkata')).toBe('Asia/Kolkata');
    expect(timeBoxZone({ reads: true, time: '09:00' }, 'Asia/Kolkata')).toBeNull(); // typed: set in this device's zone
    expect(timeBoxZone({ reads: true, time: null }, 'Asia/Kolkata')).toBeNull();
    expect(timeBoxZone({ reads: false }, 'Asia/Kolkata')).toBeNull();
    expect(timeBoxZone({ reads: true }, undefined)).toBeNull();
  });
});

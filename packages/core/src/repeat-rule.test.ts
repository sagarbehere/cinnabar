import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { readRule, writeRule, type RepeatRule } from './repeat-rule';
import { ruleArb } from './arbitraries';

const never = null;

describe('the closed rule set', () => {
  it('[DATA-52] the types hold only the closed set', () => {
    // @ts-expect-error a weekly rule names at least one day
    const noDays: RepeatRule = { freq: 'weekly', interval: 1, weekStart: 'MO', days: [], end: never };
    // @ts-expect-error a daily rule has no days
    const dailyDays: RepeatRule = { freq: 'daily', interval: 1, days: ['MO'], end: never };
    // @ts-expect-error an end is a count or a date, not both
    const both: RepeatRule = { freq: 'daily', interval: 1, end: { kind: 'count', count: 5, date: '2026-12-31' } };
    const mixed: RepeatRule = {
      freq: 'monthly',
      interval: 1,
      // @ts-expect-error a monthly rule is on days of the month or on one weekday, not both
      on: { kind: 'days', days: [1], nth: 2, weekday: 'TU' },
      end: never,
    };
    const sixth: RepeatRule = {
      freq: 'monthly',
      interval: 1,
      // @ts-expect-error an ordinal weekday is 1st to 5th or the last
      on: { kind: 'weekday', nth: 6, weekday: 'TU' },
      end: never,
    };
    expect([noDays, dailyDays, both, mixed, sixth]).toHaveLength(5);
  });

  it.each<[string, RepeatRule]>([
    ['FREQ=DAILY', { freq: 'daily', interval: 1, end: never }],
    ['FREQ=DAILY;INTERVAL=3', { freq: 'daily', interval: 3, end: never }],
    [
      'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE',
      { freq: 'weekly', interval: 1, weekStart: 'MO', days: ['MO', 'WE'], end: never },
    ],
    [
      'FREQ=WEEKLY;WKST=SU;BYDAY=SU,WE',
      { freq: 'weekly', interval: 1, weekStart: 'SU', days: ['SU', 'WE'], end: never },
    ],
    [
      'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU',
      { freq: 'weekly', interval: 2, weekStart: 'MO', days: ['TU'], end: never },
    ],
    [
      'FREQ=MONTHLY;BYMONTHDAY=15,-1',
      { freq: 'monthly', interval: 1, on: { kind: 'days', days: [15, -1] }, end: never },
    ],
    [
      'FREQ=MONTHLY;BYDAY=-1FR',
      { freq: 'monthly', interval: 1, on: { kind: 'weekday', nth: -1, weekday: 'FR' }, end: never },
    ],
    [
      'FREQ=MONTHLY;INTERVAL=3;BYDAY=2TU',
      { freq: 'monthly', interval: 3, on: { kind: 'weekday', nth: 2, weekday: 'TU' }, end: never },
    ],
    [
      'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=3',
      { freq: 'yearly', interval: 1, month: 3, on: { kind: 'day', day: 3 }, end: never },
    ],
    [
      'FREQ=YEARLY;INTERVAL=4;BYMONTH=2;BYMONTHDAY=29',
      { freq: 'yearly', interval: 4, month: 2, on: { kind: 'day', day: 29 }, end: never },
    ],
    // ADR 210: a numbered workday, its days Monday first; a numbered weekday of a month in the year
    [
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
      {
        freq: 'monthly',
        interval: 1,
        on: { kind: 'workday', nth: -1, days: ['MO', 'TU', 'WE', 'TH', 'FR'] },
        end: never,
      },
    ],
    [
      'FREQ=MONTHLY;INTERVAL=2;BYDAY=MO,TU,WE,TH,SU;BYSETPOS=1',
      {
        freq: 'monthly',
        interval: 2,
        on: { kind: 'workday', nth: 1, days: ['MO', 'TU', 'WE', 'TH', 'SU'] },
        end: never,
      },
    ],
    [
      'FREQ=YEARLY;BYMONTH=11;BYDAY=4TH',
      { freq: 'yearly', interval: 1, month: 11, on: { kind: 'weekday', nth: 4, weekday: 'TH' }, end: never },
    ],
    [
      'FREQ=YEARLY;INTERVAL=2;BYMONTH=5;BYDAY=-1MO',
      { freq: 'yearly', interval: 2, month: 5, on: { kind: 'weekday', nth: -1, weekday: 'MO' }, end: never },
    ],
    ['FREQ=DAILY;COUNT=5', { freq: 'daily', interval: 1, end: { kind: 'count', count: 5 } }],
    [
      'FREQ=WEEKLY;WKST=MO;BYDAY=FR;UNTIL=20261231',
      { freq: 'weekly', interval: 1, weekStart: 'MO', days: ['FR'], end: { kind: 'until', date: '2026-12-31' } },
    ],
  ])('[DATA-52] %s is read, and written back the same', (text, rule) => {
    expect(readRule(text)).toEqual(rule);
    expect(writeRule(rule)).toBe(text);
  });

  it.each<[unknown, string]>([
    ['FREQ=DAILY;INTERVAL=1', 'an interval of 1 is written as none'],
    ['FREQ=DAILY;INTERVAL=02', 'a number with a leading zero'],
    ['FREQ=DAILY;INTERVAL=1000', 'an interval over 999'],
    ['FREQ=DAILY;INTERVAL=0', 'an interval of 0'],
    ['freq=daily', 'lower case'],
    ['RRULE:FREQ=DAILY', 'a property name'],
    ['FREQ=DAILY;', 'an empty part'],
    ['FREQ=DAILY;FREQ=DAILY', 'a part twice'],
    ['FREQ=HOURLY', 'another frequency'],
    ['FREQ=DAILY;BYHOUR=9', 'another part'],
    ['FREQ=DAILY;BYDAY=MO', 'a day on a daily rule'],
    ['FREQ=WEEKLY;BYDAY=MO', 'a weekly rule without its week start'],
    ['FREQ=WEEKLY;BYDAY=MO;WKST=MO', 'parts out of order'],
    ['FREQ=WEEKLY;WKST=MO', 'a weekly rule without a day'],
    ['FREQ=WEEKLY;WKST=MO;BYDAY=MO,MO', 'a day twice'],
    ['FREQ=WEEKLY;WKST=MO;BYDAY=WE,MO', 'days out of week order'],
    ['FREQ=WEEKLY;WKST=SU;BYDAY=MO,SU', 'days out of the week start’s order'],
    ['FREQ=WEEKLY;WKST=MO;BYDAY=1MO', 'an ordinal on a weekly day'],
    ['FREQ=WEEKLY;WKST=XX;BYDAY=MO', 'no weekday'],
    ['FREQ=MONTHLY', 'a monthly rule without a day'],
    ['FREQ=MONTHLY;WKST=MO;BYMONTHDAY=1', 'a week start on a monthly rule'],
    ['FREQ=MONTHLY;BYMONTHDAY=-1,15', 'the last day before another'],
    ['FREQ=MONTHLY;BYMONTHDAY=0', 'day 0'],
    ['FREQ=MONTHLY;BYMONTHDAY=32', 'day 32'],
    ['FREQ=MONTHLY;BYMONTHDAY=-2', 'a day counted from the end but the last'],
    ['FREQ=MONTHLY;BYMONTHDAY=1;BYDAY=2TU', 'both kinds of monthly day'],
    ['FREQ=MONTHLY;BYDAY=2TU,3TU', 'two ordinal weekdays'],
    ['FREQ=MONTHLY;BYDAY=TU', 'a monthly weekday without an ordinal'],
    ['FREQ=MONTHLY;BYDAY=6TU', 'a sixth weekday'],
    ['FREQ=MONTHLY;BYDAY=+2TU', 'a signed ordinal'],
    ['FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30', 'a day February can’t have'],
    ['FREQ=YEARLY;BYMONTHDAY=3;BYMONTH=3', 'the month after its day'],
    ['FREQ=YEARLY;BYMONTH=13;BYMONTHDAY=1', 'month 13'],
    ['FREQ=YEARLY;BYMONTH=3', 'a yearly rule without its day'],
    ['FREQ=MONTHLY;BYDAY=SU,MO,TU;BYSETPOS=1', 'a numbered workday’s days not Monday first'],
    ['FREQ=MONTHLY;BYDAY=WE;BYSETPOS=5', 'a position among one weekday: that is `BYDAY=5WE` (review F6 of 23b7af7)'],
    ['FREQ=MONTHLY;BYDAY=MO,MO;BYSETPOS=1', 'a numbered workday’s day twice'],
    ['FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=6', 'a sixth workday'],
    ['FREQ=MONTHLY;BYDAY=MO,TU;BYSETPOS=-2', 'a workday counted from the end but the last'],
    ['FREQ=MONTHLY;BYDAY=1MO,TU;BYSETPOS=1', 'an ordinal among a numbered workday’s days'],
    ['FREQ=MONTHLY;BYMONTHDAY=1;BYSETPOS=1', 'a position among days of the month'],
    ['FREQ=MONTHLY;BYSETPOS=1;BYDAY=MO,TU', 'a position before its days'],
    ['FREQ=YEARLY;BYMONTH=11;BYDAY=TH', 'a yearly weekday without an ordinal'],
    ['FREQ=YEARLY;BYMONTH=11;BYDAY=4TH;BYMONTHDAY=26', 'both kinds of yearly day'],
    ['FREQ=YEARLY;BYDAY=4TH', 'a yearly weekday without its month'],
    ['FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=-1', 'a yearly last day'],
    ['FREQ=DAILY;COUNT=5;UNTIL=20261231', 'both ends'],
    ['FREQ=DAILY;COUNT=0', 'a count of 0'],
    ['FREQ=DAILY;UNTIL=20261231T000000Z', 'a time in the end'],
    ['FREQ=DAILY;UNTIL=20260230', 'an end that isn’t a date'],
    ['', 'nothing'],
    [42, 'a number'],
    [null, 'null'],
    [{ rule: 'FREQ=DAILY' }, 'an object'],
  ])('[DATA-52] %j can’t be read: %s', (text) => {
    expect(readRule(text)).toBeUndefined();
  });

  it('[DATA-52] every rule of the closed set is written, and read back as it was', () => {
    fc.assert(
      fc.property(ruleArb, (rule) => {
        const text = writeRule(rule);
        expect(readRule(text)).toEqual(rule);
      }),
      { numRuns: 500 },
    );
  });

  it('[DATA-52] a rule text changed by one character is refused, or is another rule written exactly so', () => {
    fc.assert(
      fc.property(ruleArb, fc.nat(), fc.constantFrom(...'=;,-0123456789ADEFMORSTUWY'), (rule, at, ch) => {
        const text = writeRule(rule);
        const i = at % text.length;
        const changed = text.slice(0, i) + ch + text.slice(i + 1);
        const read = readRule(changed);
        if (read !== undefined) expect(writeRule(read)).toBe(changed);
      }),
      { numRuns: 500 },
    );
  });
});

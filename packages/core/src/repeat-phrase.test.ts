import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { lenientPhraseArb, repeatArb } from './arbitraries';
import {
  formatRepeat,
  longDayName,
  parseRepeat,
  weekRows,
  type PhraseContext,
  type TypedRepeat,
} from './repeat-phrase';
import { DEFAULT_WORKDAYS, writeRule } from './repeat-rule';

/** Tuesday 10 Nov 2026, weeks from Monday. */
const ctx: PhraseContext = { today: '2026-11-10', weekStart: 1, workdays: DEFAULT_WORKDAYS, day: '2026-11-10' };

/** The rule's text, `from` and anchor a phrase reads as, and its canonical form; undefined when it isn't a repeat. */
function read(text: string, c: PhraseContext = ctx) {
  const r = parseRepeat(text, c);
  return r && { rule: writeRule(r.rule), from: r.from, anchor: r.anchor, canonical: formatRepeat(r, ctx.workdays) };
}
const plain = (rule: string, canonical: string) => ({ rule, from: 'schedule', anchor: null, canonical });

describe('repeat phrases', () => {
  it('[CMD-59] a typed phrase never names `from do`: a stored do anchor is written with no `from`', () => {
    // @ts-expect-error what a phrase reads has no do anchor (D126)
    const typed: TypedRepeat = { rule: { freq: 'daily', interval: 1, end: null }, from: 'schedule', anchor: 'do' };
    expect(typed).toBeDefined();
    expect(
      formatRepeat(
        { rule: { freq: 'daily', interval: 1, end: null }, from: 'schedule', anchor: 'do' },
        DEFAULT_WORKDAYS,
      ),
    ).toBe('every day');
  });

  it.each<[string, string, string]>([
    ['every day', 'FREQ=DAILY', 'every day'],
    ['every 3 days', 'FREQ=DAILY;INTERVAL=3', 'every 3 days'],
    ['every 1 day', 'FREQ=DAILY', 'every day'],
    ['every weekday', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,FR', 'every workday'],
    ['every workday', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,FR', 'every workday'],
    ['every mon, tue, wed, thu and fri', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,FR', 'every workday'],
    [
      'every month on the last workday',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1',
      'every month on the last workday',
    ],
    [
      'every month on the first weekday',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1',
      'every month on the 1st workday',
    ],
    [
      'every 3 months on the 2nd workday',
      'FREQ=MONTHLY;INTERVAL=3;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=2',
      'every 3 months on the 2nd workday',
    ],
    [
      'every month on the last of sun, mon, tue, wed and thu',
      'FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,SU;BYSETPOS=-1',
      'every month on the last of Mon, Tue, Wed, Thu and Sun',
    ],
    [
      'every year on the 4th thursday in november',
      'FREQ=YEARLY;BYMONTH=11;BYDAY=4TH',
      'every year on the 4th Thu of Nov',
    ],
    [
      'every 2 years on the last mon of may',
      'FREQ=YEARLY;INTERVAL=2;BYMONTH=5;BYDAY=-1MO',
      'every 2 years on the last Mon of May',
    ],
    ['every mon', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', 'every Mon'],
    ['every mon, wed and fri', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE,FR', 'every Mon, Wed and Fri'],
    ['every mon, wed, and fri', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,WE,FR', 'every Mon, Wed and Fri'],
    ['Every Friday and Monday', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO,FR', 'every Mon and Fri'],
    ['every week on sat', 'FREQ=WEEKLY;WKST=MO;BYDAY=SA', 'every Sat'],
    ['every week', 'FREQ=WEEKLY;WKST=MO;BYDAY=TU', 'every Tue'],
    ['every 2 weeks on tue', 'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU', 'every 2 weeks on Tue'],
    ['every 2 weeks', 'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=TU', 'every 2 weeks on Tue'],
    [
      'every 2 weeks on mon, tue, wed, thu and fri',
      'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO,TU,WE,TH,FR',
      'every 2 weeks on Mon, Tue, Wed, Thu and Fri',
    ],
    ['every sun and wed', 'FREQ=WEEKLY;WKST=MO;BYDAY=WE,SU', 'every Wed and Sun'],
    ['every mon and mon', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', 'every Mon'],
    ['every month on the 1st', 'FREQ=MONTHLY;BYMONTHDAY=1', 'every month on the 1st'],
    ['every month on the 15th and last day', 'FREQ=MONTHLY;BYMONTHDAY=15,-1', 'every month on the 15th and last day'],
    ['every month on the last day and the 1st', 'FREQ=MONTHLY;BYMONTHDAY=1,-1', 'every month on the 1st and last day'],
    ['every month on the 2nd, 22nd and 23', 'FREQ=MONTHLY;BYMONTHDAY=2,22,23', 'every month on the 2nd, 22nd and 23rd'],
    ['every month on the 31st', 'FREQ=MONTHLY;BYMONTHDAY=31', 'every month on the 31st'],
    [
      'every month on the 11th, 12th and 13th',
      'FREQ=MONTHLY;BYMONTHDAY=11,12,13',
      'every month on the 11th, 12th and 13th',
    ],
    ['every month on the last fri', 'FREQ=MONTHLY;BYDAY=-1FR', 'every month on the last Fri'],
    ['every month on the first saturday', 'FREQ=MONTHLY;BYDAY=1SA', 'every month on the 1st Sat'],
    ['every month on the 5th mon', 'FREQ=MONTHLY;BYDAY=5MO', 'every month on the 5th Mon'],
    ['every 3 months on the 2nd tue', 'FREQ=MONTHLY;INTERVAL=3;BYDAY=2TU', 'every 3 months on the 2nd Tue'],
    ['every month', 'FREQ=MONTHLY;BYMONTHDAY=10', 'every month on the 10th'],
    ['every year on 3 mar', 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=3', 'every year on 3 Mar'],
    ['every year on march 3rd', 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=3', 'every year on 3 Mar'],
    ['every year on the 3rd of march', 'FREQ=YEARLY;BYMONTH=3;BYMONTHDAY=3', 'every year on 3 Mar'],
    ['every 4 years on 29 feb', 'FREQ=YEARLY;INTERVAL=4;BYMONTH=2;BYMONTHDAY=29', 'every 4 years on 29 Feb'],
    ['every year', 'FREQ=YEARLY;BYMONTH=11;BYMONTHDAY=10', 'every year on 10 Nov'],
    ['  EVERY   Mon  ', 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', 'every Mon'],
    ['every day 5 times', 'FREQ=DAILY;COUNT=5', 'every day 5 times'],
    ['every day 1 time', 'FREQ=DAILY;COUNT=1', 'every day 1 time'],
    ['every day until 31 dec', 'FREQ=DAILY;UNTIL=20261231', 'every day until 31 Dec 2026'],
    ['every day until dec 31', 'FREQ=DAILY;UNTIL=20261231', 'every day until 31 Dec 2026'],
    ['every day until 2027-01-31', 'FREQ=DAILY;UNTIL=20270131', 'every day until 31 Jan 2027'],
    ['every day until fri', 'FREQ=DAILY;UNTIL=20261113', 'every day until 13 Nov 2026'],
  ])('[CMD-59] “%s” is %s, written “%s”', (text, rule, canonical) => {
    expect(read(text)).toEqual(plain(rule, canonical));
  });

  it('[CMD-59] after done, the end and the date that repeats, in any order, are written in one', () => {
    const canonical = 'every 2 weeks on Mon and Thu after done until 31 Dec 2026 from due';
    const expected = {
      rule: 'FREQ=WEEKLY;INTERVAL=2;WKST=MO;BYDAY=MO,TH;UNTIL=20261231',
      from: 'completion',
      anchor: 'due',
      canonical,
    };
    expect(read('every 2 weeks on mon and thu after done until 31 dec from due')).toEqual(expected);
    expect(read('every 2 weeks on thu and mon from due until 31 dec after completion')).toEqual(expected);
    expect(read(canonical)).toEqual(expected);
    expect(read('every mon from deadline 3 times')).toEqual({
      rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO;COUNT=3',
      from: 'schedule',
      anchor: 'deadline',
      canonical: 'every Mon 3 times from deadline',
    });
    expect(read('every day after done')).toEqual({
      rule: 'FREQ=DAILY',
      from: 'completion',
      anchor: null,
      canonical: 'every day after done',
    });
  });

  it('[CMD-59] the week start orders the days and is the rule’s; an end without a year is the next on or after today', () => {
    const sunday: PhraseContext = { ...ctx, weekStart: 7 };
    expect(read('every wed and sun', sunday)).toEqual(plain('FREQ=WEEKLY;WKST=SU;BYDAY=SU,WE', 'every Sun and Wed'));
    expect(read('every month on the 1st', sunday)).toEqual(
      plain('FREQ=MONTHLY;BYMONTHDAY=1', 'every month on the 1st'),
    );
    expect(read('every day until 31 dec', { ...ctx, today: '2027-01-05' })?.rule).toBe('FREQ=DAILY;UNTIL=20271231');
    expect(read('every day until 10 nov')?.rule).toBe('FREQ=DAILY;UNTIL=20261110');
    expect(read('every week', { ...ctx, day: '2026-11-15' })?.canonical).toBe('every Sun');
    expect(read('every month', { ...ctx, day: '2026-01-31' })?.canonical).toBe('every month on the 31st');
    expect(read('every year', { ...ctx, day: '2028-02-29' })?.canonical).toBe('every year on 29 Feb');
  });

  it.each([
    '',
    'every',
    'daily',
    'mon',
    'every 0 days',
    'every 1000 days',
    'every 3',
    'every -2 days',
    'every 2.5 days',
    'every mon and',
    'every , mon',
    'every mon on tue',
    'every fortnight',
    'every monday-friday',
    'every week on',
    'every month on',
    'every month on the 32nd',
    'every month on the 0th',
    'every month on the last',
    'every month on the 6th tue',
    'every month on the 2nd tue and 3rd wed',
    'every month on the 1st and last fri',
    'every month on mon',
    'every year on 30 feb',
    'every year on 31 apr',
    'every year on mar',
    'every year on 3 mar and 4 apr',
    'every day after done after done',
    'every day until 31 dec 5 times',
    'every day 5 times 6 times',
    'every day from due from due',
    'every day until',
    'every day until never',
    'every day until none',
    'every day until 30 feb',
    'every day 0 times',
    'every day 1000 times',
    'every day from do',
    'every day from tomorrow',
    'every day until 5pm',
    'every day until noon',
    'every day until 17:00',
    'every day until fri 5pm',
    'every day and',
    'water plants every day',
    'every day.',
    'every day after',
  ])('[CMD-59] “%s” isn’t a repeat', (text) => {
    expect(parseRepeat(text, ctx)).toBeUndefined();
  });

  it('[CMD-59] [DATA-62] ADR 210: `workday` is the Workdays when typed; a rule keeps its days, shown as `workday` only while they are the Workdays', () => {
    const sundayToThursday = { ...ctx, workdays: ['MO', 'TU', 'WE', 'TH', 'SU'] } as const;
    const weekly = parseRepeat('every workday', sundayToThursday);
    expect(weekly && writeRule(weekly.rule)).toBe('FREQ=WEEKLY;WKST=MO;BYDAY=MO,TU,WE,TH,SU');
    expect(weekly && formatRepeat(weekly, sundayToThursday.workdays)).toBe('every workday');
    expect(weekly && formatRepeat(weekly, DEFAULT_WORKDAYS)).toBe('every Mon, Tue, Wed, Thu and Sun'); // D168: the Workdays changed, the rule didn't
    const last = parseRepeat('every month on the last weekday', sundayToThursday);
    expect(last && writeRule(last.rule)).toBe('FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,SU;BYSETPOS=-1');
    const named = last && formatRepeat(last, DEFAULT_WORKDAYS);
    expect(named).toBe('every month on the last of Mon, Tue, Wed, Thu and Sun');
    expect(parseRepeat(named as string, ctx)).toEqual(last); // reads back as the same rule, whatever the Workdays
    expect(parseRepeat('every month on the 6th workday', ctx)).toBeUndefined();
    const one = parseRepeat('every month on the 1st of mon', ctx); // review F6 of 23b7af7: one spelling per rule
    expect(one && writeRule(one.rule)).toBe('FREQ=MONTHLY;BYDAY=1MO');
    const mondays = parseRepeat('every month on the last workday', { ...ctx, workdays: ['MO'] });
    expect(mondays && writeRule(mondays.rule)).toBe('FREQ=MONTHLY;BYDAY=-1MO');
    expect(parseRepeat('every year on the 5th fri of smarch', ctx)).toBeUndefined();
  });

  it('[CMD-59] the canonical form of every repeat of the closed set reads back as it', () => {
    fc.assert(
      fc.property(repeatArb, ({ repeat, context }) => {
        expect(parseRepeat(formatRepeat(repeat, context.workdays), context)).toEqual(repeat);
      }),
      { numRuns: 500 },
    );
  });

  it('[CMD-59] a phrase spelt another way reads as its canonical form, and formatting what was read is stable', () => {
    fc.assert(
      fc.property(lenientPhraseArb, ({ repeat, context, text }) => {
        const read = parseRepeat(text, context);
        expect(read).toEqual(repeat);
        const once = formatRepeat(read as TypedRepeat, context.workdays);
        expect(formatRepeat(parseRepeat(once, context) as TypedRepeat, context.workdays)).toBe(once);
      }),
      { numRuns: 500 },
    );
  });
});

describe('[UI-22] the week’s days from its start', () => {
  it('[UI-22] each day’s code with its whole name, from the week’s first day', () => {
    expect(weekRows(7).slice(0, 2)).toEqual([
      { code: 'SU', name: 'Sunday' },
      { code: 'MO', name: 'Monday' },
    ]);
    expect(weekRows(1).map((d) => d.name)).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ]);
    expect(longDayName('SA')).toBe('Saturday');
  });
});

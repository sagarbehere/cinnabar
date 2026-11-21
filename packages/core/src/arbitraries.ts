// fast-check generators of the closed rule set ([DATA-52]) and its phrases ([CMD-59]) (test support).
import fc from 'fast-check';
import { MONTH_NAMES, WEEKDAY_NAMES } from '@cinnabar/filter';
import { formatRepeat, type PhraseContext, type TypedRepeat } from './repeat-phrase';
import {
  dayInMonth,
  inMonthOrder,
  inWeekOrder,
  REPEAT_MAX,
  sameDays,
  WEEKDAYS,
  type MonthlyOn,
  type Nth,
  type RepeatEnd,
  type RepeatRule,
  type Weekday,
  type Weekdays,
  type YearlyOn,
} from './repeat-rule';

const date = fc
  .date({ min: new Date('2020-01-01T00:00:00Z'), max: new Date('2040-12-31T00:00:00Z'), noInvalidDate: true })
  .map((d) => d.toISOString().slice(0, 10));
/** Mostly small numbers, sometimes any up to the limit. */
const number = fc.oneof(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 1, max: REPEAT_MAX }));
const weekdayArb = fc.constantFrom(...WEEKDAYS);
const end: fc.Arbitrary<RepeatEnd> = fc.oneof(
  fc.constant(null),
  number.map((count) => ({ kind: 'count', count }) as const),
  date.map((d) => ({ kind: 'until', date: d }) as const),
);
const nonEmpty = <T>(xs: T[]) => xs as unknown as readonly [T, ...T[]];
const MONTH_DAYS = [...Array.from({ length: 31 }, (_, i) => i + 1), -1];

const nthArb = fc.constantFrom<Nth>(1, 2, 3, 4, 5, -1);
/** Weekdays, at least one, Monday first, each once: a rule's numbered-workday days, and a context's Workdays. */
const weekdaysArb: fc.Arbitrary<Weekdays> = fc
  .subarray([...WEEKDAYS], { minLength: 1 })
  .map((d) => nonEmpty(inWeekOrder(d, 'MO')));
const monthlyOn: fc.Arbitrary<MonthlyOn> = fc.oneof(
  fc
    .subarray(MONTH_DAYS, { minLength: 1, maxLength: 5 })
    .map((days) => ({ kind: 'days', days: nonEmpty(inMonthOrder(days)) }) as const),
  fc.record({ nth: nthArb, weekday: weekdayArb }).map((w) => ({ kind: 'weekday', ...w }) as const),
  // over one day it is that weekday's rule (review F6 of 23b7af7)
  fc
    .record({ nth: nthArb, days: weekdaysArb.filter((d) => d.length > 1) })
    .map((w) => ({ kind: 'workday', ...w }) as const),
);
const monthDay = fc
  .record({ month: fc.integer({ min: 1, max: 12 }), day: fc.integer({ min: 1, max: 31 }) })
  .filter(({ month, day }) => dayInMonth(month, day));

/** [DATA-52] Any rule of the closed set, as the reader gives it (days in their order, each once). */
export const ruleArb: fc.Arbitrary<RepeatRule> = fc.oneof(
  fc.record({ interval: number, end }).map((r) => ({ freq: 'daily', ...r }) as const),
  fc
    .record({ interval: number, end, weekStart: weekdayArb, days: fc.subarray([...WEEKDAYS], { minLength: 1 }) })
    .map(({ days, ...r }) => ({ freq: 'weekly', ...r, days: nonEmpty(inWeekOrder(days, r.weekStart)) }) as const),
  fc.record({ interval: number, end, on: monthlyOn }).map((r) => ({ freq: 'monthly', ...r }) as const),
  fc
    .record({ interval: number, end, date: monthDay })
    .map(
      ({ date: d, ...r }) =>
        ({ freq: 'yearly', ...r, month: d.month, on: { kind: 'day', day: d.day } as YearlyOn }) as const,
    ),
  fc
    .record({ interval: number, end, month: fc.integer({ min: 1, max: 12 }), nth: nthArb, weekday: weekdayArb })
    .map(
      ({ nth, weekday, ...r }) =>
        ({ freq: 'yearly', ...r, on: { kind: 'weekday', nth, weekday } as YearlyOn }) as const,
    ),
);

/** A rule's own days its context's Workdays may equal, so `workday` is both shown and named across runs. */
const ownDays = (rule: RepeatRule): Weekdays | undefined =>
  rule.freq === 'weekly' ? rule.days : rule.freq === 'monthly' && rule.on.kind === 'workday' ? rule.on.days : undefined;

/**
 * [CMD-59] A typed repeat of the closed set with a context it reads in (a weekly rule's week start is the context's; the
 * Workdays [DATA-62] any days, half the time a rule's own).
 */
export const repeatArb: fc.Arbitrary<{ repeat: TypedRepeat; context: PhraseContext }> = fc
  .record({
    rule: ruleArb,
    from: fc.constantFrom('schedule', 'completion'),
    anchor: fc.constantFrom(null, 'due', 'deadline'),
    today: date,
    day: date,
    weekStart: fc.integer({ min: 1, max: 7 }),
    workdays: weekdaysArb,
    own: fc.boolean(),
  })
  .map(({ rule, from, anchor, today, day, weekStart, workdays, own }) => ({
    repeat: { rule, from, anchor },
    context: {
      today,
      day,
      weekStart: rule.freq === 'weekly' ? WEEKDAYS.indexOf(rule.weekStart) + 1 : weekStart,
      workdays: own ? nonEmpty(inWeekOrder(ownDays(rule) ?? workdays, 'MO')) : workdays,
    },
  }));

/** How a lenient spelling differs from the canonical one. */
const spelling = fc.record({
  whole: fc.boolean(), // `monday`, `march`
  words: fc.boolean(), // `first` for `1st`
  bare: fc.boolean(), // `15` for `15th`
  the: fc.boolean(), // `the` before each day of the month
  serial: fc.boolean(), // `a, b, and c`
  weekOn: fc.boolean(), // `every week on mon`
  monthFirst: fc.boolean(), // `mar 3`
  weekdayWord: fc.boolean(), // `weekday` for `workday`
  inMonth: fc.boolean(), // `the 4th thu in nov`
  completion: fc.boolean(), // `after completion`
  iso: fc.boolean(), // `until 2026-12-31`
  upper: fc.boolean(),
  spaces: fc.boolean(),
  order: fc.shuffledSubarray([0, 1, 2], { minLength: 3, maxLength: 3 }),
});
type Spelling = typeof spelling extends fc.Arbitrary<infer S> ? S : never;

const ORDINAL_WORDS = ['first', 'second', 'third', 'fourth', 'fifth'];
const suffix = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'));
const list = (items: string[], s: Spelling) =>
  items.length > 1
    ? `${items.slice(0, -1).join(', ')}${s.serial && items.length > 2 ? ',' : ''} and ${items.at(-1)}`
    : (items[0] as string);

function lenientRule(rule: RepeatRule, s: Spelling, workdays: Weekdays): string {
  const dayName = (d: Weekday) => {
    const name = WEEKDAY_NAMES[WEEKDAYS.indexOf(d)] as string;
    return s.whole ? name : name.slice(0, 3);
  };
  const every = (unit: string) => (rule.interval === 1 ? `every ${unit}` : `every ${rule.interval} ${unit}s`);
  const nth = (n: number) => (s.bare ? `${n}` : `${n}${suffix(n)}`);
  const ordinal = (n: Nth) => (n === -1 ? 'last' : s.words ? (ORDINAL_WORDS[n - 1] as string) : `${n}${suffix(n)}`);
  switch (rule.freq) {
    case 'daily':
      return every('day');
    case 'weekly': {
      const days = list([...rule.days].reverse().map(dayName), s);
      return rule.interval === 1 && !s.weekOn ? `every ${days}` : `${every('week')} on ${days}`;
    }
    case 'monthly': {
      if (rule.on.kind === 'weekday')
        return `${every('month')} on the ${ordinal(rule.on.nth)} ${dayName(rule.on.weekday)}`;
      if (rule.on.kind === 'workday') {
        const word = s.weekdayWord ? 'weekday' : 'workday';
        const days = sameDays(rule.on.days, workdays)
          ? word
          : `of ${list([...rule.on.days].reverse().map(dayName), s)}`;
        return `${every('month')} on the ${ordinal(rule.on.nth)} ${days}`;
      }
      const days = [...rule.on.days].reverse().map((d) => `${s.the ? 'the ' : ''}${d === -1 ? 'last day' : nth(d)}`);
      return `${every('month')} on ${list(days, s)}`;
    }
    case 'yearly': {
      const month = MONTH_NAMES[rule.month - 1] as string;
      const m = s.whole ? month : month.slice(0, 3);
      if (rule.on.kind === 'weekday')
        return `${every('year')} on the ${ordinal(rule.on.nth)} ${dayName(rule.on.weekday)} ${s.inMonth ? 'in' : 'of'} ${m}`;
      return `${every('year')} on ${s.monthFirst ? `${m} ${nth(rule.on.day)}` : `${nth(rule.on.day)} ${m}`}`;
    }
  }
}

/** [CMD-59] A repeat, its context, and a lenient spelling of it: whole names, word ordinals, pieces in another order, case and spaces. */
export const lenientPhraseArb: fc.Arbitrary<{ repeat: TypedRepeat; context: PhraseContext; text: string }> = fc
  .tuple(repeatArb, spelling)
  .map(([{ repeat, context }, s]) => {
    const { end } = repeat.rule;
    const pieces = [
      repeat.from === 'completion' ? (s.completion ? 'after completion' : 'after done') : '',
      end?.kind === 'count'
        ? `${end.count} ${end.count === 1 ? 'time' : 'times'}`
        : end?.kind === 'until'
          ? `until ${s.iso ? end.date : formatRepeat({ ...repeat, rule: { freq: 'daily', interval: 1, end }, from: 'schedule', anchor: null }, context.workdays).replace('every day until ', '')}`
          : '',
      repeat.anchor ? `from ${repeat.anchor}` : '',
    ];
    const words = [lenientRule(repeat.rule, s, context.workdays), ...s.order.map((i) => pieces[i] as string)]
      .filter(Boolean)
      .join(' ');
    const spaced = s.spaces ? `  ${words.replaceAll(' ', '   ')} ` : words;
    return { repeat, context, text: s.upper ? spaced.toUpperCase() : spaced };
  });

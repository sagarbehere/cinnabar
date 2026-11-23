// [FILT-22] [FILT-23] `now` in a filter (ADR 200 decision 11): what a condition naming it compares each form of a date
// with, worked out once here for the compiler and the reference evaluator, which therefore agree ([FILT-13]).
import {
  filterLeaves,
  isCondition,
  isHourRange,
  isRelNow,
  isRelRange,
  isRelValue,
  isSql,
  movesWithNow,
  type Condition,
  type Filter,
  type HourRange,
  type Op,
} from './ast';
import { addClockMinutes, addDays, instantOf, MINUTE_MS, minuteStart, type IsoDate, type TimeContext } from './dates';
import { dateGroupOf, type FieldInfo } from './fields';
import { scanSql } from './sql';

/** [FILT-09] [FILT-22] `now` truncated to the minute, moved by `minutes`, as epoch ms. */
const nowMs = (time: Pick<TimeContext, 'now'>, minutes = 0): number => minuteStart(time.now) + minutes * MINUTE_MS;

/** [FILT-09] [FILT-22] `now`, truncated to the minute, moved by `minutes`: an instant in the stored form ([DATA-50]). */
export const nowInstant = (time: Pick<TimeContext, 'now'>, minutes = 0): string => instantOf(nowMs(time, minutes));

/** [FILT-22] An instant in the stored form cut to its minute (`2026-11-09T16:00`): how an instant compares with now. */
const minuteText = (instant: string): string => instant.slice(0, 16);

/** A comparison of a value, as text, with a bound by an operator, or with a half-open span `[lo, hi)`. */
export type NowTest =
  | { op: Extract<Op, 'eq' | 'neq' | 'lt' | 'lte' | 'gt' | 'gte'>; v: string }
  | { op: 'span'; lo: string; hi: string }
  | { op: 'outside'; lo: string; hi: string };

/**
 * The test for each form a date's value can take: an instant (a fixed time, a timestamp), a floating date and time
 * (`YYYY-MM-DD HH:MM`, a do time) and an untimed day (`YYYY-MM-DD`).
 */
export interface NowTests {
  instant: NowTest;
  local: NowTest;
  day: NowTest;
}

/**
 * [FILT-22] [FILT-23] The tests of a condition whose value moves with now (`movesWithNow`). Against a moment `T`, each form
 * keeps the condition's operator: an untimed day `D` against `T` is `D` against `T`'s day by the same operator, as its whole
 * day `[start, next start)` makes it (`D < T` ⇔ its end ≤ T ⇔ `D < day(T)`, and likewise for the rest). Against a span
 * `[T0, T1)`, an instant or a floating time falls in it, and a day overlaps it: from `T0`'s day to the day of `T1`'s last
 * moment, so `next 3h` at 21:00 doesn't reach tomorrow.
 */
export function nowTests(c: Condition, time: TimeContext): NowTests {
  const v = c.value;
  if (!isRelValue(v)) throw new Error('A condition on now needs now or a span of hours.');
  const day = (instant: string) => time.localDateTime(instant).slice(0, 10) as IsoDate;
  if (isRelNow(v.rel)) {
    if (c.op !== 'eq' && c.op !== 'neq' && c.op !== 'lt' && c.op !== 'lte' && c.op !== 'gt' && c.op !== 'gte')
      throw new Error(`"${c.op}" can't compare with now.`);
    const t = nowInstant(time, v.rel === 'now' ? 0 : v.rel.nowMinutes);
    return {
      instant: { op: c.op, v: minuteText(t) },
      local: { op: c.op, v: time.localDateTime(t) },
      day: { op: c.op, v: day(t) },
    };
  }
  if (!isRelRange(v.rel) || !isHourRange(v.rel)) throw new Error('A condition on now needs now or a span of hours.');
  const tests = spanTests(v.rel, time, day);
  return { instant: compared(c.op, tests.instant), local: compared(c.op, tests.local), day: compared(c.op, tests.day) };
}

/**
 * [FILT-27] ADR 221 decision 5: a span `[lo, hi)` against an operator: in it (`within`, `=`), outside it (`!=`), before its
 * start (`<`), before its end (`<=`: on or before its last moment), from its end (`>`), from its start (`>=`).
 */
function compared(op: Op, span: NowTest): NowTest {
  if (span.op !== 'span') throw new Error('A span is needed here.');
  const { lo, hi } = span;
  switch (op) {
    case 'within':
    case 'eq':
      return span;
    case 'neq':
      return { op: 'outside', lo, hi };
    case 'lt':
      return { op: 'lt', v: lo };
    case 'lte':
      return { op: 'lt', v: hi };
    case 'gt':
      return { op: 'gte', v: hi };
    case 'gte':
      return { op: 'gte', v: lo };
    default:
      throw new Error(`"${op}" can't compare with a span of hours.`);
  }
}

/** [FILT-22] [FILT-23] The tests of a span of hours from now: half-open, each form's ends worked out from its two instants. */
function spanTests(rel: HourRange, time: TimeContext, day: (instant: string) => IsoDate): NowTests {
  const next = 'nextHours' in rel;
  const minutes = (next ? rel.nextHours : rel.pastHours) * 60;
  const [from, to] = next ? [nowMs(time), nowMs(time, minutes)] : [nowMs(time, -minutes), nowMs(time)];
  const [t0, t1, lastMoment] = [instantOf(from), instantOf(to), instantOf(to - 1)];
  // D120: on the clock, never shorter than its hours, its far end moved out from now (a fall-back's end reads now's time again)
  const [l0, l1] = [time.localDateTime(t0), time.localDateTime(t1)];
  const [far0, far1] = [addClockMinutes(l1, -minutes), addClockMinutes(l0, minutes)];
  return {
    instant: { op: 'span', lo: minuteText(t0), hi: minuteText(t1) },
    local: next ? { op: 'span', lo: l0, hi: l1 > far1 ? l1 : far1 } : { op: 'span', lo: l0 < far0 ? l0 : far0, hi: l1 },
    day: { op: 'span', lo: day(t0), hi: addDays(day(lastMoment), 1) },
  };
}

/** Whether `value` passes `t`: text compared as SQLite compares it. */
export function passes(t: NowTest, value: string): boolean {
  switch (t.op) {
    case 'span':
      return value >= t.lo && value < t.hi;
    case 'outside':
      return value < t.lo || value >= t.hi;
    case 'eq':
      return value === t.v;
    case 'neq':
      return value !== t.v;
    case 'lt':
      return value < t.v;
    case 'lte':
      return value <= t.v;
    case 'gt':
      return value > t.v;
    case 'gte':
      return value >= t.v;
  }
}

const SQL_OPS = { eq: '=', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=' } as const;

/** `t` as SQL over the text expression `expr`, its bounds bound (`bind`). */
export function passesSql(t: NowTest, expr: string, bind: (v: unknown) => string): string {
  if (t.op === 'span') return `(${expr} >= ${bind(t.lo)} AND ${expr} < ${bind(t.hi)})`;
  if (t.op === 'outside') return `(${expr} < ${bind(t.lo)} OR ${expr} >= ${bind(t.hi)})`;
  return `(${expr} ${SQL_OPS[t.op]} ${bind(t.v)})`;
}

/** One form a field's value can take on a row: the columns it reads (all set), joined by a space, and the test it takes. */
export interface NowForm {
  columns: readonly string[];
  test: keyof NowTests;
}

/** [FILT-22] A form's value as its test compares it: an instant by its minute, a floating date and time joined by a space. */
export const formText = (f: NowForm, values: readonly string[]): string =>
  f.test === 'instant' ? minuteText(values.join('')) : values.join(' ');

/** `formText` in SQL, over the form's columns as `quote` writes them. */
export const formSql = (f: NowForm, quote: (column: string) => string): string =>
  f.test === 'instant' ? `substr(${quote(f.columns[0] as string)}, 1, 16)` : f.columns.map(quote).join(" || ' ' || ");

/**
 * [FILT-22] [FILT-23] The forms of a field's value, in the order they are tried: the first whose columns are all set
 * decides, and none set is an empty value, which only `!=` matches ([FILT-16]). A timestamp is an instant; a due date, a
 * deadline or a date property ([PROP-27]) its instant when it has a fixed time, else its day; a do date its date and floating
 * time when it has a time, else its day.
 */
export function nowForms(field: FieldInfo): readonly NowForm[] {
  if (field.type === 'timestamp') return [{ columns: [field.name], test: 'instant' }];
  const day: NowForm = { columns: [field.name], test: 'day' };
  const g = dateGroupOf(field);
  if (g === undefined) return [day];
  return g.at !== undefined
    ? [{ columns: [g.at], test: 'instant' }, day]
    : [{ columns: [field.name, g.time], test: 'local' }, day];
}

/** [UI-100] Whether a filter names `now` anywhere ([FILT-22]): a condition whose value moves with it, or raw SQL using `:now` ([FILT-19]). */
export const namesNow = (f: Filter): boolean =>
  filterLeaves(f).some((leaf) =>
    isSql(leaf)
      ? scanSql(leaf.sql).some((t) => t.kind === 'param' && t.text === ':now')
      : isCondition(leaf) && movesWithNow(leaf.value),
  );

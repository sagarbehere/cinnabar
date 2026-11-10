// [CMD-59] The repeat phrases (ADR 200 decision 39; D126–D130): a lenient reader and the one canonical writer,
// over the closed rule set of [DATA-52].
import { MONTH_NAMES, WEEKDAY_NAMES, weekday, type IsoDate } from '@cinnabar/filter';
import { parseDateInput } from './dates';
import { listText, plural } from './plural';
import { dayInMonth, inMonthOrder, inWeekOrder, REPEAT_MAX, WEEKDAYS, type MonthlyOn, type Nth, type RepeatEnd, type RepeatRule, type Weekday } from './repeat-rule';

/** What the next occurrence counts from (ADR 200 decision 23): the schedule, or the day of completing (`after done`). */
type RepeatFrom = 'schedule' | 'completion';
/** The date that repeats (ADR 200 decision 22). */
type RepeatAnchor = 'do' | 'due' | 'deadline';

/** A repeat to write as a phrase; `anchor` null when the task's dates choose it ([CMD-59], D126). */
export interface Repeat {
  rule: RepeatRule;
  from: RepeatFrom;
  anchor: RepeatAnchor | null;
}

/** [CMD-59] What a phrase reads as: `from due` or `from deadline`, or no anchor (D126: there is no `from do`). */
export interface TypedRepeat extends Repeat {
  anchor: Exclude<RepeatAnchor, 'do'> | null;
}

/** What a phrase is read against: today and the week start ([DATA-27], 1 = Monday), and the date whose day `every week` takes (D130). */
export interface PhraseContext {
  today: IsoDate;
  weekStart: number;
  day: IsoDate;
}

/** [CMD-59] A typed phrase's repeat, or undefined when it isn't one. */
export function parseRepeat(text: string, ctx: PhraseContext): TypedRepeat | undefined {
  const typed = piecesOf(text.trim().toLowerCase().replace(/\s+/g, ' '), ctx);
  const rule = typed && typed.rest.startsWith('every ') ? ruleOf(typed.rest.slice('every '.length), typed.end, ctx) : undefined;
  return typed && rule && { rule, from: typed.from, anchor: typed.anchor };
}

interface Pieces {
  rest: string;
  from: RepeatFrom;
  anchor: TypedRepeat['anchor'];
  end: RepeatEnd;
}

/** `after done`, an end and `from …`, taken from the end of the text in any order, each once; `rest` is the rule. */
function piecesOf(text: string, ctx: PhraseContext): Pieces | undefined {
  const p: Pieces = { rest: text, from: 'schedule', anchor: null, end: null };
  const seen = new Set<string>();
  for (;;) {
    const piece = endPiece(p.rest, ctx);
    if (!piece) return p;
    if (piece === 'unread' || seen.has(piece.kind)) return undefined;
    seen.add(piece.kind);
    p.rest = piece.rest;
    if (piece.kind === 'from') p.from = 'completion';
    if (piece.kind === 'anchor') p.anchor = piece.anchor;
    if (piece.kind === 'end') p.end = piece.end;
  }
}

type Piece = { rest: string } & ({ kind: 'from' } | { kind: 'anchor'; anchor: 'due' | 'deadline' } | { kind: 'end'; end: RepeatEnd });

/** The last piece of the text, if it ends with one; 'unread' when it is one whose value doesn't read. */
function endPiece(text: string, ctx: PhraseContext): Piece | 'unread' | undefined {
  let m = /^(.*) after (?:done|completion)$/.exec(text);
  if (m) return { rest: m[1] as string, kind: 'from' };
  m = /^(.*) from (due|deadline)$/.exec(text);
  if (m) return { rest: m[1] as string, kind: 'anchor', anchor: m[2] as 'due' | 'deadline' };
  m = /^(.*) (\d+) times?$/.exec(text);
  if (m) {
    const count = numberOf(m[2] as string);
    return count === undefined ? 'unread' : { rest: m[1] as string, kind: 'end', end: { kind: 'count', count } };
  }
  m = /^(.*) until (.+)$/.exec(text); // the last `until`: the pieces after it were taken first
  if (!m) return undefined;
  const date = parseDateInput(m[2] as string, ctx.today, ctx.weekStart); // [CMD-14] the next one on or after today (D127)
  return typeof date === 'string' ? { rest: m[1] as string, kind: 'end', end: { kind: 'until', date } } : 'unread';
}

/** An interval or count as typed: 1 to 999. */
function numberOf(text: string): number | undefined {
  const n = Number(text);
  return /^\d+$/.test(text) && n >= 1 && n <= REPEAT_MAX ? n : undefined;
}

const UNIT = /^(?:(\d+) )?(day|week|month|year)s?(?: on (.+))?$/;

function ruleOf(body: string, end: RepeatEnd, ctx: PhraseContext): RepeatRule | undefined {
  const weekStart = WEEKDAYS[ctx.weekStart - 1] as Weekday;
  if (body === 'weekday') return { freq: 'weekly', interval: 1, weekStart, days: nonEmpty(inWeekOrder(WORKDAYS, weekStart)), end };
  const m = UNIT.exec(body);
  if (!m) {
    const days = weekdaysOf(body);
    return days && { freq: 'weekly', interval: 1, weekStart, days: nonEmpty(inWeekOrder(days, weekStart)), end };
  }
  const interval = m[1] === undefined ? 1 : numberOf(m[1]);
  return interval === undefined ? undefined : unitRule(m[2] as string, interval, m[3], { end, weekStart, day: ctx.day });
}

/** `every [N] day|week|month|year [on …]`; without `on`, a week, month or year takes `day`'s (D130). */
function unitRule(unit: string, interval: number, on: string | undefined, { end, weekStart, day }: { end: RepeatEnd; weekStart: Weekday; day: IsoDate }): RepeatRule | undefined {
  switch (unit) {
    case 'day':
      return on === undefined ? { freq: 'daily', interval, end } : undefined;
    case 'week': {
      const days = on === undefined ? [WEEKDAYS[weekday(day) - 1] as Weekday] : weekdaysOf(on);
      return days && { freq: 'weekly', interval, weekStart, days: nonEmpty(inWeekOrder(days, weekStart)), end };
    }
    case 'month': {
      const monthly = on === undefined ? ({ kind: 'days', days: [Number(day.slice(8))] } as const) : monthlyOn(on);
      return monthly && { freq: 'monthly', interval, on: monthly, end };
    }
    default: {
      const date = on === undefined ? { month: Number(day.slice(5, 7)), day: Number(day.slice(8)) } : yearlyOn(on);
      return date && { freq: 'yearly', interval, ...date, end };
    }
  }
}

/** `every weekday`: Monday to Friday. */
const WORKDAYS: readonly Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR'];

const nonEmpty = <T>(xs: T[]): readonly [T, ...T[]] => xs as unknown as readonly [T, ...T[]];

/** Items of a list as typed: `a, b and c`, `a, b, and c`, `a and b`. */
const itemsOf = (text: string): string[] => text.split(/ ?, ?(?:and )?| and /);

/** [CMD-59] Weekday names, short or whole. */
const WEEKDAY_WORDS = new Map<string, Weekday>(WEEKDAY_NAMES.flatMap((n, i) => [[n.toLowerCase(), WEEKDAYS[i] as Weekday], [n.slice(0, 3).toLowerCase(), WEEKDAYS[i] as Weekday]]));
const MONTH_WORDS = new Map<string, number>(MONTH_NAMES.flatMap((n, i) => [[n.toLowerCase(), i + 1], [n.slice(0, 3).toLowerCase(), i + 1]]));

function weekdaysOf(text: string): Weekday[] | undefined {
  const days = itemsOf(text).map((w) => WEEKDAY_WORDS.get(w));
  return days.every((d): d is Weekday => d !== undefined) ? days : undefined;
}

const ORDINAL_WORDS = new Map<string, Nth>([['first', 1], ['second', 2], ['third', 3], ['fourth', 4], ['fifth', 5], ['last', -1]]);
const withoutThe = (text: string): string => text.replace(/^the /, '');

/** A day of the month as typed: `1st`, `15`, `the 31st`; undefined when it isn't one. */
function monthDayOf(text: string): number | undefined {
  const m = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(text);
  const n = Number(m?.[1]);
  return m && n >= 1 && n <= 31 ? n : undefined;
}

/** [CMD-59] A monthly rule's `on …`: one ordinal weekday (`the 2nd tue`, `the last fri`), or days of the month (`the 1st and last day`). */
function monthlyOn(text: string): MonthlyOn | undefined {
  const m = /^(\S+) (\S+)$/.exec(withoutThe(text));
  const weekday = m && WEEKDAY_WORDS.get(m[2] as string);
  if (m && weekday) {
    const word = m[1] as string;
    const nth = ORDINAL_WORDS.get(word) ?? monthDayOf(word);
    return nth !== undefined && (nth === -1 || nth <= 5) ? { kind: 'weekday', nth: nth as Nth, weekday } : undefined;
  }
  const days = itemsOf(text).map((t) => {
    const item = withoutThe(t);
    return item === 'last day' ? -1 : monthDayOf(item);
  });
  return days.every((d): d is number => d !== undefined) ? { kind: 'days', days: nonEmpty(inMonthOrder(days)) } : undefined;
}

/** [CMD-59] A yearly rule's `on …`: `3 mar`, `mar 3`, `the 3rd of march`, a day the month can have. */
function yearlyOn(text: string): { month: number; day: number } | undefined {
  const t = withoutThe(text);
  const m = /^(\S+) (?:of )?([a-z]+)$/.exec(t);
  const dayFirst = m && { day: monthDayOf(m[1] as string), month: MONTH_WORDS.get(m[2] as string) };
  const n = /^([a-z]+) (\S+)$/.exec(t);
  const monthFirst = n && { day: monthDayOf(n[2] as string), month: MONTH_WORDS.get(n[1] as string) };
  const date = dayFirst?.day !== undefined && dayFirst.month !== undefined ? dayFirst : monthFirst;
  return date?.day !== undefined && date.month !== undefined && dayInMonth(date.month, date.day) ? { month: date.month, day: date.day } : undefined;
}

/** "1st", "2nd", "3rd", "11th", "22nd". */
function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  const suffix = teen ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th';
  return `${n}${suffix}`;
}

const dayName = (d: Weekday): string => (WEEKDAY_NAMES[WEEKDAYS.indexOf(d)] as string).slice(0, 3);
const monthName = (m: number): string => (MONTH_NAMES[m - 1] as string).slice(0, 3);
const every = (interval: number, unit: string): string => (interval === 1 ? `every ${unit}` : `every ${interval} ${unit}s`);

/** [CMD-59] The one canonical phrase of a repeat (D128). */
export function formatRepeat(repeat: Repeat): string {
  const { rule } = repeat;
  const parts = [rulePhrase(rule)];
  if (repeat.from === 'completion') parts.push('after done');
  if (rule.end?.kind === 'count') parts.push(plural(rule.end.count, 'time', 'times'));
  if (rule.end?.kind === 'until') parts.push(`until ${dateText(rule.end.date)}`);
  if (repeat.anchor === 'due' || repeat.anchor === 'deadline') parts.push(`from ${repeat.anchor}`);
  return parts.join(' ');
}

/** `31 Dec 2026`. */
const dateText = (d: IsoDate): string => `${Number(d.slice(8))} ${monthName(Number(d.slice(5, 7)))} ${d.slice(0, 4)}`;

function rulePhrase(rule: RepeatRule): string {
  switch (rule.freq) {
    case 'daily':
      return every(rule.interval, 'day');
    case 'weekly': {
      const days = inWeekOrder(rule.days, rule.weekStart);
      if (rule.interval !== 1) return `${every(rule.interval, 'week')} on ${listText(days.map(dayName))}`;
      return inWeekOrder(days, 'MO').join(',') === WORKDAYS.join(',') ? 'every weekday' : `every ${listText(days.map(dayName))}`;
    }
    case 'monthly': {
      const on = rule.on.kind === 'weekday'
        ? `${rule.on.nth === -1 ? 'last' : ordinal(rule.on.nth)} ${dayName(rule.on.weekday)}`
        : listText(inMonthOrder(rule.on.days).map((d) => (d === -1 ? 'last day' : ordinal(d))));
      return `${every(rule.interval, 'month')} on the ${on}`;
    }
    case 'yearly':
      return `${every(rule.interval, 'year')} on ${rule.day} ${monthName(rule.month)}`;
  }
}

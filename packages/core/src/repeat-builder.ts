// [UI-102] The repeat builder (ADR 204 decision 14): its controls, one per part of a phrase, made from a phrase or a
// day and made back into the one canonical phrase ([CMD-59]) that *Repeat* sets, so the builder writes through the
// same command and plan as the picker; the warnings a rule calls for; the dates it can follow.
import {
  builtinName,
  dateParts,
  isoDate,
  monthLength,
  SHORT_MONTH_NAMES,
  startOfWeek,
  weekday,
  WEEKDAY_NAMES,
  type IsoDate,
} from '@cinnabar/filter';
import { ANCHOR_FIELD, type RepeatFrom } from './recurrence';
import { ownGroupOf } from './date-group';
import { anchorDateOf, defaultAnchorOf, parseRepeatFor, type PlanContext } from './repeat-plan';
import { currentRepeat } from './repeat-choices';
import { dayName, formatRepeat, nthText, type TypedRepeat } from './repeat-phrase';
import { nextOccurrence } from './repeat-engine';
import {
  dayInMonth,
  dayParts,
  inMonthOrder,
  nthAmong,
  REPEAT_MAX,
  weekdayCode,
  type Nth,
  type RepeatEnd,
  type RepeatRule,
  type Weekday,
} from './repeat-rule';

/** What the controls are read against: the week start, and the Workdays a workday counts ([DATA-62]). */
type Week = Pick<PlanContext, 'weekStart' | 'workdays'>;
import type { RepeatSubject } from './series-state';
import { plural } from './plural';
import { quotedTitle } from './title-text';

/** [UI-102] Every control of the builder, each kept while another frequency is shown (switching back finds it as it was). */
export interface RepeatControls {
  interval: number;
  freq: RepeatRule['freq'];
  /** A week's days, at least one. */
  weekDays: readonly Weekday[];
  /** ADR 210: days of the month, a numbered weekday, or a numbered workday. */
  monthBy: 'days' | 'weekday' | 'workday';
  /** A month's days, 1 to 31 and -1 (the last day). */
  monthDays: readonly number[];
  /** A numbered workday's own days, as a rule set them (review F1 of 23b7af7); null: the Workdays ([DATA-62]). */
  workDays: readonly Weekday[] | null;
  /** The ordinal of a month's weekday or workday, and of a year's weekday. */
  nth: Nth;
  weekday: Weekday;
  /** ADR 210: a year's date, or a numbered weekday of its month. */
  yearBy: 'date' | 'weekday';
  /** A year's month (1 to 12) and day. */
  month: number;
  day: number;
  from: RepeatFrom;
  /** The date named (`from due`, `from deadline`), or none: the one the task's dates choose ([DATA-53]). */
  anchor: TypedRepeat['anchor'];
  end: 'never' | 'count' | 'until';
  count: number;
  until: IsoDate;
}

/** [UI-102] The builder's title: "Custom repeat for “Water plants”", "Custom repeat for 3 tasks". */
export function builderTitle(subjects: readonly RepeatSubject[]): string {
  const [only] = subjects;
  return `Custom repeat for ${only && subjects.length === 1 ? quotedTitle(only.title) : plural(subjects.length, 'task', 'tasks')}`;
}

/** [UI-102] The controls as a day sets them (`dayParts`, as the picker's suggestions): weekly on its weekday, its day of the month and its weekday of the month, its date in the year. */
export function controlsOn(day: IsoDate): RepeatControls {
  const { y, m, day: date } = dateParts(day);
  const p = dayParts(day); // R-423, D141: as the picker's suggestions read the day (the last day, the last weekday)
  return {
    interval: 1,
    freq: 'weekly',
    weekDays: [p.weekday],
    monthBy: 'days',
    monthDays: [p.monthDay],
    workDays: null,
    nth: p.nth,
    weekday: p.weekday,
    yearBy: 'date',
    month: p.month,
    day: p.day,
    from: 'schedule',
    anchor: null,
    end: 'never',
    count: 10,
    until: isoDate(y + 1, m, Math.min(date, monthLength(y + 1, m))), // a year on (29 Feb: the 28th)
  };
}

/** [UI-102] The controls a phrase's repeat sets, over those `day` sets for the parts it doesn't name. */
function controlsOf(repeat: TypedRepeat, day: IsoDate): RepeatControls {
  const { rule } = repeat;
  const base: RepeatControls = {
    ...controlsOn(day),
    interval: rule.interval,
    freq: rule.freq,
    from: repeat.from,
    anchor: repeat.anchor,
  };
  const ends =
    rule.end?.kind === 'count'
      ? { end: 'count' as const, count: rule.end.count }
      : rule.end?.kind === 'until'
        ? { end: 'until' as const, until: rule.end.date }
        : { end: 'never' as const };
  return { ...base, ...onControls(rule), ...ends };
}

/** The controls a rule's days set. A numbered workday's own days are kept, not shown: the phrase line names them (D168). */
function onControls(rule: RepeatRule): Partial<RepeatControls> {
  switch (rule.freq) {
    case 'daily':
      return {};
    case 'weekly':
      return { weekDays: rule.days };
    case 'monthly':
      if (rule.on.kind === 'days') return { monthBy: 'days', monthDays: rule.on.days };
      if (rule.on.kind === 'weekday') return { monthBy: 'weekday', nth: rule.on.nth, weekday: rule.on.weekday };
      return { monthBy: 'workday', nth: rule.on.nth, workDays: rule.on.days };
    case 'yearly':
      return rule.on.kind === 'day'
        ? { yearBy: 'date', month: rule.month, day: rule.on.day }
        : { yearBy: 'weekday', month: rule.month, nth: rule.on.nth, weekday: rule.on.weekday };
  }
}

/** [UI-102] What the builder's phrase line, typed, sets: the controls of the phrase as the first task reads it ([DATA-53]), or none. */
export function controlsFor(
  subjects: readonly RepeatSubject[],
  phrase: string,
  ctx: PlanContext,
): RepeatControls | undefined {
  const [first] = subjects;
  const typed = first && parseRepeatFor(first, phrase, ctx);
  return first && typed ? controlsOf(typed, anchorDateOf(first, ctx)) : undefined;
}

/**
 * [UI-102] The builder as it opens: on the phrase typed in the picker when it reads, else on the current repeat every task
 * has, else on the date the repeat would follow (the first task's, or today's).
 */
export function builderStart(
  subjects: readonly RepeatSubject[],
  typed: string,
  ctx: PlanContext,
): { controls: RepeatControls; text: string } {
  const current = currentRepeat(subjects, ctx.workdays);
  for (const phrase of [typed, current === 'unreadable' ? null : current]) {
    const controls = phrase ? controlsFor(subjects, phrase, ctx) : undefined;
    if (controls) return { controls, text: phraseOfControls(controls, ctx) ?? phrase ?? '' };
  }
  const [first] = subjects;
  const controls = controlsOn(first ? anchorDateOf(first, ctx) : ctx.clock.today());
  return { controls, text: phraseOfControls(controls, ctx) ?? '' };
}

const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= REPEAT_MAX;

/** [UI-102] The rule the controls give (a refusal while one can't be made: no day, a number out of range), as a phrase reads it. */
export function repeatOfControls(c: RepeatControls, week: Week): TypedRepeat | { problem: string } {
  if (!inRange(c.interval)) return { problem: `Every takes a number from 1 to ${REPEAT_MAX}.` };
  if (c.end === 'count' && !inRange(c.count)) return { problem: `After takes a number from 1 to ${REPEAT_MAX}.` };
  const end: RepeatEnd =
    c.end === 'count' ? { kind: 'count', count: c.count } : c.end === 'until' ? { kind: 'until', date: c.until } : null;
  const ruleOf = (): RepeatRule | string => {
    const { interval } = c;
    switch (c.freq) {
      case 'daily':
        return { freq: 'daily', interval, end };
      case 'weekly': {
        const [first, ...rest] = c.weekDays;
        return first
          ? { freq: 'weekly', interval, weekStart: weekdayCode(week.weekStart) as Weekday, days: [first, ...rest], end }
          : 'Pick at least one day.';
      }
      case 'monthly': {
        if (c.monthBy === 'weekday')
          return { freq: 'monthly', interval, on: { kind: 'weekday', nth: c.nth, weekday: c.weekday }, end };
        if (c.monthBy === 'workday')
          return { freq: 'monthly', interval, on: nthAmong(c.nth, c.workDays ?? week.workdays), end };
        const [first, ...rest] = inMonthOrder(c.monthDays);
        return first !== undefined
          ? { freq: 'monthly', interval, on: { kind: 'days', days: [first, ...rest] }, end }
          : 'Pick at least one day of the month.';
      }
      case 'yearly':
        if (c.yearBy === 'weekday')
          return {
            freq: 'yearly',
            interval,
            month: c.month,
            on: { kind: 'weekday', nth: c.nth, weekday: c.weekday },
            end,
          };
        return dayInMonth(c.month, c.day)
          ? { freq: 'yearly', interval, month: c.month, on: { kind: 'day', day: c.day }, end }
          : 'That month has no such day.';
    }
  };
  const rule = ruleOf();
  return typeof rule === 'string' ? { problem: rule } : { rule, from: c.from, anchor: c.anchor };
}

/** [UI-102] The phrase the controls write on the phrase line, or none while they make no rule. */
export function phraseOfControls(c: RepeatControls, week: Week): string | undefined {
  const repeat = repeatOfControls(c, week);
  return 'problem' in repeat ? undefined : formatRepeat(repeat, week.workdays);
}

/** [UI-102] The builder's *Which* choices for a monthly weekday: the 1st to the 5th, and the last (R-428: the phrase's ordinals). */
export const NTH_CHOICES: readonly { n: RepeatControls['nth']; label: string }[] = ([1, 2, 3, 4, 5, -1] as const).map(
  (n) => ({ n, label: n === -1 ? 'Last' : nthText(n) }),
);

/** [UI-102] A warning under the builder, and the change that answers it, if one does. */
export interface RepeatWarning {
  text: string;
  fix?: { label: string; controls: RepeatControls };
}

type Rule<F extends RepeatRule['freq']> = Extract<RepeatRule, { freq: F }>;

/** A day of the month some months lack (the 29th to the 31st), answered by the last day. */
function shortMonths(rule: Rule<'monthly'>, c: RepeatControls): RepeatWarning[] {
  if (rule.on.kind !== 'days') return [];
  const short = Math.max(...rule.on.days);
  if (short <= 28) return [];
  const kept = c.monthDays.filter((d) => d <= 28 && d !== -1);
  return [
    {
      text: `Months without a ${nthText(short)} are skipped.`,
      fix: { label: 'Use the last day instead', controls: { ...c, monthDays: [...kept, -1] } },
    },
  ];
}

/** A 5th weekday, which some months lack, answered by the last; in a year, of its month (ADR 210). */
function fifthWeekday(rule: Rule<'monthly' | 'yearly'>, c: RepeatControls): RepeatWarning[] {
  if (rule.on.kind !== 'weekday' || rule.on.nth !== 5) return [];
  const name = dayName(rule.on.weekday);
  const text =
    rule.freq === 'yearly'
      ? `Years without a 5th ${name} in ${SHORT_MONTH_NAMES[rule.month - 1]} are skipped.`
      : `Months without a 5th ${name} are skipped.`;
  return [{ text, fix: { label: `Use the last ${name} instead`, controls: { ...c, nth: -1 } } }];
}

/** ADR 204 Q8: several weeks counted after done, whose next date, done today, falls in this very week. */
function sameWeek(rule: Rule<'weekly'>, ctx: PlanContext): RepeatWarning[] {
  if (rule.interval === 1) return [];
  const today = ctx.clock.today();
  const next = nextOccurrence(rule, today, today);
  if (!next || startOfWeek(next.date, ctx.weekStart) !== startOfWeek(today, ctx.weekStart)) return [];
  return [
    {
      text: `Done on a ${WEEKDAY_NAMES[weekday(today) - 1]}, the next one is that week’s ${WEEKDAY_NAMES[weekday(next.date) - 1]}.`,
    },
  ];
}

/**
 * [UI-102] What the rule calls for saying before it is set: a day of the month some months lack, 29 Feb, a 5th weekday,
 * and a rule of several weeks counted after done whose next date, done today, falls in this week (ADR 204 Q8).
 */
export function repeatWarnings(c: RepeatControls, ctx: PlanContext): RepeatWarning[] {
  const repeat = repeatOfControls(c, ctx);
  if ('problem' in repeat) return [];
  const { rule } = repeat;
  switch (rule.freq) {
    case 'monthly':
      return [...shortMonths(rule, c), ...fifthWeekday(rule, c)];
    case 'yearly':
      return rule.on.kind === 'day' && rule.month === 2 && rule.on.day === 29
        ? [{ text: 'Years without 29 Feb are skipped.' }]
        : fifthWeekday(rule, c);
    case 'weekly':
      return repeat.from === 'completion' ? sameWeek(rule, ctx) : [];
    case 'daily':
      return [];
  }
}

/** [UI-102] *Repeats*: a date the builder can follow, as `anchor` names it, and its words. */
export interface AnchorChoice {
  anchor: TypedRepeat['anchor'];
  label: string;
  /** The choice the controls hold (R-422, D142): the one drawn as chosen. */
  on: boolean;
}

/**
 * [UI-102] The dates the builder offers to follow: the one each task follows when none is named (its field's name when
 * every task's is the same, else "each one's date"), then the due date and the deadline when every task has one, and the
 * date the controls name (`named`) whether the tasks have it or not (R-422, D142: Q6 gives it the first occurrence). Exactly
 * one is `on`: the date named, or the tasks' own when none is named or the one named is what they follow anyway.
 */
export function anchorChoices(subjects: readonly RepeatSubject[], named: TypedRepeat['anchor']): AnchorChoice[] {
  const defaults = new Set(subjects.map(defaultAnchorOf));
  const [one] = defaults;
  const sameAsOwn = (a: NonNullable<TypedRepeat['anchor']>) => defaults.size === 1 && one === a;
  const offered = (['due', 'deadline'] as const).filter(
    (a) =>
      !sameAsOwn(a) && (a === named || subjects.every((s) => ownGroupOf(ANCHOR_FIELD[a], s.effective).date !== null)),
  );
  const ownOn = named === null || sameAsOwn(named);
  const own: AnchorChoice = {
    anchor: null,
    label: defaults.size === 1 && one ? builtinName(ANCHOR_FIELD[one]).toLowerCase() : 'each one’s date',
    on: ownOn,
  };
  return [
    own,
    ...offered.map((a) => ({
      anchor: a,
      label: builtinName(ANCHOR_FIELD[a]).toLowerCase(),
      on: !ownOn && a === named,
    })),
  ];
}

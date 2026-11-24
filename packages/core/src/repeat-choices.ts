// [UI-102] What the repeat picker offers and says (ADR 204 decisions 12 and 13): the current repeat, the suggestions
// from the date a repeat would follow, and the line that says what setting a phrase would do, worked out by the plan
// the write follows (`repeatPlan`; docs/architecture.md §2: a preview of a write calls the function the write uses).
import { builtinName, dateParts, formatDayDate, type IsoDate } from '@cinnabar/filter';
import { plural } from './plural';
import { ANCHOR_FIELD, readRecurrence } from './recurrence';
import { anchorDateOf, datesMove, phraseForAll, repeatPlan, type PlanContext, type RepeatPlan } from './repeat-plan';
import { formatRepeat } from './repeat-phrase';
import { weekdaysIn } from './repeat-engine';
import { dayParts, nthAmong, weekdayCode, type Nth, type RepeatRule, type Weekday, type Weekdays } from './repeat-rule';
import { seriesState, type RepeatSubject } from './series-state';
import { quotedTitle } from './title-text';
import { valueSetText } from './commands/change-words';

/** A date as the picker's lines show it: filter's day text, as of the plan's today. */
const dayText = (ctx: PlanContext, date: IsoDate): string => formatDayDate(date, ctx.clock.today());

/** [UI-102] A phrase as a row shows it: capitalised ("Every Mon"). */
export const repeatLabel = (phrase: string): string => phrase.charAt(0).toUpperCase() + phrase.slice(1);

/**
 * [UI-102] The repeat every one of the tasks has, as it is shown ([CMD-59]); 'unreadable' when every one's can't be read;
 * null when one has none, or they differ.
 */
export function currentRepeat(subjects: readonly RepeatSubject[], workdays: Weekdays): string | 'unreadable' | null {
  const each = subjects.map((s) => {
    const stored = readRecurrence(s.recurrence);
    return stored === null || stored === 'unreadable' ? stored : formatRepeat(stored, workdays);
  });
  const [first] = each;
  return first !== undefined && each.every((p) => p === first) ? first : null;
}

const SCHEDULE = { from: 'schedule', anchor: null } as const;
const phraseOf = (rule: RepeatRule, workdays: Weekdays): string => formatRepeat({ rule, ...SCHEDULE }, workdays);

/** [UI-102] The suggestions that name no day: what several tasks are offered, each on its own day ([DATA-53]). */
const DAY_FREE = ['every day', 'every workday', 'every week', 'every month', 'every year'] as const;

/** [UI-102] D169: the first (1) or last (-1) of its month's Workdays that `day` is, if either. */
function workdayPlace(day: IsoDate, workdays: Weekdays): Nth | undefined {
  const { y, m, day: date } = dateParts(day);
  const days = weekdaysIn(y, m, workdays);
  return days[0] === date ? 1 : days.at(-1) === date ? -1 : undefined;
}

/**
 * [UI-102] The phrases suggested for a task whose repeat would follow `day` (ADR 204 decision 13): every day, every workday,
 * its weekday, its day of the month (the last day on a month's last), its weekday of the month (the last on a 5th), its day
 * of the year, its weekday of its month in the year, and on its month's first or last workday that workday (D169).
 * [CMD-43] Quick entry's `/repeat` offers them from today.
 */
export function suggestionsOn(day: IsoDate, week: { weekStart: number; workdays: Weekdays }): string[] {
  const p = dayParts(day);
  const end = null;
  const phrase = (rule: RepeatRule) => phraseOf(rule, week.workdays);
  const place = workdayPlace(day, week.workdays);
  const all = [
    'every day',
    'every workday',
    phrase({ freq: 'weekly', interval: 1, weekStart: weekdayCode(week.weekStart) as Weekday, days: [p.weekday], end }),
    phrase({ freq: 'monthly', interval: 1, on: { kind: 'days', days: [p.monthDay] }, end }),
    phrase({ freq: 'monthly', interval: 1, on: { kind: 'weekday', nth: p.nth, weekday: p.weekday }, end }),
    phrase({ freq: 'yearly', interval: 1, month: p.month, on: { kind: 'day', day: p.day }, end }),
    phrase({
      freq: 'yearly',
      interval: 1,
      month: p.month,
      on: { kind: 'weekday', nth: p.nth, weekday: p.weekday },
      end,
    }),
    ...(place === undefined ? [] : [phrase({ freq: 'monthly', interval: 1, on: nthAmong(place, week.workdays), end })]),
  ];
  return [...new Set(all)]; // review F2 of 23b7af7: one Workday makes `every workday` its weekday's phrase too
}

/** [UI-102] The suggested phrases: from the one task's anchor date (or today's), or for several those that name no day. */
export function repeatSuggestions(subjects: readonly RepeatSubject[], ctx: PlanContext): string[] {
  const [only] = subjects;
  return only && subjects.length === 1 ? suggestionsOn(anchorDateOf(only, ctx), ctx) : [...DAY_FREE];
}

/** [UI-102] *Skip this one*'s hint for one task: the date it would move to ("next Wed 18 Nov"); none for several, or none to move to. */
export function skipHint(subjects: readonly RepeatSubject[], ctx: PlanContext): string | undefined {
  const [only] = subjects;
  const state = only && subjects.length === 1 ? seriesState(only, ctx.clock) : undefined;
  return state?.kind === 'moves' ? `next ${dayText(ctx, state.next)}` : undefined;
}

/**
 * [UI-102] What the line above the list says: a phrase that can be set, with the row that sets it (`label`), or one that
 * can't, muted, with nothing to pick.
 */
export type RepeatPreview = { reads: true; label: string; lines: string[] } | { reads: false; lines: string[] };

/** [UI-102] The picker's title: "Repeat “Water plants”", "Repeat 3 tasks". */
export function repeatTitle(subjects: readonly RepeatSubject[]): string {
  const [only] = subjects;
  return only && subjects.length === 1
    ? `Repeat ${quotedTitle(only.title)}`
    : `Repeat ${plural(subjects.length, 'task', 'tasks')}`;
}

type SetPlan = Extract<RepeatPlan, { ok: true; same: false }>;

/** "Every 2 weeks on Tue · Tue 17 Nov, Tue 1 Dec, Tue 15 Dec"; after done, the first and how the rest are counted. */
function datesLine(plan: SetPlan, day: (d: IsoDate) => string, workdays: Weekdays): string {
  const { repeat } = plan;
  const dates =
    repeat.from === 'schedule'
      ? plan.occurrences.map(day).join(', ')
      : `${day(plan.first)}, then ${phraseOf({ ...repeat.rule, end: null }, workdays)} after each completion`;
  return `${repeatLabel(formatRepeat(repeat, workdays))} · ${dates}`;
}

/**
 * ADR 229 decision 3: the date setting the repeat gives or moves, as its toast will say it, "Do date → Tue 17 Nov"
 * (`valueSetText`); nothing when the anchor's date stays.
 */
function moveLine(plan: SetPlan, day: (d: IsoDate) => string): string | undefined {
  if (plan.from.date === plan.first) return undefined;
  return valueSetText(builtinName(ANCHOR_FIELD[plan.repeat.anchor]), day(plan.first));
}

/**
 * [UI-102] What setting `phrase` on the tasks would do, before it is set: one task, the phrase as shown, its next dates and
 * the date it moves; several, the phrase (or what was typed, "each on its own day", when it gives them different rules) and
 * how many dates move; the first task refused, its words, muted. Null with nothing typed.
 */
export function repeatPreview(
  subjects: readonly RepeatSubject[],
  phrase: string,
  ctx: PlanContext,
): RepeatPreview | null {
  if (!phrase.trim()) return null;
  const day = (d: IsoDate) => dayText(ctx, d);
  const plans = subjects.map((s) => repeatPlan(s, phrase, ctx));
  const refused = plans.find((p) => !p.ok);
  if (refused && !refused.ok) return { reads: false, lines: [refused.problem] };
  const ok = plans.filter((p): p is Extract<RepeatPlan, { ok: true }> => p.ok);
  const [only] = ok;
  if (only && ok.length === 1) {
    const label = repeatLabel(formatRepeat(only.repeat, ctx.workdays));
    if (only.same) return { reads: true, label, lines: [`Already repeats ${formatRepeat(only.repeat, ctx.workdays)}`] };
    const move = moveLine(only, day);
    return { reads: true, label, lines: [datesLine(only, day, ctx.workdays), ...(move ? [move] : [])] };
  }
  const all = phraseForAll(
    ok.map((p) => formatRepeat(p.repeat, ctx.workdays)),
    phrase,
  );
  const label = repeatLabel(all.phrase);
  const head = all.eachOwnDay ? `${label} · each on its own day` : label;
  const moved = ok.filter((p): p is SetPlan => !p.same && datesMove(p)).length;
  const tail = moved ? ` · ${plural(moved, 'date moves', 'dates move')}` : '';
  return { reads: true, label, lines: [head, `${plural(ok.length, 'task', 'tasks')}${tail}`] };
}

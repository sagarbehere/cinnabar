// [UI-102] What the repeat picker offers and says (ADR 204 decisions 12 and 13): the current repeat, the suggestions
// from the date a repeat would follow, and the line that says what setting a phrase would do, worked out by the plan
// the write follows (`repeatPlan`; docs/architecture.md §2: a preview of a write calls the function the write uses).
import { addDays, builtinName, dateParts, weekday, type IsoDate } from '@cinnabar/filter';
import { plural } from './plural';
import { ANCHOR_FIELD, readRecurrence } from './recurrence';
import { anchorDateOf, repeatPlan, type PlanContext, type RepeatPlan } from './repeat-plan';
import { formatRepeat } from './repeat-phrase';
import { weekdayCode, type Nth, type RepeatRule, type Weekday } from './repeat-rule';
import { seriesState, type RepeatSubject } from './series-state';
import { quotedTitle } from './title-text';

/** [UI-102] A phrase as a row shows it: capitalised ("Every Mon"). */
export const repeatLabel = (phrase: string): string => phrase.charAt(0).toUpperCase() + phrase.slice(1);

/**
 * [UI-102] The repeat every one of the tasks has, as it is shown ([CMD-59]); 'unreadable' when every one's can't be read;
 * null when one has none, or they differ.
 */
export function currentRepeat(subjects: readonly RepeatSubject[]): string | 'unreadable' | null {
  const each = subjects.map((s) => {
    const stored = readRecurrence(s.recurrence);
    return stored === null || stored === 'unreadable' ? stored : formatRepeat(stored);
  });
  const [first] = each;
  return first !== undefined && each.every((p) => p === first) ? first : null;
}

const SCHEDULE = { from: 'schedule', anchor: null } as const;
const phraseOf = (rule: RepeatRule): string => formatRepeat({ rule, ...SCHEDULE });

/** [UI-102] The suggestions that name no day: what several tasks are offered, each on its own day ([DATA-53]). */
const DAY_FREE = ['every day', 'every weekday', 'every week', 'every month', 'every year'] as const;

/**
 * [UI-102] The phrases suggested for a task whose repeat would follow `day` (ADR 204 decision 13): every day, every weekday,
 * its weekday, its day of the month (the last day on a month's last), its weekday of the month (the last on a 5th), its day of the year.
 */
function suggestionsOn(day: IsoDate, weekStart: number): string[] {
  const { m, day: date } = dateParts(day);
  const code = weekdayCode(weekday(day)) as Weekday;
  const lastDay = dateParts(addDays(day, 1)).day === 1;
  const nth = Math.ceil(date / 7);
  const end = null;
  return [
    'every day',
    'every weekday',
    phraseOf({ freq: 'weekly', interval: 1, weekStart: weekdayCode(weekStart) as Weekday, days: [code], end }),
    phraseOf({ freq: 'monthly', interval: 1, on: { kind: 'days', days: [lastDay ? -1 : date] }, end }),
    phraseOf({ freq: 'monthly', interval: 1, on: { kind: 'weekday', nth: (nth === 5 ? -1 : nth) as Nth, weekday: code }, end }),
    phraseOf({ freq: 'yearly', interval: 1, month: m, day: date, end }),
  ];
}

/** [UI-102] The suggested phrases: from the one task's anchor date (or today's), or for several those that name no day. */
export function repeatSuggestions(subjects: readonly RepeatSubject[], ctx: PlanContext): string[] {
  const [only] = subjects;
  return only && subjects.length === 1 ? suggestionsOn(anchorDateOf(only, ctx), ctx.weekStart) : [...DAY_FREE];
}

/** [UI-102] *Skip this one*'s hint for one task: the date it would move to ("next Wed 18 Nov"); none for several, or none to move to. */
export function skipHint(subjects: readonly RepeatSubject[], ctx: PlanContext, formatDate: (d: IsoDate) => string): string | undefined {
  const [only] = subjects;
  const state = only && subjects.length === 1 ? seriesState(only, ctx.clock) : undefined;
  return state?.kind === 'moves' ? `next ${formatDate(state.next)}` : undefined;
}

/**
 * [UI-102] What the line above the list says: a phrase that can be set, with the row that sets it (`label`), or one that
 * can't, muted, with nothing to pick.
 */
export type RepeatPreview = { reads: true; label: string; lines: string[] } | { reads: false; lines: string[] };

/** [UI-102] The picker's title: "Repeat “Water plants”", "Repeat 3 tasks". */
export function repeatTitle(subjects: readonly RepeatSubject[]): string {
  const [only] = subjects;
  return only && subjects.length === 1 ? `Repeat ${quotedTitle(only.title)}` : `Repeat ${plural(subjects.length, 'task', 'tasks')}`;
}

type SetPlan = Extract<RepeatPlan, { ok: true; same: false }>;

/** "Every 2 weeks on Tue · Tue 17 Nov, Tue 1 Dec, Tue 15 Dec"; after done, the first and how the rest are counted. */
function datesLine(plan: SetPlan, formatDate: (d: IsoDate) => string): string {
  const { repeat } = plan;
  const dates = repeat.from === 'schedule'
    ? plan.occurrences.map(formatDate).join(', ')
    : `${formatDate(plan.first)}, then ${phraseOf({ ...repeat.rule, end: null })} after each completion`;
  return `${repeatLabel(formatRepeat(repeat))} · ${dates}`;
}

/** "Do date moves to Tue 17 Nov", "Due date set to Tue 1 Dec" (it had none); nothing when the anchor's date stays. */
function moveLine(plan: SetPlan, formatDate: (d: IsoDate) => string): string | undefined {
  const field = builtinName(ANCHOR_FIELD[plan.repeat.anchor]);
  if (plan.from.date === null) return `${field} set to ${formatDate(plan.first)}`;
  return plan.from.date === plan.first ? undefined : `${field} moves to ${formatDate(plan.first)}`;
}

const moves = (plan: SetPlan): boolean => plan.from.date !== plan.first;

/**
 * [UI-102] What setting `phrase` on the tasks would do, before it is set: one task, the phrase as shown, its next dates and
 * the date it moves; several, the phrase (or what was typed, "each on its own day", when it gives them different rules) and
 * how many dates move; the first task refused, its words, muted. Null with nothing typed.
 */
export function repeatPreview(subjects: readonly RepeatSubject[], phrase: string, ctx: PlanContext, formatDate: (d: IsoDate) => string): RepeatPreview | null {
  if (!phrase.trim()) return null;
  const plans = subjects.map((s) => repeatPlan(s, phrase, ctx));
  const refused = plans.find((p) => !p.ok);
  if (refused && !refused.ok) return { reads: false, lines: [refused.problem] };
  const ok = plans.filter((p): p is Extract<RepeatPlan, { ok: true }> => p.ok);
  const [only] = ok;
  if (only && ok.length === 1) {
    const label = repeatLabel(formatRepeat(only.repeat));
    if (only.same) return { reads: true, label, lines: [`Already repeats ${formatRepeat(only.repeat)}`] };
    const move = moveLine(only, formatDate);
    return { reads: true, label, lines: [datesLine(only, formatDate), ...(move ? [move] : [])] };
  }
  const phrases = new Set(ok.map((p) => formatRepeat(p.repeat)));
  const [one] = phrases;
  const typed = phrase.trim().replace(/\s+/g, ' ');
  const label = phrases.size === 1 && one !== undefined ? repeatLabel(one) : typed;
  const head = phrases.size === 1 ? label : `${typed} · each on its own day`;
  const moved = ok.filter((p): p is SetPlan => !p.same && moves(p)).length;
  const tail = moved ? ` · ${plural(moved, 'date moves', 'dates move')}` : '';
  return { reads: true, label, lines: [head, `${plural(ok.length, 'task', 'tasks')}${tail}`] };
}

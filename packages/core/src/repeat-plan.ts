// [DATA-53] Setting a repeat (ADR 204 decisions 2–6): what a phrase gives one task, worked out before anything is written,
// over what `tasks_v` reads of the task (its own dates and those it inherits). `setRepeat` writes what it says; a preview
// shows the same (docs/architecture.md §2: a preview of a write calls the function the write uses).
import { addDays, DATE_WORDS, daysBetween, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import { anchorToday, dateGroup, editedGroups, ownGroupOf, shiftedDates, type OwnGroup } from './date-group';
import {
  ANCHOR_FIELD,
  readRecurrence,
  repeatDoneOf,
  storedRecurrence,
  type RepeatAnchor,
  type StoredRepeat,
} from './recurrence';
import { firstOccurrence, nextOccurrence } from './repeat-engine';
import { formatRepeat, parseRepeat, type TypedRepeat } from './repeat-phrase';
import { writeRule, type RepeatRule, type Weekdays } from './repeat-rule';
import type { RepeatSubject } from './series-state';
import { quotedTitle } from './title-text';
import { doneWord, reopenWord } from './commands/task-words';

/** [CMD-60] A repeat typed for a new task: the phrase as typed, and the time typed at its end, the time of the date it repeats. */
export interface NewRepeat {
  phrase: string;
  time: string | null;
}

/** What the clock and the settings give a plan: today, and the week start ([DATA-27], 1 = Monday). */
export interface PlanContext {
  clock: Pick<Clock, 'now' | 'today'>;
  weekStart: number;
  /** [DATA-62] What `workday` means, in a phrase read or shown. */
  workdays: Weekdays;
}

/** The anchor's group a plan starts from: the task's own, or the one it inherits (then written as its own), or none. */
interface AnchorGroup extends OwnGroup {
  inherited: boolean;
}

/** [DATA-53] What setting a repeat does to one task: refused, the same repeat (nothing written), or the repeat set. */
export type RepeatPlan =
  | { ok: false; problem: string }
  | { ok: true; same: true; repeat: StoredRepeat }
  | {
      ok: true;
      same: false;
      repeat: StoredRepeat;
      /** The anchor's group before: its date null when it had none. */
      from: AnchorGroup;
      /** Its first occurrence: the date the anchor gets. */
      first: IsoDate;
      /** Whether the count is kept (the same `COUNT`, or neither has one). */
      keepCount: boolean;
      /** The first three occurrences (for a repeat counted on schedule; after done, the first alone). */
      occurrences: IsoDate[];
    };

/** [UI-102] The picker's row that opens the builder, which the sentence below names (R-469). */
export const CUSTOM_REPEAT = 'Custom…';
/** [DATA-53] The phrase that isn't a repeat, as the picker says it ([UI-102]). */
const NOT_A_REPEAT = `Not a repeat: try “every mon” or ${CUSTOM_REPEAT}`;

const NONE: AnchorGroup = { date: null, time: null, zone: null, inherited: false };

/** [DATA-53] The anchor's group: the task's own, else the one it inherits, else none. */
function anchorGroup(s: RepeatSubject, anchor: RepeatAnchor): AnchorGroup {
  const field = ANCHOR_FIELD[anchor];
  const own = ownGroupOf(field, s.own);
  if (own.date !== null) return { ...own, inherited: false };
  const effective = ownGroupOf(field, s.effective);
  return effective.date === null ? NONE : { ...effective, inherited: true };
}

const ORDER: readonly RepeatAnchor[] = DATE_WORDS; // [DATA-53]'s order, the catalogue's (R-460)

/** [DATA-53] The anchor: the date the phrase names, else the first own date (do, due, deadline), else the first inherited one, else do. */
function anchorOf(s: RepeatSubject, named: TypedRepeat['anchor']): RepeatAnchor {
  if (named !== null) return named;
  const own = ORDER.find((a) => ownGroupOf(ANCHOR_FIELD[a], s.own).date !== null);
  return own ?? ORDER.find((a) => ownGroupOf(ANCHOR_FIELD[a], s.effective).date !== null) ?? 'do';
}

/** [DATA-53] Whether a plan moves the anchor's date: it had one, and the first occurrence is another (a date it had none of is set, not moved). */
export const datesMove = (plan: Extract<RepeatPlan, { ok: true; same: false }>): boolean =>
  plan.from.date !== null && plan.from.date !== plan.first;

/**
 * [UI-102] [UI-104] The phrase several tasks get from what was typed: their one phrase as shown, or, when it gives them
 * different rules (each on its own day, [DATA-53]), the text typed, its spaces made single.
 */
export function phraseForAll(phrases: Iterable<string>, typed: string): { phrase: string; eachOwnDay: boolean } {
  const all = new Set(phrases);
  const [one] = all;
  return all.size === 1 && one !== undefined
    ? { phrase: one, eachOwnDay: false }
    : { phrase: typed.trim().replace(/\s+/g, ' '), eachOwnDay: true };
}

/** [DATA-53] The date a repeat with no `from` would follow on `s`: its anchor's (decision 3), or today's when it has none. */
export const anchorDateOf = (s: RepeatSubject, ctx: PlanContext): IsoDate =>
  anchorGroup(s, anchorOf(s, null)).date ?? ctx.clock.today();

/** [CMD-59] [DATA-53] A phrase as `s` reads it (decision 2): `every week` takes the day of the date it names, or would follow. */
export const parseRepeatFor = (s: RepeatSubject, phrase: string, ctx: PlanContext): TypedRepeat | undefined =>
  parseRepeat(phrase, {
    today: ctx.clock.today(),
    weekStart: ctx.weekStart,
    workdays: ctx.workdays,
    day: (named) => anchorGroup(s, anchorOf(s, named)).date ?? ctx.clock.today(),
  });

/** [DATA-53] The date a repeat with no `from` follows on `s`, by its field: do, due or deadline (decision 3). */
export const defaultAnchorOf = (s: RepeatSubject): RepeatAnchor => anchorOf(s, null);

const countOf = (rule: RepeatRule): number | null => (rule.end?.kind === 'count' ? rule.end.count : null);
const sameRepeat = (a: StoredRepeat, b: StoredRepeat): boolean =>
  writeRule(a.rule) === writeRule(b.rule) && a.from === b.from && a.anchor === b.anchor;

/**
 * [DATA-53] The first three occurrences from `first`, no more than `left` (the `COUNT` not yet used); after done, the next
 * depends on the day of completing: the first alone.
 */
function occurrencesFrom(repeat: StoredRepeat, first: IsoDate, left: number): IsoDate[] {
  const out = [first];
  while (repeat.from === 'schedule' && out.length < Math.min(3, left)) {
    const last = out[out.length - 1] as IsoDate;
    const next = nextOccurrence(repeat.rule, last, addDays(last, 1));
    if (next === null) break;
    out.push(next.date);
  }
  return out;
}

/**
 * [DATA-53] Where the first occurrence is looked for: the anchor's date; on or after today too for a repeat on schedule set
 * on a task that had none (Q9: an overdue task starts from today, while a changed repeat keeps its overdue date); today
 * when the anchor has no date.
 */
function searchFrom(group: AnchorGroup, repeat: StoredRepeat, isNew: boolean, ctx: PlanContext): IsoDate {
  if (group.date === null) return ctx.clock.today();
  if (repeat.from !== 'schedule' || !isNew) return group.date;
  const today = anchorToday(group.zone, ctx.clock);
  return today > group.date ? today : group.date;
}

/**
 * [DATA-53] D152: the date after the first, as completing the task on its first date would find it: on schedule, the next
 * after it ([DATA-54]); counted from completion, the next from that day ([DATA-55]), the same call (review F1 of 1178230).
 * A repeat counted from completion and completed on another day may still find none: a 29 Feb every 4 years after done,
 * completed on 1 Mar 2027, finds no date in the ten years (2031 and 2035 have no 29 Feb) and ends there, as [DATA-54] says.
 */
const secondOccurrence = (repeat: StoredRepeat, first: IsoDate) => nextOccurrence(repeat.rule, first, first);

/**
 * [DATA-53] What setting the repeat `phrase` reads as does to the task `s` (ADR 204 decisions 2–6): the anchor it repeats,
 * its first occurrence (on or after the anchor's date; on or after today too for a repeat on schedule set on a task that
 * had none, Q9, or when the anchor has no date), whether the count is kept; the same repeat as stored writes nothing.
 */
export function repeatPlan(s: RepeatSubject, phrase: string, ctx: PlanContext): RepeatPlan {
  if (s.done)
    return {
      ok: false,
      problem: `${quotedTitle(s.title)} is ${doneWord(s.kind)}: ${reopenWord(s.kind)} it to repeat it.`, // [UI-122]
    };
  const typed = parseRepeatFor(s, phrase, ctx);
  if (!typed) return { ok: false, problem: NOT_A_REPEAT };
  const repeat: StoredRepeat = { rule: typed.rule, from: typed.from, anchor: anchorOf(s, typed.anchor) };
  const group = anchorGroup(s, repeat.anchor);
  const stored = readRecurrence(s.recurrence);
  const had = stored === 'unreadable' ? null : stored;
  if (had !== null && sameRepeat(had, repeat)) return { ok: true, same: true, repeat };
  const first = firstOccurrence(repeat.rule, searchFrom(group, repeat, had === null, ctx));
  // with its interval taken as 1 a rule finds a day within four years (29 Feb), so only an end date leaves none
  if (first === null)
    return { ok: false, problem: `“${formatRepeat(repeat, ctx.workdays)}” ends before its first date.` };
  // D152 (R-458): a repeat with no end whose second date is past the horizon would end at its first completion
  if (repeat.rule.end === null && secondOccurrence(repeat, first) === null)
    return {
      ok: false,
      problem: `“${formatRepeat(repeat, ctx.workdays)}” has no date in the ten years after its first.`,
    };
  const keepCount = had !== null && countOf(had.rule) === countOf(repeat.rule);
  const left = (countOf(repeat.rule) ?? Infinity) - (keepCount ? s.repeatDone : 0);
  return {
    ok: true,
    same: false,
    repeat,
    from: group,
    first,
    keepCount,
    occurrences: occurrencesFrom(repeat, first, left),
  };
}

/**
 * [DATA-53] The columns setting a repeat writes on the task stored as `row` (a new task: the groups it is made with), in one
 * update: the repeat, its count (kept or 0) and the date groups: its own dates moved as far as the anchor (each group's time
 * and zone kept); an inherited anchor written whole as its own; an anchor with no date given the first occurrence alone.
 */
export function repeatColumns(
  row: Row,
  plan: Extract<RepeatPlan, { same: false }>,
  clock: Pick<Clock, 'now' | 'today' | 'timeZone'>,
): Row {
  const field = ANCHOR_FIELD[plan.repeat.anchor];
  const { from, first } = plan;
  const groups =
    from.date === null
      ? editedGroups({ [field]: first }, row, clock)
      : {
          ...shiftedDates(row, daysBetween(from.date, first), clock),
          ...(from.inherited ? dateGroup(field, first, from.time, from.zone) : {}),
        };
  return {
    ...groups,
    recurrence: storedRecurrence(plan.repeat),
    repeat_done: plan.keepCount ? repeatDoneOf(row.repeat_done) : 0,
  };
}

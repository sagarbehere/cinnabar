// [DATA-53] Setting a repeat (ADR 204 decisions 2–6): what a phrase gives one task, worked out before anything is written,
// over what `tasks_v` reads of the task (its own dates and those it inherits). `setRepeat` writes what it says; a preview
// shows the same (docs/architecture.md §2: a preview of a write calls the function the write uses).
import { addDays, DATE_FIELDS, DATE_GROUPS, ownColumn, type DateField, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import { anchorToday, ownGroupOf, type OwnGroup } from './date-group';
import { storedTitle } from './query';
import { ANCHOR_FIELD, readRecurrence, repeatDoneOf, type RepeatAnchor, type StoredRepeat } from './recurrence';
import { firstOccurrence, nextOccurrence } from './repeat-engine';
import { formatRepeat, parseRepeat, type TypedRepeat } from './repeat-phrase';
import { writeRule, type RepeatRule } from './repeat-rule';
import { statusOf } from './status';
import { quotedTitle } from './title-text';

/** [DATA-53] What a repeat is resolved over: the task's own date groups and its effective (inherited) ones, as `tasks_v` reads them. */
export interface RepeatSubject {
  title: string;
  done: boolean;
  own: Row;
  effective: Row;
  recurrence: unknown;
  /** The occurrences done or skipped, as read ([DATA-51]). */
  repeatDone: number;
}

const groupColumns = (f: DateField): string[] => [f, ...Object.values(DATE_GROUPS[f])];

/** [DATA-53] A task's subject from its `tasks_v` row (raw or decoded): each date group's own columns (`__own`) and effective ones. */
export function subjectOfView(row: Readonly<Record<string, unknown>>): RepeatSubject {
  const own: Row = {};
  const effective: Row = {};
  const text = (v: unknown) => (typeof v === 'string' ? v : null); // a group's columns are text; anything else reads as none
  for (const c of DATE_FIELDS.flatMap(groupColumns)) {
    own[c] = text(row[ownColumn(c)]);
    effective[c] = text(row[c]);
  }
  return { title: storedTitle(row.title), done: statusOf(row.status) === 'done', own, effective, recurrence: row.recurrence ?? null, repeatDone: repeatDoneOf(row.repeat_done) };
}

/** What the clock and the settings give a plan: today, and the week start ([DATA-27], 1 = Monday). */
export interface PlanContext {
  clock: Pick<Clock, 'now' | 'today'>;
  weekStart: number;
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

/** [DATA-53] The phrase that isn't a repeat, as the picker says it ([UI-102]). */
const NOT_A_REPEAT = 'Not a repeat: try “every mon” or Custom…';

const NONE: AnchorGroup = { date: null, time: null, zone: null, inherited: false };

/** [DATA-53] The anchor's group: the task's own, else the one it inherits, else none. */
function anchorGroup(s: RepeatSubject, anchor: RepeatAnchor): AnchorGroup {
  const field = ANCHOR_FIELD[anchor];
  const own = ownGroupOf(field, s.own);
  if (own.date !== null) return { ...own, inherited: false };
  const effective = ownGroupOf(field, s.effective);
  return effective.date === null ? NONE : { ...effective, inherited: true };
}

const ORDER: readonly RepeatAnchor[] = ['do', 'due', 'deadline'];

/** [DATA-53] The anchor: the date the phrase names, else the first own date (do, due, deadline), else the first inherited one, else do. */
function anchorOf(s: RepeatSubject, named: TypedRepeat['anchor']): RepeatAnchor {
  if (named !== null) return named;
  const own = ORDER.find((a) => ownGroupOf(ANCHOR_FIELD[a], s.own).date !== null);
  return own ?? ORDER.find((a) => ownGroupOf(ANCHOR_FIELD[a], s.effective).date !== null) ?? 'do';
}

const countOf = (rule: RepeatRule): number | null => (rule.end?.kind === 'count' ? rule.end.count : null);
const sameRepeat = (a: StoredRepeat, b: StoredRepeat): boolean => writeRule(a.rule) === writeRule(b.rule) && a.from === b.from && a.anchor === b.anchor;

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
 * [DATA-53] What setting the repeat `phrase` reads as does to the task `s` (ADR 204 decisions 2–6): the anchor it repeats,
 * its first occurrence (on or after the anchor's date; on or after today too for a repeat on schedule set on a task that
 * had none, Q9, or when the anchor has no date), whether the count is kept; the same repeat as stored writes nothing.
 */
export function repeatPlan(s: RepeatSubject, phrase: string, ctx: PlanContext): RepeatPlan {
  if (s.done) return { ok: false, problem: `${quotedTitle(s.title)} is done: reopen it to repeat it.` };
  const today = ctx.clock.today();
  const typed = parseRepeat(phrase, { today, weekStart: ctx.weekStart, day: (named) => anchorGroup(s, anchorOf(s, named)).date ?? today });
  if (!typed) return { ok: false, problem: NOT_A_REPEAT };
  const repeat: StoredRepeat = { rule: typed.rule, from: typed.from, anchor: anchorOf(s, typed.anchor) };
  const group = anchorGroup(s, repeat.anchor);
  const stored = readRecurrence(s.recurrence);
  const had = stored === 'unreadable' ? null : stored;
  if (had !== null && sameRepeat(had, repeat)) return { ok: true, same: true, repeat };
  const first = firstOccurrence(repeat.rule, searchFrom(group, repeat, had === null, ctx));
  // with its interval taken as 1 a rule finds a day within four years (29 Feb), so only an end date leaves none
  if (first === null) return { ok: false, problem: `“${formatRepeat(repeat)}” ends before its first date.` };
  const keepCount = had !== null && countOf(had.rule) === countOf(repeat.rule);
  const left = (countOf(repeat.rule) ?? Infinity) - (keepCount ? s.repeatDone : 0);
  return { ok: true, same: false, repeat, from: group, first, keepCount, occurrences: occurrencesFrom(repeat, first, left) };
}

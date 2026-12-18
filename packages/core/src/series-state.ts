// [DATA-51] [DATA-53] [DATA-54] [DATA-55] A task's repeat as it stands (ADR 204 decision 1): what completing it would do,
// worked out once over its own dates, for the pane, the commands' `when`, the toast's preview and the write alike. A
// subject is read from a `tasks_v` row (what the app holds; its inherited dates too) or from a stored row (what a step
// writes from); `series-state.test.ts` holds the two readings equal.
import { storedName } from './one-line';
import { DATE_FIELDS, DATE_GROUPS, ownColumn, type DateField, type IsoDate, type TaskKind } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import { anchorToday, ownGroupOf } from './date-group';
import type { CoreContext } from './context';
import { decodedTasksOf, textOrNull, type Schema } from './query';
import { ANCHOR_FIELD, readRecurrence, repeatDoneOf, type SeriesMove, type StoredRepeat } from './recurrence';
import { nextOccurrence } from './repeat-engine';
import { statusOf } from './status';
import { kindOf } from './task-kind';

/** [DATA-53] What a repeat is resolved over: the task's own date groups and its effective (inherited) ones, as `tasks_v` reads them. */
export interface RepeatSubject {
  title: string;
  done: boolean;
  /** [DATA-69] Its words: a reminder's done is dismissed ([UI-122]). */
  kind: TaskKind;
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
  for (const c of DATE_FIELDS.flatMap(groupColumns)) {
    own[c] = textOrNull(row[ownColumn(c)]);
    effective[c] = textOrNull(row[c]);
  }
  return {
    title: storedName(row.title),
    done: statusOf(row.status) === 'done',
    kind: kindOf(row.kind),
    own,
    effective,
    recurrence: row.recurrence ?? null,
    repeatDone: repeatDoneOf(row.repeat_done),
  };
}

/**
 * [DATA-53] R-424: the subjects of the tasks `ids`, read from `tasks_v` in the order asked (a task gone left out): what the
 * picker, the builder and the write plan over, so the first refused, and the first task's day, are the same task in each.
 */
export async function repeatSubjectsOf(
  ctx: CoreContext,
  schema: Schema,
  ids: readonly string[],
): Promise<RepeatSubject[]> {
  const byId = new Map((await decodedTasksOf(ctx, schema, ids)).map((t) => [t.id, t]));
  return ids.flatMap((id) => {
    const t = byId.get(id);
    return t ? [subjectOfView(t)] : [];
  });
}

/** [DATA-51] A task's subject from its stored row: a stored row knows no inheritance, so its effective dates are its own. */
export function subjectOfStored(row: Row): RepeatSubject {
  return {
    title: storedName(row.title),
    done: statusOf(row.status) === 'done',
    kind: kindOf(row.kind),
    own: row,
    effective: row,
    recurrence: row.recurrence ?? null,
    repeatDone: repeatDoneOf(row.repeat_done),
  };
}

type Values = Readonly<Record<string, unknown>>;

/**
 * [DATA-53] [CMD-60] A new task's subject from the values it will have (ADR 204 decisions 1 and 9): its own dates are those
 * typed, which choose the anchor first; its effective ones each date it gets, typed or from the view's rules (`planned`),
 * else the group it inherits (`inherited`, whole: time and zone too). A new task has no repeat; a row edit's task its stored one (`stored`, R-430).
 */
export function subjectOfPlanned(p: {
  title: string;
  done: boolean;
  typed: Values;
  planned: Values;
  inherited: Values;
  stored?: Values;
}): RepeatSubject {
  const own: Row = {};
  const effective: Row = {};
  for (const f of DATE_FIELDS) {
    const source = typeof p.planned[f] === 'string' ? p.planned : p.inherited;
    for (const c of groupColumns(f)) {
      own[c] = textOrNull(p.typed[c]);
      effective[c] = textOrNull(source[c]);
    }
  }
  return {
    title: p.title,
    done: p.done,
    kind: kindOf(p.planned.kind),
    own,
    effective,
    recurrence: p.stored?.recurrence ?? null,
    repeatDone: repeatDoneOf(p.stored?.repeat_done),
  };
}

/**
 * What a task's repeat is now: none, one that can't be read ([DATA-51]), inert (its anchor's own date missing, [DATA-53]),
 * on its last occurrence (completing it ends the series, [DATA-54]), or moving on: the occurrence it is on, the next, those
 * passed over, and the count it would then have.
 */
export type SeriesState =
  | { kind: 'none' }
  | { kind: 'unreadable' }
  | { kind: 'inert'; repeat: StoredRepeat }
  | { kind: 'last'; repeat: StoredRepeat }
  | ({ kind: 'moves'; repeat: StoredRepeat; occurrence: IsoDate; count: number } & SeriesMove);

/** [DATA-17] [DATA-51] [DATA-53]–[DATA-55] What a task's repeat is now: what completing it today would do (ADR 200 decisions 20–23). */
export function seriesState(s: RepeatSubject, clock: Pick<Clock, 'now' | 'today'>): SeriesState {
  const repeat = readRecurrence(s.recurrence);
  if (repeat === null) return { kind: 'none' };
  if (repeat === 'unreadable') return { kind: 'unreadable' };
  const anchor = ownGroupOf(ANCHOR_FIELD[repeat.anchor], s.own);
  if (anchor.date === null) return { kind: 'inert', repeat }; // [DATA-53] no own date to repeat from
  const next =
    repeat.from === 'completion'
      ? nextOccurrence(repeat.rule, clock.today(), clock.today()) // [DATA-55] counted from the day of completing
      : nextOccurrence(repeat.rule, anchor.date, anchorToday(anchor.zone, clock)); // [DATA-54]
  const count = s.repeatDone + 1 + (next?.skipped ?? 0);
  const limit = repeat.rule.end?.kind === 'count' ? repeat.rule.end.count : null;
  if (next === null || (limit !== null && count >= limit)) return { kind: 'last', repeat };
  return { kind: 'moves', repeat, occurrence: anchor.date, next: next.date, skipped: next.skipped, count };
}

/**
 * [AGENT-38] [DATA-54] The occurrence a series' next completion or skip is for: its anchor's own date, while the task is
 * open and its repeat reads; null otherwise (no clock needed). Completing or skipping it moves the date on.
 */
export function seriesOccurrence(s: RepeatSubject): IsoDate | null {
  const repeat = readRecurrence(s.recurrence);
  if (s.done || repeat === null || repeat === 'unreadable') return null;
  return ownGroupOf(ANCHOR_FIELD[repeat.anchor], s.own).date;
}

/** [DATA-61] Whether *Skip this one* applies (B-132): an open task whose repeat reads and has its anchor's own date. */
export const skippable = (s: RepeatSubject): boolean => seriesOccurrence(s) !== null;

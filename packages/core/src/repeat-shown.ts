// [UI-103] How a task's repeat is shown (ADR 204 decisions 15–17): ↻ on its row, on a task with a repeat (muted when it
// can't be read) and on a done occurrence, with the words its tooltip and a screen reader say; and the detail pane's Repeat
// row. Read from the row, not the `repeats` field: a done occurrence keeps no repeat ([DATA-57]), so its `repeats` is no
// while it still shows ↻.
import { builtinName, formatDayDate, type IsoDate, type TaskKind } from '@cinnabar/filter';
import type { Clock } from './clock';
import { KIND_WORDS } from './commands/task-words';
import { sentence } from './plural';
import { ANCHOR_FIELD, hasRepeat, readRecurrence, type StoredRepeat } from './recurrence';
import { repeatLabel } from './repeat-choices';
import { formatRepeat, repeatsText } from './repeat-phrase';
import type { Weekdays } from './repeat-rule';
import { seriesState, subjectOfView } from './series-state';
import { statusOf } from './status';
import { kindOf } from './task-kind';
import { quotedTitle } from './title-text';

type ViewRow = Readonly<Record<string, unknown>>;

/** [DATA-57] [UI-103] Whether a `tasks_v` row is a series' own done occurrence: done, made by its move (a subtask's copy names the subtask in `copy_of`). */
const isDoneOccurrence = (row: ViewRow): boolean =>
  typeof row.repeat_of === 'string' &&
  (row.copy_of === null || row.copy_of === undefined) &&
  statusOf(row.status) === 'done';

/** [UI-103] The series a done occurrence came from, when the row holds no repeat of its own (a reopened copy may take one, D133): its pane's link, *Open its series*. */
export const occurrenceSeries = (row: ViewRow): string | undefined =>
  isDoneOccurrence(row) && !hasRepeat(row.recurrence) ? (row.repeat_of as string) : undefined;

/** [UI-103] What a row's ↻ says: a repeat ("Repeats every Mon and Wed"), one that can't be read, or a done occurrence. */
interface RepeatShown {
  kind: 'repeats' | 'unreadable' | 'occurrence';
  label: string;
}

/** [UI-103] [UI-102] What a repeat that can't be read is called: the ↻'s tooltip and the picker's note (R-469). */
export const UNREADABLE_REPEAT = 'Repeat can’t be read';

/** [UI-103] The row's ↻, from its `tasks_v` columns (raw or decoded); null for a task that neither repeats nor is a done occurrence. */
export function repeatShown(row: ViewRow, workdays: Weekdays): RepeatShown | null {
  const repeat = readRecurrence(row.recurrence);
  if (repeat === 'unreadable') return { kind: 'unreadable', label: UNREADABLE_REPEAT };
  if (repeat) return { kind: 'repeats', label: repeatsText(formatRepeat(repeat, workdays)) };
  return isDoneOccurrence(row) ? { kind: 'occurrence', label: occurrenceLabel(kindOf(row.kind), undefined) } : null;
}

/**
 * [UI-103] The detail pane's Repeat row: its text (`empty`: "Add repeat", none set), the line under it, and what it offers:
 * the picker (`picks`), *Remove repeat* for one that can't be read (`unreadable`), or a done occurrence's live series (`series`).
 */
export interface RepeatRow {
  text: string;
  empty: boolean;
  note: string | null;
  picks: boolean;
  unreadable: boolean;
  series: string | null;
}

const row = (text: string, o: Partial<Omit<RepeatRow, 'text'>> = {}): RepeatRow => ({
  text,
  empty: false,
  note: null,
  picks: true,
  unreadable: false,
  series: null,
  ...o,
});

/**
 * [UI-51] The several-tasks pane's Repeat row: the repeat they share, "None", or "Mixed" (`selectionSummary`'s `repeat`);
 * it opens the picker while *Repeat…* is offered for them (`picks`, the registry's answer, R-425).
 */
export const bulkRepeatRow = (shared: { mixed: boolean; value: string | null }, picks: boolean): RepeatRow =>
  shared.mixed ? row('Mixed', { picks }) : row(shared.value ?? 'None', { empty: shared.value === null, picks });

/** [UI-51] [UI-103] A task's repeat as a pane names it: "Every Mon", "This repeat can’t be read", or null for none. */
export function repeatText(task: ViewRow, workdays: Weekdays): string | null {
  const repeat = readRecurrence(task.recurrence);
  return repeat === null ? null : repeat === 'unreadable' ? UNREADABLE : repeatLabel(formatRepeat(repeat, workdays));
}

const UNREADABLE = 'This repeat can’t be read';

/**
 * [UI-103] [AGENT-22] What a task's repeat is, as the pane and the agent read it: a done occurrence of a series (`series`,
 * its id), none, one that can't be read, or `seriesState`'s inert, last or moving one (`next`: the date completing it
 * would move to, only while the task is open: a done task says only what reopening it would bring back).
 */
export type RepeatAsRead =
  | { kind: 'occurrence'; series: string }
  | { kind: 'none'; done: boolean }
  | { kind: 'unreadable'; done: boolean }
  | { kind: 'inert'; repeat: StoredRepeat; done: boolean }
  | { kind: 'last'; repeat: StoredRepeat; done: boolean }
  | { kind: 'moves'; repeat: StoredRepeat; done: false; next: IsoDate }
  | { kind: 'moves'; repeat: StoredRepeat; done: true };

/** [UI-103] [AGENT-22] A task's repeat as read, from its `tasks_v` row, its dates as of the clock's today. */
export function repeatAsRead(task: ViewRow, clock: Pick<Clock, 'now' | 'today'>): RepeatAsRead {
  const series = occurrenceSeries(task);
  if (series !== undefined) return { kind: 'occurrence', series };
  const done = statusOf(task.status) === 'done';
  const state = seriesState(subjectOfView(task), clock);
  if (state.kind === 'none') return { kind: 'none', done };
  if (state.kind === 'unreadable') return { kind: 'unreadable', done };
  if (state.kind === 'moves')
    return done
      ? { kind: 'moves', repeat: state.repeat, done }
      : { kind: 'moves', repeat: state.repeat, done, next: state.next };
  return state.kind === 'last'
    ? { kind: 'last', repeat: state.repeat, done }
    : { kind: 'inert', repeat: state.repeat, done };
}

/** [UI-103] [UI-122] A done series' note: "Done · repeats again if reopened", a reminder's "Dismissed · … if undismissed". */
const doneRepeatNote = (kind: TaskKind): string =>
  `${sentence(KIND_WORDS[kind].done)} · repeats again if ${KIND_WORDS[kind].reopened}`;

/** [UI-103] [UI-122] A done occurrence's words: "Done occurrence of “X”", a reminder's "Dismissed occurrence of …"; a series not known, "of a repeating task". */
const occurrenceLabel = (kind: TaskKind, title: string | undefined): string =>
  `${sentence(KIND_WORDS[kind].done)} occurrence of ${title === undefined ? `a repeating ${KIND_WORDS[kind].noun}` : quotedTitle(title)}`;

/**
 * [UI-103] The Repeat row of a task's `tasks_v` row, its dates as of the clock's today, a series' title from `seriesTitle`
 * (undefined: not live); it opens the picker while *Repeat…* is offered for the task (`picks`, the registry's answer, R-425).
 */
export function repeatRow(
  task: ViewRow,
  o: {
    clock: Pick<Clock, 'now' | 'today'>;
    seriesTitle: (id: string) => string | undefined;
    picks: boolean;
    workdays: Weekdays;
  },
): RepeatRow {
  const read = repeatAsRead(task, o.clock);
  const { picks } = o;
  if (read.kind === 'occurrence') {
    const title = o.seriesTitle(read.series);
    return row(occurrenceLabel(kindOf(task.kind), title), {
      picks: false,
      series: title === undefined ? null : read.series,
    });
  }
  if (read.kind === 'none') return row(read.done ? 'None' : 'Add repeat', { empty: true, picks });
  if (read.kind === 'unreadable') return row(UNREADABLE, { unreadable: true, picks });
  const text = repeatLabel(formatRepeat(read.repeat, o.workdays));
  if (read.done)
    return row(text, {
      picks,
      note: read.kind === 'last' ? 'Ended' : doneRepeatNote(kindOf(task.kind)),
    });
  if (read.kind === 'last') return row(text, { note: 'This is the last one', picks });
  if (read.kind === 'inert')
    return row(text, {
      note: `Set a ${builtinName(ANCHOR_FIELD[read.repeat.anchor]).toLowerCase()} of its own to repeat`,
      picks,
    });
  return row(text, { note: `Next after this: ${formatDayDate(read.next, o.clock.today())}`, picks });
}

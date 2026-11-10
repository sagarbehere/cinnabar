// [DATA-58] The one writer of completions (ADR 200 decision 26): run by `inTx` at the end of every step that recorded
// one (`tx.complete`), it sees the whole step and writes each completion once: a plain task is done; a recurring one
// moves forward ([DATA-17]), leaving a done copy of the occurrence ([DATA-57]). Its subtasks come with unit 7b.
import { addDays, DATE_FIELDS, daysBetween, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { isKnownZone, localIsoDate, type Clock } from './clock';
import { editedGroups, ownGroupOf, type DateEdits } from './date-group';
import { writeDoneCopiesTx } from './done-copy';
import { CoreError } from './errors';
import { storedTitle } from './query';
import { ANCHOR_FIELD, readRecurrence, repeatDoneOf } from './recurrence';
import { nextOccurrence } from './repeat-engine';
import { quotedTitle } from './title-text';
import type { Completion, StepContext, Tx } from './tx';

/** [DATA-58] What completing one task does: it is done (a series that has ended says so), or it moves forward. */
type CompletionPlan =
  | { outcome: 'done'; ended?: true }
  | { outcome: 'advanced'; values: Row; next: IsoDate; skipped: number; occurrence: IsoDate };

const DONE: CompletionPlan = { outcome: 'done' };

/** [DATA-54] Today where a series' anchor was set: in its zone when it is a time set in one this device knows, else here. */
function anchorToday(zone: string | null, clock: Pick<Clock, 'now' | 'today'>): IsoDate {
  return zone !== null && isKnownZone(zone) ? localIsoDate(clock.now(), zone) : clock.today();
}

/**
 * [DATA-17] [DATA-51] [DATA-53]–[DATA-55] What completing the task on stored row `row` does: a task with no repeat, one
 * that can't be read, or one without its anchor's own date is done; a series whose next occurrence doesn't exist (its
 * count reached, past its end, none within ten years) is done and has ended; otherwise it moves forward: its own dates
 * by the anchor's step in days, each group's time and zone kept, and `repeat_done` counted (one update, decision 26).
 */
function completionPlan(row: Row, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): CompletionPlan {
  const repeat = readRecurrence(row.recurrence);
  if (repeat === null || repeat === 'unreadable') return DONE;
  const anchor = ownGroupOf(ANCHOR_FIELD[repeat.anchor], row);
  if (anchor.date === null) return DONE; // [DATA-53] inert: no own date to repeat from
  const next = repeat.from === 'completion'
    ? nextOccurrence(repeat.rule, clock.today(), clock.today()) // [DATA-55] counted from the day of completing
    : nextOccurrence(repeat.rule, anchor.date, anchorToday(anchor.zone, clock)); // [DATA-54]
  const done = repeatDoneOf(row.repeat_done) + 1 + (next?.skipped ?? 0);
  const count = repeat.rule.end?.kind === 'count' ? repeat.rule.end.count : null;
  if (next === null || (count !== null && done >= count)) return { outcome: 'done', ended: true };
  const step = daysBetween(anchor.date, next.date);
  const edits: DateEdits = {};
  for (const field of DATE_FIELDS) {
    const own: IsoDate | null = ownGroupOf(field, row).date;
    if (own !== null) edits[field] = addDays(own, step);
  }
  const values = { ...editedGroups(edits, row, clock), repeat_done: done };
  return { outcome: 'advanced', values, next: next.date, skipped: next.skipped, occurrence: anchor.date };
}

/** [DATA-58] The columns a plan writes, which the step mustn't have written itself (E-13). */
const columnsOf = (plan: CompletionPlan): string[] => (plan.outcome === 'done' ? ['status', 'completed_at'] : Object.keys(plan.values));

/**
 * [DATA-58] Writes every completion the step recorded, each task once, from its row as read ahead ([DATA-07]: a plain
 * completion's `completed_at` is the step's time), and a done copy of each occurrence moved past ([DATA-57]). A task
 * whose columns the step already wrote is refused, naming it, before anything is written (E-13, D131).
 */
export async function writeCompletionsTx(tx: Tx, ctx: StepContext): Promise<readonly Completion[]> {
  const plans = tx.completing.map((id) => {
    const row = tx.storedAhead('task', id) as Row; // `tx.complete` refuses a task whose row wasn't read ahead
    return { id, row, plan: completionPlan(row, ctx.clock) };
  });
  for (const { id, row, plan } of plans) {
    const written = tx.writtenRow('task', id)?.values;
    if (written && columnsOf(plan).some((c) => c in written)) {
      throw new CoreError(`Couldn’t complete ${quotedTitle(storedTitle(row.title))}: this step already changed ${plan.outcome === 'done' ? 'whether it’s done' : 'its dates'}.`);
    }
  }
  for (const { id, plan } of plans) {
    if (plan.outcome === 'done') await tx.update('task', id, { status: 'done', completed_at: tx.time() });
    else await tx.update('task', id, plan.values);
  }
  await writeDoneCopiesTx(tx, ctx, plans.flatMap(({ row, plan }) => (plan.outcome === 'advanced' ? [{ row, date: plan.occurrence }] : [])));
  return plans.map(({ id, plan }): Completion =>
    plan.outcome === 'done' ? { id, outcome: 'done', ...(plan.ended ? { ended: true } : {}) } : { id, outcome: 'advanced', next: plan.next, skipped: plan.skipped });
}

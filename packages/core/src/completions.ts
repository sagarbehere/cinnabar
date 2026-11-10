// [DATA-58] The one writer of completions (ADR 200 decision 26): run by `inTx` at the end of every step that recorded
// one (`tx.complete`), it sees the whole step and writes each completion once: a plain task is done; a recurring one
// moves forward ([DATA-17]), its done subtasks reset with it ([DATA-56]), leaving a done copy of the occurrence ([DATA-57]).
import { addDays, DATE_FIELDS, daysBetween, type IsoDate, type Status } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { isKnownZone, localIsoDate, type Clock } from './clock';
import { editedGroups, ownGroupOf, type DateEdits } from './date-group';
import { writeDoneCopiesTx } from './done-copy';
import { seriesTreesTx, type SeriesTrees } from './series-subtasks';
import { statusOf } from './status';
import { CoreError } from './errors';
import { storedTitle } from './query';
import { ANCHOR_FIELD, readRecurrence, repeatDoneOf } from './recurrence';
import { nextOccurrence } from './repeat-engine';
import { quotedTitle } from './title-text';
import type { Completion, StepContext, Tx } from './tx';

/** [DATA-58] What completing one task does: it is done (a series that has ended says so), or it moves forward. */
export type CompletionPlan =
  | { outcome: 'done'; ended?: true }
  | { outcome: 'advanced'; values: Row; next: IsoDate; skipped: number; occurrence: IsoDate; step: number };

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
export function completionPlan(row: Row, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): CompletionPlan {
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
  const values = { ...shiftedDates(row, step, clock), repeat_done: done };
  return { outcome: 'advanced', values, next: next.date, skipped: next.skipped, occurrence: anchor.date, step };
}

/** [DATA-17] [DATA-56] The date groups of `row` with each own date moved `step` days, each group's time and zone kept. */
function shiftedDates(row: Row, step: number, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): Row {
  const edits: DateEdits = {};
  for (const field of DATE_FIELDS) {
    const own: IsoDate | null = ownGroupOf(field, row).date;
    if (own !== null) edits[field] = addDays(own, step);
  }
  return editedGroups(edits, row, clock);
}

/** One task's write at the step's end: done, or reopened (a done subtask reset), and the dates and count it moves to. */
interface EndWrite {
  id: string;
  row: Row;
  status?: Status;
  values: Row;
}

const NO_TREES: SeriesTrees = { resets: new Map(), copies: [] };

/**
 * [DATA-58] Writes every completion the step recorded, each task once, from its row as read ahead ([DATA-07]: a plain
 * completion's `completed_at` is the step's time): a task moves forward with its subtasks ([DATA-56]), and a done copy
 * of each occurrence moved past is written ([DATA-57]). A task whose columns the step already wrote is refused, naming it,
 * before anything is written (E-13, D131).
 */
export async function writeCompletionsTx(tx: Tx, ctx: StepContext): Promise<readonly Completion[]> {
  const { plans, trees } = await plannedTx(tx, ctx, tx.completing);
  for (const id of plans.keys()) refuseOtherPlan(tx, id, trees.resets.has(id) || plans.get(id)?.outcome === 'advanced');
  const writes: EndWrite[] = [];
  for (const [id, plan] of plans) {
    const row = tx.storedAhead('task', id) as Row;
    if (!trees.resets.has(id)) writes.push(plan.outcome === 'done' ? { id, row, status: 'done', values: {} } : { id, row, values: plan.values });
  }
  for (const [id, { row, series }] of trees.resets) {
    const { step } = plans.get(series) as Extract<CompletionPlan, { outcome: 'advanced' }>; // a series moves forward by its plan
    writes.push({ id, row, ...(statusOf(row.status) === 'done' ? { status: 'open' as const } : {}), values: shiftedDates(row, step, ctx.clock) });
  }
  for (const w of writes) refuseRewrite(tx, w);
  for (const { id, status, values } of writes) { // [DATA-07] a status with its completed_at: the step's time, or none when reopened
    if (status !== undefined || Object.keys(values).length) await tx.update('task', id, { ...(status ? { status, completed_at: status === 'done' ? tx.time() : null } : {}), ...values });
  }
  await writeDoneCopiesTx(tx, ctx, trees.copies);
  return [...plans].map(([id, plan]): Completion => {
    if (trees.resets.has(id)) return { id, outcome: 'copied' };
    return plan.outcome === 'done' ? { id, outcome: 'done', ...(plan.ended ? { ended: true } : {}) } : { id, outcome: 'advanced', next: plan.next, skipped: plan.skipped };
  });
}

/**
 * [DATA-58] [DATA-56] Each of `ids` (tasks completed in a step, their rows read ahead) as its completion plans it, and what
 * the series among them moving forward do to the tree (`seriesTreesTx`).
 */
async function plannedTx(tx: Tx, ctx: StepContext, ids: readonly string[]): Promise<{ plans: Map<string, CompletionPlan>; trees: SeriesTrees }> {
  const plans = new Map(ids.map((id) => [id, completionPlan(tx.storedAhead('task', id) as Row, ctx.clock)])); // `tx.complete` refuses a task whose row wasn't read ahead
  const candidates = new Map([...plans].flatMap(([id, plan]) => (plan.outcome === 'advanced' ? [[id, plan.occurrence] as const] : [])));
  return { plans, trees: candidates.size ? await seriesTreesTx(tx, ctx, candidates, new Set(ids)) : NO_TREES };
}

/**
 * [DROP-13] Of `ids`, the tasks a step will complete (their rows read ahead), those whose completion moves a series
 * forward or copies them under one, as the step's end will decide it: what a drop reads before it writes (decision 27).
 */
export async function repeatingCompletionsTx(tx: Tx, ctx: StepContext, ids: readonly string[]): Promise<Set<string>> {
  const { plans, trees } = await plannedTx(tx, ctx, ids);
  return new Set(ids.filter((id) => trees.resets.has(id) || plans.get(id)?.outcome === 'advanced'));
}

/** [DROP-13] A completion a drop planned otherwise than the step's end finds it (plain, or a copy: D135) is refused, naming the task. */
function refuseOtherPlan(tx: Tx, id: string, repeating: boolean): void {
  const hint = tx.hintOf(id);
  if (!hint || ('copy' in hint) === repeating) return;
  throw new CoreError(`Couldn’t complete ${quotedTitle(storedTitle((tx.storedAhead('task', id) as Row).title))}: this step planned it differently.`);
}

/** [DATA-58] E-13: a write whose columns the step already wrote is refused, naming the task, before anything is written. */
function refuseRewrite(tx: Tx, { id, row, status, values }: EndWrite): void {
  const written = tx.writtenRow('task', id)?.values;
  const columns = [...(status ? ['status', 'completed_at'] : []), ...Object.keys(values)];
  if (!written || !columns.some((c) => c in written)) return;
  throw new CoreError(`Couldn’t complete ${quotedTitle(storedTitle(row.title))}: this step already changed ${status ? 'whether it’s done' : 'its dates'}.`);
}

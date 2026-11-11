// [DATA-53] [DATA-61] Operations on a task's repeat (ADR 200 decisions 31 and 37, D134; ADR 204 decisions 2–6): setting one,
// skipping an occurrence, and removing it. Each runs inside the caller's transaction, so a command stays one undo step.
import { daysBetween, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from '../clock';
import { completionPlan } from '../completions';
import type { CoreContext } from '../context';
import { dateGroup, editedGroups, shiftedDates } from '../date-group';
import { CoreError } from '../errors';
import { decodedTasksOf, storedTitle, type DecodedTask, type Schema } from '../query';
import { ANCHOR_FIELD, repeatDoneOf, storedRecurrence, type RepeatAnchor, type SeriesMove } from '../recurrence';
import { repeatPlan, type RepeatPlan } from '../repeat-plan';
import { skippable, subjectOfStored, subjectOfView } from '../series-state';
import { weekStart } from '../settings';
import { liveRowsAheadTx } from '../tasks';
import { quotedTitle } from '../title-text';
import type { Tx } from '../tx';

/** [DATA-53] What setting a repeat did to one task: set, its anchor's date (`moved` when it changed), or left as it was. */
export type RepeatSet = { id: string; outcome: 'set'; anchor: RepeatAnchor; date: IsoDate; moved: boolean } | { id: string; outcome: 'same' };

type SetPlan = Extract<RepeatPlan, { same: false }>;

/**
 * [DATA-53] The columns setting a repeat writes on the task stored as `row`, in one update: the repeat, its count (kept
 * or 0) and the date groups: its own dates moved as far as the anchor (each group's time and zone kept); an inherited
 * anchor written whole as its own; an anchor with no date given the first occurrence alone.
 */
function setValues(row: Row, plan: SetPlan, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): Row {
  const field = ANCHOR_FIELD[plan.repeat.anchor];
  const { from, first } = plan;
  const groups = from.date === null
    ? editedGroups({ [field]: first }, row, clock)
    : { ...shiftedDates(row, daysBetween(from.date, first), clock), ...(from.inherited ? dateGroup(field, first, from.time, from.zone) : {}) };
  return { ...groups, recurrence: storedRecurrence(plan.repeat), repeat_done: plan.keepCount ? repeatDoneOf(row.repeat_done) : 0 };
}

/**
 * [DATA-53] *Repeat…*: the phrase set on each task of `ids`, read for each ([CMD-59], its anchor's date giving `every week`
 * its day). A task whose repeat is already the one it gives isn't written; one that is done, gone, or given no repeat or
 * no first occurrence refuses the step, naming the first, before anything is written.
 */
export async function setRepeat(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; phrase: string }): Promise<RepeatSet[]> {
  const rows = await liveRowsAheadTx(tx, ctx, input.ids); // refuses a task gone or in the Trash
  const [views, start] = await Promise.all([decodedTasksOf(ctx, schema, rows.map((r) => String(r.id))), weekStart(ctx)]);
  const viewOf = new Map(views.map((v) => [v.id, v]));
  // in the order asked (the first refused is named, review F3 of ac2b45f); each row's view was read in this step with it
  const plans = rows.map((row) => ({ row, id: String(row.id), plan: repeatPlan(subjectOfView(viewOf.get(String(row.id)) as DecodedTask), input.phrase, { clock: ctx.clock, weekStart: start }) }));
  const refused = plans.find((p) => !p.plan.ok);
  if (refused && !refused.plan.ok) throw new CoreError(refused.plan.problem);
  const out: RepeatSet[] = [];
  for (const { row, id, plan } of plans) {
    if (!plan.ok || plan.same) {
      out.push({ id, outcome: 'same' });
      continue;
    }
    await tx.update('task', id, setValues(row, plan, ctx.clock));
    out.push({ id, outcome: 'set', anchor: plan.repeat.anchor, date: plan.first, moved: plan.from.date !== plan.first });
  }
  return out;
}

/** [DATA-61] What a skip did to one task: moved to its next occurrence, or ended the series (its last occurrence). */
export type Skipped = ({ id: string; outcome: 'skipped' } & SeriesMove) | { id: string; outcome: 'ended' };

/** [DATA-61] A repeat removed: the rule and the count, together (`docs/architecture.md` §4 rule 6). */
const NO_REPEAT = { recurrence: null, repeat_done: null };

/**
 * [DATA-61] *Skip this one*: each open task of `ids` moves to its next occurrence as completing it would ([DATA-54],
 * [DATA-55]), its dates and count in one update, with no copy and its subtasks left as they are; on its last occurrence
 * its repeat is removed instead. A task that is done or can't be skipped refuses the step, naming it, before anything is written.
 */
export async function skipOccurrence(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<Skipped[]> {
  const plans = (await liveRowsAheadTx(tx, ctx, input.ids)).map((row) => ({ id: String(row.id), row, plan: completionPlan(row, ctx.clock) }));
  const stuck = plans.find(({ row }) => !skippable(subjectOfStored(row))); // B-132: the commands' `when` asks the same
  if (stuck) throw new CoreError(`${quotedTitle(storedTitle(stuck.row.title))} has no repeat to skip.`);
  const out: Skipped[] = [];
  for (const { id, plan } of plans) {
    if (plan.outcome === 'advanced') {
      await tx.update('task', id, plan.values);
      out.push({ id, outcome: 'skipped', next: plan.next, skipped: plan.skipped });
    } else {
      await tx.update('task', id, NO_REPEAT);
      out.push({ id, outcome: 'ended' });
    }
  }
  return out;
}

/** [DATA-61] *Remove repeat*: the rule and the count cleared on each task of `ids` that has one (a task gone is refused). */
export async function removeRepeat(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<void> {
  for (const row of await liveRowsAheadTx(tx, ctx, input.ids)) await tx.update('task', String(row.id), NO_REPEAT);
}

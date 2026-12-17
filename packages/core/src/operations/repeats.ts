// [DATA-53] [DATA-61] Operations on a task's repeat (ADR 200 decisions 31 and 37, D134; ADR 204 decisions 2–6): setting one,
// skipping an occurrence, and removing it. Each runs inside the caller's transaction, so a command stays one undo step.
import { storedName } from '../one-line';
import type { IsoDate } from '@cinnabar/filter';
import { completionPlan } from '../completions';
import type { CoreContext } from '../context';
import { repeatDecision } from '../decisions';
import { CoreError } from '../errors';
import { type Schema } from '../query';
import { hasRepeat, NO_REPEAT, type RepeatAnchor, type SeriesMove } from '../recurrence';
import { datesMove, repeatColumns, repeatPlan } from '../repeat-plan';
import { formatRepeat } from '../repeat-phrase';
import { repeatSubjectsOf, skippable, subjectOfStored, type RepeatSubject } from '../series-state';
import { weekStart, workdays } from '../settings';
import { liveRowsAheadTx, NO_SUCH_TASK } from '../live-tasks';
import { quotedTitle } from '../title-text';
import type { Tx } from '../tx';

/**
 * [DATA-53] What setting a repeat did to one task: set, its anchor's date (`moved` when it had one and it changed, `given`
 * when it had none), or left as it was;
 * `phrase`, the repeat it has now as it is shown ([CMD-59]), which its toast says ([UI-104]).
 */
export type RepeatSet = { id: string; phrase: string } & (
  { outcome: 'set'; anchor: RepeatAnchor; date: IsoDate; moved: boolean; given: boolean } | { outcome: 'same' }
);

/**
 * [DATA-53] *Repeat…*: the phrase set on each task of `ids`, read for each ([CMD-59], its anchor's date giving `every week`
 * its day). A task whose repeat is already the one it gives isn't written; one that is done, gone, or given no repeat or
 * no first occurrence refuses the step, naming the first, before anything is written.
 */
export async function setRepeat(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { ids: readonly string[]; phrase: string },
): Promise<RepeatSet[]> {
  const rows = await liveRowsAheadTx(tx, ctx, input.ids); // refuses a task gone or in the Trash
  const [subjects, start, days] = await Promise.all([
    repeatSubjectsOf(
      ctx,
      schema,
      rows.map((r) => String(r.id)),
    ),
    weekStart(ctx),
    workdays(ctx),
  ]);
  if (subjects.length !== rows.length) throw new CoreError(NO_SUCH_TASK); // review F2 of 5acfa74: each plan is its own row's, never the next one's
  // in the order asked (the first refused is named, review F3 of ac2b45f), as the picker reads them (R-424); each read in this step with its row
  const plans = rows.map((row, i) => ({
    row,
    id: String(row.id),
    plan: repeatPlan(subjects[i] as RepeatSubject, input.phrase, {
      clock: ctx.clock,
      weekStart: start,
      workdays: days,
    }),
  }));
  const refused = plans.find((p) => !p.plan.ok);
  if (refused && !refused.plan.ok) throw new CoreError(refused.plan.problem);
  const out: RepeatSet[] = [];
  for (const { row, id, plan } of plans) {
    if (!plan.ok) continue; // refused above: the step never gets here
    const phrase = formatRepeat(plan.repeat, days);
    if (plan.same) {
      out.push({ id, phrase, outcome: 'same' });
      continue;
    }
    const columns = repeatColumns(row, plan, ctx.clock);
    await tx.update('task', id, columns);
    tx.decide(id, repeatDecision(row, columns)); // [DATA-63] a do date it gives or moves is a decision
    out.push({
      id,
      phrase,
      outcome: 'set',
      anchor: plan.repeat.anchor,
      date: plan.first,
      moved: datesMove(plan),
      given: plan.from.date === null,
    });
  }
  return out;
}

/** [DATA-61] What a skip did to one task (its title as stored, for the step's label): moved to its next occurrence, or ended the series (its last occurrence). */
export type Skipped = { id: string; title: string } & (({ outcome: 'skipped' } & SeriesMove) | { outcome: 'ended' });

/** [DATA-61] A task whose repeat was removed, and its title as stored. */
export interface RepeatRemoved {
  id: string;
  title: string;
}

/**
 * [DATA-61] *Skip this one*: each open task of `ids` moves to its next occurrence as completing it would ([DATA-54],
 * [DATA-55]), its dates and count in one update, with no copy and its subtasks left as they are; on its last occurrence
 * its repeat is removed instead. A task that is done or can't be skipped refuses the step, naming it, before anything is written.
 */
export async function skipOccurrence(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<Skipped[]> {
  const plans = (await liveRowsAheadTx(tx, ctx, input.ids)).map((row) => ({
    id: String(row.id),
    row,
    plan: completionPlan(row, ctx.clock),
  }));
  const stuck = plans.find(({ row }) => !skippable(subjectOfStored(row))); // B-132: the commands' `when` asks the same
  if (stuck) throw new CoreError(`${quotedTitle(storedName(stuck.row.title))} has no repeat to skip.`);
  const out: Skipped[] = [];
  for (const { id, row, plan } of plans) {
    const title = storedName(row.title);
    if (plan.outcome === 'advanced') {
      await tx.update('task', id, plan.values);
      out.push({ id, title, outcome: 'skipped', next: plan.next, skipped: plan.skipped });
    } else {
      await tx.update('task', id, NO_REPEAT);
      out.push({ id, title, outcome: 'ended' });
    }
  }
  return out;
}

/**
 * [DATA-61] *Remove repeat*: the rule and the count cleared on each task of `ids` that has one (a task gone is refused);
 * those it cleared. When none of them has one the step is refused, naming the first.
 */
export async function removeRepeat(
  tx: Tx,
  ctx: CoreContext,
  input: { ids: readonly string[] },
): Promise<RepeatRemoved[]> {
  const rows = await liveRowsAheadTx(tx, ctx, input.ids);
  const repeating = rows.filter((row) => hasRepeat(row.recurrence));
  const [first] = rows;
  if (!repeating.length && first)
    throw new CoreError(`${quotedTitle(storedName(first.title))} has no repeat to remove.`);
  for (const row of rows) await tx.update('task', String(row.id), NO_REPEAT); // `Tx` writes only what differs: nothing on a task with none
  return repeating.map((row) => ({ id: String(row.id), title: storedName(row.title) }));
}

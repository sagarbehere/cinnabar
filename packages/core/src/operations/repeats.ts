// [DATA-61] Operations on a task's repeat (ADR 200 decisions 31 and 37, D134): skipping an occurrence, and removing the
// repeat. Each runs inside the caller's transaction, so a command stays one undo step. Setting a repeat comes with unit 8.
import { completionPlan } from '../completions';
import type { CoreContext } from '../context';
import { CoreError } from '../errors';
import { storedTitle } from '../query';
import { statusOf } from '../status';
import { liveRowsAheadTx } from '../tasks';
import { quotedTitle } from '../title-text';
import type { Tx } from '../tx';

/** [DATA-61] What a skip did to one task: moved to its next occurrence, or ended the series (its last occurrence). */
export type Skipped = { id: string; outcome: 'skipped'; next: string; skipped: number } | { id: string; outcome: 'ended' };

/** [DATA-61] A repeat removed: the rule and the count, together (`docs/architecture.md` §4 rule 6). */
const NO_REPEAT = { recurrence: null, repeat_done: null };

/**
 * [DATA-61] *Skip this one*: each open task of `ids` moves to its next occurrence as completing it would ([DATA-54],
 * [DATA-55]), its dates and count in one update, with no copy and its subtasks left as they are; on its last occurrence
 * its repeat is removed instead. A task that is done or can't be skipped refuses the step, naming it, before anything is written.
 */
export async function skipOccurrence(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<Skipped[]> {
  const plans = (await liveRowsAheadTx(tx, ctx, input.ids)).map((row) => ({ id: String(row.id), row, plan: completionPlan(row, ctx.clock) }));
  const stuck = plans.find(({ row, plan }) => statusOf(row.status) === 'done' || (plan.outcome === 'done' && !plan.ended));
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

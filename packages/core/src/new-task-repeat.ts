// [CMD-60] [DATA-53] A new task made with a repeat (ADR 204 decision 9): the repeat set as `setRepeat` sets one, over the
// values the task will have (those typed, the view's rules', what it inherits), and written with them in its one insert.
import { DATE_FIELDS, DATE_GROUPS } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import type { CoreContext } from './context';
import { editedGroups } from './date-group';
import { CoreError } from './errors';
import { decodedTasksOf, type Schema } from './query';
import { ANCHOR_FIELD } from './recurrence';
import { repeatColumns, repeatPlan, type NewRepeat, type RepeatPlan } from './repeat-plan';
import { formatRepeat } from './repeat-phrase';
import { subjectOfPlanned } from './series-state';
import { weekStart } from './settings';
import type { NewTask } from './tasks';

/** [CMD-60] A new task's repeat, planned: what `repeatPlan` gives over its values, the time typed with it, and the repeat as shown. */
export interface PlannedNewRepeat {
  plan: Extract<RepeatPlan, { ok: true; same: false }>;
  time: string | null;
  phrase: string;
}

/**
 * [DATA-53] The date groups a new task under `parentId` inherits, whole (date, time, zone): those of the dates `passed`
 * names (what the view's rules and the parent pass down, `passedDown`).
 */
async function inheritedGroups(ctx: CoreContext, schema: Schema, parentId: string | null, passed: Readonly<Record<string, unknown>>): Promise<Record<string, unknown>> {
  const [parent] = parentId === null ? [] : await decodedTasksOf(ctx, schema, [parentId]);
  const out: Record<string, unknown> = {};
  for (const f of DATE_FIELDS) {
    if (!parent || passed[f] === undefined) continue;
    for (const c of [f, ...Object.values(DATE_GROUPS[f])]) out[c] = parent[c] ?? null;
  }
  return out;
}

/**
 * [CMD-60] [DATA-53] The repeat a new task is made with, planned over its values (`values`, after the view's rules) with the
 * dates typed (`typed`) choosing the anchor first (ADR 204 decision 9); a phrase the write refuses refuses the step.
 */
export async function newTaskRepeat(
  ctx: CoreContext, schema: Schema, w: { typed: NewTask; values: NewTask; repeat: NewRepeat; passed: Readonly<Record<string, unknown>> },
): Promise<PlannedNewRepeat> {
  const inherited = await inheritedGroups(ctx, schema, w.values.parentId ?? null, w.passed);
  const subject = subjectOfPlanned({ title: w.values.title, done: w.values.status === 'done', typed: { ...w.typed }, planned: { ...w.values }, inherited });
  const plan = repeatPlan(subject, w.repeat.phrase, { clock: ctx.clock, weekStart: await weekStart(ctx) });
  if (!plan.ok) throw new CoreError(plan.problem);
  // a new task has no repeat stored, so its plan is never the same one
  const set = plan as PlannedNewRepeat['plan'];
  return { plan: set, time: w.repeat.time, phrase: formatRepeat(set.repeat) };
}

/**
 * [CMD-60] The columns a new task's repeat adds to the date groups it is made with (`groups`): `repeatColumns`, as setting
 * one writes them; then the time typed with the repeat on the date it repeats, in the clock's zone ([DATA-46]).
 */
export function newTaskRepeatColumns(groups: Row, r: PlannedNewRepeat, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): Row {
  const columns = repeatColumns(groups, r.plan, clock);
  if (r.time === null) return columns;
  const field = ANCHOR_FIELD[r.plan.repeat.anchor];
  return { ...columns, ...editedGroups({ [DATE_GROUPS[field].time]: r.time }, { ...groups, ...columns }, clock) };
}

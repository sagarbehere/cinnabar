// [CMD-60] [DATA-53] A repeat typed in quick entry (ADR 204 decisions 1, 9 and 19), set as `setRepeat` sets one over the
// dates the task will have, in the same write as them: a new task's (those typed, the view's rules', what it inherits), in
// its one insert; a row edit's (the task's dates after the edit), in the edit's one update.
import { DATE_FIELDS, DATE_GROUPS, ownColumn, type DateField, type FlagField, type IsoDate } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { Clock } from './clock';
import type { CoreContext } from './context';
import { editedGroups } from './date-group';
import { CoreError } from './errors';
import { flagColumn } from './move-flags';
import { decodedTasksOf, type DecodedTask, type Schema } from './query';
import { ANCHOR_FIELD, NO_REPEAT } from './recurrence';
import { repeatColumns, repeatPlan, type NewRepeat, type RepeatPlan } from './repeat-plan';
import { formatRepeat } from './repeat-phrase';
import { subjectOfPlanned, subjectOfView } from './series-state';
import { weekStart } from './settings';
import { liveRowsAheadTx, validatePatch, type NewTask, type TaskPatch } from './tasks';
import type { Tx } from './tx';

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

/** [CMD-60] A typed repeat planned, or the refusal its write would give ([DATA-53]). */
export type Planned<T> = { ok: true; value: T } | { ok: false; problem: string };

/** [CMD-60] The write's answer to a plan: its value, or the refusal as the step's error. */
export function orRefuse<T>(p: Planned<T>): T {
  if (!p.ok) throw new CoreError(p.problem);
  return p.value;
}

/**
 * [CMD-60] [DATA-53] The repeat a new task is made with, planned over its values (`values`, after the view's rules) with the
 * dates typed (`typed`) choosing the anchor first (ADR 204 decision 9); or the refusal its write would give.
 */
export async function newTaskRepeat(
  ctx: CoreContext, schema: Schema, w: { typed: NewTask; values: NewTask; repeat: NewRepeat; passed: Readonly<Record<string, unknown>> },
): Promise<Planned<PlannedNewRepeat>> {
  const inherited = await inheritedGroups(ctx, schema, w.values.parentId ?? null, w.passed);
  const subject = subjectOfPlanned({ title: w.values.title, done: w.values.status === 'done', typed: { ...w.typed }, planned: { ...w.values }, inherited });
  const plan = repeatPlan(subject, w.repeat.phrase, { clock: ctx.clock, weekStart: await weekStart(ctx) });
  if (!plan.ok) return plan;
  // a new task has no repeat stored, so its plan is never the same one
  const set = plan as PlannedNewRepeat['plan'];
  return { ok: true, value: { plan: set, time: w.repeat.time, phrase: formatRepeat(set.repeat) } };
}

/**
 * [CMD-60] The columns a typed repeat adds to the task's date groups as they will be written (`groups`): `repeatColumns`, as
 * setting one writes them; then the time typed with the repeat on the date it repeats, in the clock's zone ([DATA-46]).
 */
export function newTaskRepeatColumns(groups: Row, r: PlannedNewRepeat, clock: Pick<Clock, 'now' | 'today' | 'timeZone'>): Row {
  const columns = repeatColumns(groups, r.plan, clock);
  return { ...columns, ...typedTime({ ...groups, ...columns }, r.plan, r.time, clock) };
}

/** [CMD-60] The time typed with a repeat already set, on the date it repeats; nothing when none was typed. */
function typedTime(groups: Row, plan: Extract<RepeatPlan, { ok: true }>, time: string | null, clock: Pick<Clock, 'today' | 'timeZone'>): Row {
  return time === null ? {} : editedGroups({ [DATE_GROUPS[ANCHOR_FIELD[plan.repeat.anchor]].time]: time }, groups, clock);
}

/**
 * [CMD-60] [CMD-44] A row edit's write, with its repeat: the edit's fields, flags and groups (`validatePatch`'s), and the
 * repeat typed (`rowRepeat`) or removed (`null`), in one update (ADR 157).
 */
export async function editWithRepeatTx(
  tx: Tx, ctx: CoreContext, w: { task: DecodedTask; patch: TaskPatch; flags: readonly (readonly [FlagField, boolean | null])[]; repeat: NewRepeat | null },
): Promise<void> {
  const [row] = await liveRowsAheadTx(tx, ctx, [w.task.id]);
  const { fields, edits } = validatePatch(w.patch);
  const groups = editedGroups(edits, row as Row, ctx.clock);
  const flags = Object.fromEntries(w.flags.map(([f, v]) => [f, flagColumn(v)]));
  const repeat = w.repeat === null ? NO_REPEAT : orRefuse(await rowRepeat(ctx, { task: w.task, row: row as Row, groups, repeat: w.repeat })).columns;
  await tx.update('task', w.task.id, { ...fields, ...flags, ...groups, ...repeat });
}

/**
 * [CMD-60] What a repeat typed in a row edit writes (`columns`, besides the edit's `groups`) and its phrase as shown: planned
 * over the task's dates after the edit (its `tasks_v` row with the edit's own groups laid over it, ADR 204 decision 1) and
 * set as `setRepeat` sets one; the same repeat typed with a time sets only the time. Or the refusal its write would give.
 */
export async function rowRepeat(ctx: CoreContext, w: { task: DecodedTask; row: Row; groups: Row; repeat: NewRepeat }): Promise<Planned<{ columns: Row; phrase: string }>> {
  const edited: Record<string, unknown> = { ...w.task };
  for (const [c, v] of Object.entries(w.groups)) edited[ownColumn(c)] = edited[c] = v; // the edit's own groups, as tasks_v will read them
  const plan = repeatPlan(subjectOfView(edited), w.repeat.phrase, { clock: ctx.clock, weekStart: await weekStart(ctx) });
  if (!plan.ok) return plan;
  const after: Row = { ...w.row, ...w.groups };
  const phrase = formatRepeat(plan.repeat);
  const columns = plan.same ? typedTime(after, plan, w.repeat.time, ctx.clock) : newTaskRepeatColumns(after, { plan, time: w.repeat.time, phrase }, ctx.clock);
  return { ok: true, value: { columns, phrase } };
}

/** [UI-68] [UI-70] [CMD-60] What a typed repeat will do, as the summary line says it: its phrase as shown and each date as it will be, or the refusal. */
export type TypedRepeatPreview = Planned<{ phrase: string; dates: Partial<Record<DateField, { date: IsoDate; time: string | null }>> }>;

/** [UI-68] The dates a write's groups hold (`groups`, the columns it writes), by field, for the summary. */
export function previewDates(groups: Row): Partial<Record<DateField, { date: IsoDate; time: string | null }>> {
  return Object.fromEntries(DATE_FIELDS.flatMap((f) => {
    const date = groups[f];
    const time = groups[DATE_GROUPS[f].time];
    return typeof date === 'string' ? [[f, { date, time: typeof time === 'string' ? time : null }]] : [];
  }));
}

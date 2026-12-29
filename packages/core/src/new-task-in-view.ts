// A task created in a view ([CMD-10]): where it lands, the changes the view's add rules make, and its values and
// typed repeat planned over them, written in its one insert.
import { parsedJson } from './json';
import {
  applyChanges,
  DATE_FIELDS,
  FLAG_FIELDS,
  isFlagField,
  type Change,
  type Literal,
  type TaskRow,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { dateValueGroup } from './date-group';
import { BLANK_READ, blankTaskRow, newTaskPlan } from './drop-rules';
import { decisionChanges, typedAsks, viewDecisions, type Held } from './decisions';
import { withGroupDay, withGroupOption, type EntryGroupValue } from './group-drop';
import { listGroupingOf } from './grouping';
import { isDropTarget } from './into-view';
import type { OwnValues } from './own-values';
import { passedDown } from './passed-down';
import { findPropertyByKey, propertyByKey, type Schema } from './query';
import { afterRules, parentAfter } from './rule-changes';
import { shownDate } from './shown-date';
import { checkedTag } from './task-tags';
import { propertyWrite } from './task-values';
import { createTaskTx, newTaskColumns, newTaskGroups, type MoreColumns, type NewTask, type TaskInsert } from './tasks';
import type { Tx } from './tx';
import {
  newTaskRepeat,
  orRefuse,
  typedRepeatColumns,
  type NewTaskInput,
  type Planned,
  type PlannedRepeat,
} from './typed-repeat';
import type { View } from './views';

/**
 * [CMD-29] Where a new top-level task lands in a view: its parent (null: the top level) and, in a grouped view, its group:
 * a date's day ('': no date), or a choice property's option ('': none; ADR 212).
 */
export interface NewTaskPlace {
  parent: string | null;
  /** Absent in a view grouped by neither. */
  group?: string;
}

/**
 * [CMD-29] [INV-11] [VIEW-18] Where a new top-level task lands in this view, as `createTask` makes it there: the parent the
 * view's rules give it (a task's pinned view: that task), and in a view grouped by a date the day its rules give it
 * (Upcoming: tomorrow), so the entry row opens where Enter puts its task. A view that takes no tasks: the top level.
 */
export async function newTaskPlace(ctx: CoreContext, schema: Schema, view: View): Promise<NewTaskPlace> {
  if (!isDropTarget(ctx, schema, view)) return { parent: null };
  const changes = await newTaskChanges(ctx, schema, { view, task: { title: '' } });
  const parent = parentAfter(changes, null);
  const grouping = listGroupingOf(view, schema.filter); // R-505: one reading of the grouping, the list's
  if (!grouping) return { parent };
  const { values } = await planNewTask(ctx, schema, { input: { title: '' }, changes });
  if ('property' in grouping) {
    // [VIEW-18] ADR 212: the option its rules set (a view's own add rule, say), as `createTask` writes it
    const set = values.props?.[grouping.property];
    return { parent, group: typeof set === 'string' && grouping.options.includes(set) ? set : '' }; // `knownOptionIds`, [DATA-12]
  }
  const field = grouping.date;
  // [DATA-31] as tasks_v reads it: its own date if set, else what its parent passes down
  const own = shownDate(newTaskGroups(values, ctx.clock), field, ctx.clock.timeZone);
  const day = own ?? shownDate(await passedDown(ctx, schema, values.parentId ?? null), field, ctx.clock.timeZone);
  return { parent, group: day?.day ?? '' };
}

/**
 * What a new task gets in a view: the view's add rules' changes ([DROP-01], [CMD-10]), less those for fields the input
 * sets ([CMD-42]); a new subtask keeps the parent it was created under ([CMD-19]).
 */
export async function newTaskChanges(
  ctx: CoreContext,
  schema: Schema,
  into: { view: View; task: NewTask; keepParent?: boolean },
): Promise<Change[]> {
  const { view, task: input } = into;
  const parentId = input.parentId ?? null;
  const plan = newTaskPlan(schema, view, await newTaskBlank(ctx, schema, input)); // [DROP-12] explicit rules even when it already matches
  // A subtask, or a task created below another ([CMD-22]), keeps the parent it was created under.
  // [CMD-42] Fields the input sets (typed in quick entry) win over the view's rules; its tags stay.
  const typed = new Set<string>([
    ...Object.keys(input).filter((k) => (input as unknown as Record<string, unknown>)[k] !== undefined),
    ...Object.keys(input.props ?? {}),
  ]);
  const typedTags = new Set(input.tags ?? []);
  return (plan.ok ? plan.changes : [])
    .filter((c) => (parentId === null && !into.keepParent) || c.field !== 'parent_id')
    .filter((c) => c.field === 'tags' || c.field === 'parent_id' || !typed.has(c.field))
    .filter((c) => c.field !== 'tags' || c.action !== 'remove' || !typedTags.has(c.value as string));
}

/** A new task as a view's add rules see it: blank but for its title, under the parent it is created under, with what that passes down. */
async function newTaskBlank(ctx: CoreContext, schema: Schema, input: NewTask): Promise<TaskRow> {
  const parentId = input.parentId ?? null;
  return {
    ...blankTaskRow(ctx, parentId),
    title: input.title,
    ancestor_ids: parentId ? [parentId, ...(schema.invert.ancestorIdsOf(parentId) ?? [])] : [],
    ...(await passedDown(ctx, schema, parentId)),
  };
}

/**
 * Makes a new task with the values the view's `changes` give it ([DROP-01]), and [CMD-60] its repeat planned over them
 * (ADR 204 decision 9), in its one insert; `repeat`, the repeat it got as shown.
 */
export async function makeNewTaskTx(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  w: NewTaskWith,
): Promise<{ id: string; repeat?: string }> {
  const { values, repeat } = await planNewTask(ctx, schema, w);
  if (!repeat) return { id: await createTaskTx(tx, ctx, schema, values) };
  const planned = orRefuse(repeat);
  return {
    id: await createTaskTx(tx, ctx, schema, { ...values, moreColumns: repeatColumnsOf(planned, ctx) }),
    repeat: planned.phrase,
  };
}

/** [CMD-60] The columns a planned repeat adds to a new task's insert, over the date groups it writes. */
const repeatColumnsOf =
  (planned: PlannedRepeat, ctx: CoreContext): MoreColumns =>
  (_stored, groups) =>
    typedRepeatColumns(groups, planned, ctx.clock);

/**
 * What a new task is made from: its typed input, the view's `changes` and the view itself (`view`, whose filter says what
 * it asks for, [DATA-63]), the defaults it gets where nothing else says (`defaults`: a top-level task outside a view into
 * the Inbox, [VIEW-13]), and [CMD-29] its entry row's group.
 */
export interface NewTaskWith {
  input: NewTaskInput;
  changes: readonly Change[];
  view?: View | undefined;
  defaults?: readonly Change[] | undefined;
  group?: EntryGroupValue | undefined;
}

/**
 * A new task's values after the view's `changes` ([DROP-01]) and what deciding about it writes ([DATA-63]), and [CMD-60] its
 * typed repeat planned over them, or the refusal.
 */
export async function planNewTask(
  ctx: CoreContext,
  schema: Schema,
  w: NewTaskWith,
): Promise<{ values: NewTask; repeat?: Planned<PlannedRepeat> }> {
  const { repeat, ...typed } = w.input;
  const { values, passed } = await newTaskValues(ctx, schema, typed, w);
  const planned = repeat ? await newTaskRepeat(ctx, { typed, values, repeat, passed }) : undefined;
  const insert: TaskInsert = planned?.ok ? { ...values, moreColumns: repeatColumnsOf(planned.value, ctx) } : values;
  const decided = await decidedNewTask(ctx, schema, {
    typed,
    values,
    passed,
    w,
    columns: newTaskColumns(insert, { clock: ctx.clock, now: () => ctx.clock.now() }),
  });
  return planned ? { values: decided, repeat: planned } : { values: decided };
}

/**
 * [CMD-42] [DATA-31] A new task's values: what was typed, then its view's rules (none outside a view), then [CMD-29] its
 * entry row's group's option (`group`, `withGroupOption`). A typed
 * multi-select option adds to what the task would show where it ends up, as an added option does on every
 * path (ADR 084, ADR 158); a cleared list keeps the tags typed.
 */
async function newTaskValues(
  ctx: CoreContext,
  schema: Schema,
  input: NewTask,
  w: Omit<NewTaskWith, 'input'>,
): Promise<{ values: NewTask; passed: Readonly<Record<string, unknown>> }> {
  const { group } = w;
  const changes = [...(w.defaults ?? []), ...w.changes];
  const parentId = parentAfter(changes, input.parentId ?? null);
  const isList = (key: string) => findPropertyByKey(schema, key, { flagged: false })?.type === 'multi_select';
  const typed = Object.entries(input.props ?? {});
  const adds = typed
    .filter(([k]) => isList(k))
    .flatMap(([field, v]) => ((v as string[] | null) ?? []).map((value): Change => ({ field, action: 'add', value })));
  const own: OwnValues = {
    tags: [...(input.tags ?? [])],
    props: Object.fromEntries(typed.filter(([k]) => !isList(k))),
  };
  const passed = await passedDown(ctx, schema, parentId);
  const next = afterRules(
    { own, parentId, shown: { id: '(new task)', ...BLANK_READ } },
    [...changes, ...adds],
    schema,
    passed,
  );
  const flags = Object.fromEntries(FLAG_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const dates = Object.fromEntries(DATE_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const values: NewTask = {
    ...input,
    ...withGroupDay(dates, group, { values: passed, timeZone: ctx.clock.timeZone }), // [CMD-29] ADR 266 decision 7: a date group's day, after the rules
    ...flags,
    ...next.fields,
    ...(next.parent !== undefined ? { parentId: next.parent } : {}),
    tags: [...new Set([...(input.tags ?? []), ...next.own.tags])],
    props: withGroupOption(next.own.props, group, passed), // [CMD-29] the entry row's group, after the rules
  };
  return { values, passed };
}

/**
 * [DATA-63] [DATA-64] A new task's values with what deciding about it writes over them: its own Inbox or Someday no, its
 * do date cleared, from the view's changes and what it is given (`givenChanges`), but what the typed values ask for and what the view does (`viewDecisions`), judged on the task as its insert will write
 * it (`columns`, `newTaskColumns`'s).
 */
async function decidedNewTask(
  ctx: CoreContext,
  schema: Schema,
  d: {
    typed: NewTask;
    values: NewTask;
    passed: Readonly<Record<string, unknown>>;
    w: Omit<NewTaskWith, 'input'>;
    columns: Row;
  },
): Promise<NewTask> {
  const { typed, values, w, columns } = d;
  const changes = [...(w.defaults ?? []), ...w.changes];
  const extra = decisionChanges(heldNew(values, d.passed, columns), [...changes, ...givenChanges(typed, columns)], {
    asked: typedAsks(typed),
  });
  if (!w.view) return decidedValues(values, extra);
  const row = await plannedRow(ctx, schema, values, columns);
  return decidedValues(values, viewDecisions(schema, w.view.filter, { row, extra, rules: w.changes }));
}

/**
 * A new task as the view's filter will read it once written: a blank task under its parent, with what that passes down,
 * then the columns its insert writes (`columns`, `newTaskColumns`'s: a column it leaves empty inherits, as `tasks_v` reads
 * it), its tags as `addTagRowTx` stores them and each value as `propertyWrite` makes it (a new task has none to keep).
 */
async function plannedRow(ctx: CoreContext, schema: Schema, values: NewTask, columns: Row): Promise<TaskRow> {
  const row: TaskRow = await newTaskBlank(ctx, schema, { title: values.title, parentId: values.parentId ?? null });
  for (const [column, v] of Object.entries(columns)) if (v !== null) row[column] = isFlagField(column) ? v === 1 : v;
  const adds = (field: string, items: readonly string[]) =>
    items.map((value): Change => ({ field, action: 'add', value }));
  const props = Object.entries(values.props ?? {}).flatMap(([field, value]): Change[] => {
    const written = propertyWrite(propertyByKey(schema, field, { flagged: false }), value, undefined, ctx.clock);
    if (written.options) return adds(field, written.options);
    const stored = typeof written.value === 'string' ? (parsedJson(written.value)?.value ?? null) : null; // as written just now
    const read = (
      typeof stored === 'object' && stored !== null ? dateValueGroup(stored).date : stored
    ) as Literal | null; // a date property: its date
    return read === null ? [] : [{ field, action: 'set', value: read }];
  });
  return applyChanges(
    row,
    [...adds('tags', [...new Set((values.tags ?? []).map(checkedTag))]), ...props],
    schema.invert,
  );
}

/** A new task's values with the decision's changes (`kept`) written over them. */
function decidedValues(values: NewTask, kept: readonly Change[]): NewTask {
  const out: NewTask = { ...values };
  for (const c of kept) {
    if (c.field === 'inbox') out.inbox = false;
    else if (c.field === 'someday') out.someday = false;
    else Object.assign(out, { do_date: null, do_time: null });
  }
  return out;
}

/**
 * [DATA-63] What a new task's given values decide about it: the do date its insert writes (`columns`: one typed or a rule's,
 * today's for a do time given alone, a repeat's, ADR 216's amendment, point 5), its tags typed, Someday typed.
 */
const givenChanges = (input: NewTask, columns: Row): Change[] => [
  ...(typeof columns.do_date === 'string'
    ? [{ field: 'do_date', action: 'set', value: columns.do_date } as const]
    : []),
  ...(input.tags ?? []).map((value): Change => ({ field: 'tags', action: 'add', value })),
  ...(input.someday === true ? [{ field: 'someday', action: 'set', value: true } as const] : []),
];

/** What a new task will hold, as `tasks_v` will read it: its own Inbox and Someday, else its parent's, and the do date its insert writes (`columns`). */
const heldNew = (values: NewTask, passed: Readonly<Record<string, unknown>>, columns: Row): Held => ({
  inbox: (values.inbox ?? passed.inbox) === true,
  someday: (values.someday ?? passed.someday) === true,
  dated: typeof columns.do_date === 'string',
});

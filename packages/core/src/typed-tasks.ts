// [CMD-36] [CMD-44] [CMD-60] What quick entry types becomes a write: a new task (`createTask`'s plan) and an edit in the
// row (`editTaskInRow`'s parts), each with its repeat; and the previews of that repeat the summary line shows ([UI-68], [UI-70]),
// worked out by the plan the write follows (docs/architecture.md §2: a preview of a write calls the function the write uses).
import { isFlagField, type Change } from '@cinnabar/filter';
import { decisionChanges, repeatDecision, typedAsks } from './decisions';
import type { Row } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { editedGroups, TIME_FIELDS } from './date-group';
import { isDropTarget } from './into-view';
import { newTaskChanges, planNewTask, type NewTaskWith } from './new-task-in-view';
import { passedDown } from './passed-down';
import { changedOwnValues, inheritedLists, ownValues, parentFlags } from './own-values';
import { getTask, type DecodedTask, type Schema } from './query';
import { quickTaskFields, type QuickValues } from './quick-entry';
import { previewRowEdit, type RowEdit } from './row-edit';
import { liveTaskOrNull } from './live-tasks';
import { newTaskGroups, validatePatch, type TaskPatch } from './tasks';
import {
  typedRepeatColumns,
  previewDates,
  rowRepeat,
  type NewTaskInput,
  type TypedRepeatPreview,
} from './typed-repeat';
import { weekStart, workdays } from './settings';
import { getView } from './views';
import { entryGroupOption, type EntryGroupValue } from './group-drop';

export interface CreateTask extends NewTaskInput {
  /** The view the task is created in: its add rules fill the task in when it can take tasks ([CMD-10], [DROP-07]). */
  viewId?: string | undefined;
  /** [CMD-22] Keep `parentId` even when the view's rules would choose a parent (a task created below another). */
  keepParent?: boolean | undefined;
  /** [CMD-29] [VIEW-18] The group the entry row is drawn in, in a view grouped by a choice property: its option ('' "No value"). */
  group?: string | undefined;
}

/** [VIEW-13] A top-level task created outside a view goes to the Inbox, unless what it is created with says otherwise. */
const INTO_INBOX: Change = { field: 'inbox', action: 'set', value: true };

/**
 * [VIEW-13] [CMD-10] [CMD-20] What `createTask` makes from its input: in a view that can take tasks, the input and the view's
 * add rules' changes (a subtask keeps its parent); otherwise a top-level task goes to the Inbox, unless the input says
 * `inbox: false` (`inboxInstead` when a view was asked for), and a subtask inherits from its parent.
 */
export async function plannedTask(
  ctx: CoreContext,
  schema: Schema,
  input: CreateTask,
): Promise<NewTaskWith & { changes: Change[]; inboxInstead: boolean }> {
  const { viewId, keepParent, group, ...task } = input;
  const view = viewId === undefined ? undefined : await getView(ctx, viewId);
  // [CMD-29] applied after the rules (`planNewTask`); in a view that can't hold tasks too, as a typed value is (review F1 of 157cb34)
  const typedDates = { do_date: task.do_date, due_date: task.due_date, deadline: task.deadline }; // [CMD-29] a date typed wins
  const option = entryGroupOption(schema, view, {
    group,
    typed: { props: task.props, dates: typedDates },
    timeZone: ctx.clock.timeZone,
  });
  const given = option ? { group: option } : {};
  if (view && isDropTarget(ctx, schema, view))
    return {
      input: task,
      changes: await newTaskChanges(ctx, schema, { view, task, keepParent: keepParent === true }),
      view,
      inboxInstead: false,
      ...given,
    };
  const topLevel = (task.parentId ?? null) === null;
  // [DATA-31] typed options add to what it inherits; [DATA-63] the Inbox is a default, which a decision typed with it overrides
  return {
    input: task,
    changes: [],
    defaults: topLevel && task.inbox === undefined ? [INTO_INBOX] : [],
    inboxInstead: view !== undefined && topLevel,
    ...given,
  };
}

/**
 * [CMD-27] [CMD-22] [CMD-19] [CMD-60] What the entry row's text creates, as `task.new`, `task.newBelow` and `task.newSubtask`
 * send it and the summary line previews it: the title, the fields typed, under `parentId`; `below` (a task at this level, below
 * one) keeps that parent over the view's rules. The view and the position are the caller's.
 */
function entryTaskInput(o: EntryTyped & { parentId?: string | null; below?: boolean }): CreateTask {
  return {
    title: o.title,
    ...quickTaskFields(o.values),
    ...(o.parentId !== undefined ? { parentId: o.parentId } : {}),
    ...(o.below ? { keepParent: true } : {}),
    ...(o.group !== undefined ? { group: o.group } : {}),
  };
}

/** What the entry row sends: its title, the values typed, and [CMD-29] the group it is drawn in. */
interface EntryTyped {
  title: string;
  values?: QuickValues | undefined;
  group?: string | undefined;
}

/**
 * [UI-68] [CMD-60] Which typed values a typed repeat's plan reads (its anchor's dates and times, Inbox and Someday, which choose
 * the view's rules, and the repeat itself), and which it doesn't: every key of `QuickValues`, so a new one must be placed (R-468).
 */
const PLAN_READS = {
  do_date: true,
  due_date: true,
  deadline: true,
  do_time: true,
  due_time: true,
  deadline_time: true,
  inbox: true,
  someday: true,
  repeat: true,
  tags: false,
  props: false,
} as const satisfies Record<keyof Required<QuickValues>, boolean>;

/**
 * [UI-68] [CMD-60] What a typed repeat's preview is worked out from: the values its plan reads (`PLAN_READS`) and the tints
 * removed. The entry row asks again only when this changes, not at every keystroke (R-468). Null with no repeat typed.
 */
export function repeatPlanInputs(
  values: QuickValues,
  clear: RowEdit['clear'],
): { values: Partial<QuickValues>; clear: RowEdit['clear'] } | null {
  if (!values.repeat) return null;
  const read = Object.fromEntries(Object.entries(values).filter(([k]) => PLAN_READS[k as keyof typeof PLAN_READS]));
  return { values: read, clear };
}

/** [CMD-29] [CMD-22] [CMD-19] Where a new task goes: at the top level, below a task (under that task's parent as stored), or as a subtask (B-138). */
export type NewTaskAt = { kind: 'top' } | { kind: 'below'; after: string } | { kind: 'subtask'; parent: string };

/**
 * [CMD-29] [CMD-22] [CMD-19] [CMD-60] B-138: what `task.new`, `task.newBelow` and `task.newSubtask` send for a task made `at` a
 * place, and so what the summary line previews: below a task, under its parent as stored when this runs, read here once
 * for both, so a move by another device before the refresh can't make them plan for different parents.
 */
export async function newTaskInputAt(
  ctx: CoreContext,
  schema: Schema,
  at: NewTaskAt,
  o: EntryTyped,
): Promise<CreateTask> {
  if (at.kind === 'top') return entryTaskInput(o);
  if (at.kind === 'subtask') return entryTaskInput({ ...o, parentId: at.parent });
  const sibling = await getTask(ctx, schema, at.after);
  return entryTaskInput({ ...o, parentId: sibling?.parent_id ?? null, below: true });
}

/**
 * [UI-68] [CMD-60] What a new task's typed repeat will do, as `createTask` would plan it: its phrase as shown and the dates
 * typed or moved (the anchor's too), or the refusal; null with no repeat typed.
 */
export async function previewNewTaskRepeat(
  ctx: CoreContext,
  schema: Schema,
  input: CreateTask,
): Promise<TypedRepeatPreview | null> {
  if (!input.repeat) return null;
  const planned = await plannedTask(ctx, schema, input);
  const { repeat, values } = await planNewTask(ctx, schema, planned);
  if (!repeat?.ok) return repeat ?? null;
  // ADR 266 decision 7: a date group's day is one of the task's dates where the write gives it (not where it inherits it),
  // so the repeat's move shifts it as the write does, whichever date the repeat is anchored on
  const g =
    planned.group?.kind === 'date' && values[planned.group.field] === planned.group.day ? planned.group : undefined;
  const typed = newTaskGroups(g ? { [g.field]: g.day, ...planned.input } : planned.input, ctx.clock);
  return {
    ok: true,
    value: {
      phrase: repeat.value.phrase,
      dates: previewDates({ ...typed, ...typedRepeatColumns(typed, repeat.value, ctx.clock) }),
    },
  };
}

/**
 * [UI-68] [CMD-29] ADR 212's amendment, point 7, ADR 266 decision 7: the option or day the new task takes from its entry row's group, as `createTask`
 * would plan it (the plan's own answer, so the line can't say another), for the summary line; none where it takes none.
 */
export async function previewNewTaskGroup(
  ctx: CoreContext,
  schema: Schema,
  input: CreateTask,
): Promise<EntryGroupValue | undefined> {
  const planned = await plannedTask(ctx, schema, input);
  const g = planned.group;
  if (!g) return undefined;
  const { values } = await planNewTask(ctx, schema, planned);
  if (g.kind === 'date') return values[g.field] === g.day ? g : undefined; // ADR 266 decision 7
  return values.props?.[g.key] === g.option ? g : undefined;
}

/** [CMD-44] What a row edit writes, worked out once for the write and the preview: the task, its own values after, and the patch. */
export function rowEditParts(schema: Schema, task: DecodedTask, edit: RowEdit) {
  const own = ownValues(task, schema);
  const flags = parentFlags(task); // [DATA-63] what the task shows without its own Inbox and Someday
  const parent = { inbox: flags.inbox.value, someday: flags.someday.value };
  const next = previewRowEdit({ own, inherited: inheritedLists(task, schema), parent }, edit, schema.properties).values;
  const changes = changedOwnValues(own, next);
  // Review F1 of 99a015a: a time typed is sent even when its text is the stored one, so it is written in this device's zone ([DATA-46], D110)
  const typed = Object.fromEntries(
    TIME_FIELDS.flatMap((f) => (edit.values?.[f] !== undefined && next[f] === edit.values[f] ? [[f, next[f]]] : [])),
  );
  const patch: TaskPatch = { ...(edit.title !== undefined ? { title: edit.title } : {}), ...changes.dates, ...typed }; // ADR 126: only a title the person changed
  const repeat = edit.values?.repeat ?? (own.repeat && !next.repeat ? null : undefined); // [CMD-60] typed, or its tint removed
  return { next, changes, patch, repeat, parent };
}

/**
 * [UI-70] [CMD-60] What a repeat typed in a row edit will do, as `editTaskInRow` would plan it: its phrase as shown and the
 * task's dates after the edit, or the refusal; null with no repeat typed.
 */
export async function previewRowEditRepeat(
  ctx: CoreContext,
  schema: Schema,
  input: { id: string; edit: RowEdit },
): Promise<TypedRepeatPreview | null> {
  const [task, row] = await Promise.all([getTask(ctx, schema, input.id), liveTaskOrNull(ctx, input.id)]);
  if (!task || !row) return null; // gone while the row was open: the save says so
  const { patch, repeat, next, changes, parent } = rowEditParts(schema, task, input.edit);
  if (!repeat) return null;
  const groups = editedGroups(validatePatch(patch).edits, row as Row, ctx.clock);
  const inherited = await passedDown(ctx, schema, task.parent_id ?? null); // R-430: what tasks_v will read for a date the edit removes
  const planned = rowRepeat(
    { clock: ctx.clock, weekStart: await weekStart(ctx), workdays: await workdays(ctx) },
    { title: task.title, row: row as Row, groups, inherited, repeat },
  );
  if (!planned.ok) return planned;
  const after: Row = { ...(row as Row), ...groups, ...planned.value.columns };
  // [DATA-63] its do date's decision, as the step's end writes it: on the flags the edit leaves as they were
  const held = {
    inbox: (next.inbox ?? parent.inbox) === true,
    someday: (next.someday ?? parent.someday) === true,
    dated: true,
  };
  const written = new Set(changes.flags.map(([f]) => f));
  const decided = decisionChanges(held, repeatDecision(row as Row, after), { asked: typedAsks(input.edit.values) });
  const off = decided.flatMap((c) => (isFlagField(c.field) && !written.has(c.field) ? [c.field] : []));
  return {
    ok: true,
    value: { phrase: planned.value.phrase, dates: previewDates(after), ...(off.length ? { off } : {}) },
  };
}

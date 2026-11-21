// A task into a view ([DROP-01]–[DROP-07], [DROP-10], [DROP-11], [CMD-10]): whether a view can take one, and
// the writers that make it match: a drop or "Move to…", and a task created there. Both write what `afterRules`
// makes of the rules, after the move a rule makes (ADR 158).
import { DATE_FIELDS, DATE_GROUPS, FLAG_FIELDS, compileFilter, isDateField, normalizeTag, type Change, type Filter, type PropId, type TaskRow } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import { blankTaskRow, newTaskPlan, planViewRules } from './drop-rules';
import { inheritedFieldNames } from './inherited-fields';
import { changedOwnValues, ownValues, type OwnValues } from './own-values';
import { isKnownOption } from './values';
import { decodedTasksOf, findPropertyByKey, getTask, propertyByKey, tasksViewFor, type DecodedTask, type Schema } from './query';
import { optionRowsOf, readPropertyRowsTx, type PropertyRows } from './task-options';
import { afterRules, parentAfter } from './rule-changes';
import {
  newTaskGroups,
  addTagTx, checkedTag, completeTaskTx, createTaskTx, validatePatch, liveRowsAheadTx, moveTaskTx, moveTasksTx, completionQuestion, ownValueTx, propertyWrite, removeTagTx, reopenTaskTx, NO_SUCH_TASK, setPropertyTx, setStatusesTx, updateTasksTx,
  type CompletionChoice, type MoreColumns, type NewTask, type SubtaskChoice, type TaskPatch,
} from './tasks';
import { flagColumn, type SettledFlags } from './move-flags';
import { movingBlock } from './ordering';
import { inheritChain } from './inherited-under';
import { newTaskRepeat, typedRepeatColumns, orRefuse, type NewTaskInput, type Planned, type PlannedRepeat } from './typed-repeat';
import type { CopyEdits, Tx } from './tx';
import type { Row } from '@cinnabar/storage/adapter';
import { repeatingCompletionsTx } from './completions';
import { editedGroups } from './date-group';
import { groupFieldOf, groupPropertyOf } from './grouping';
import { shownDate } from './shown-date';
import { readAheadTx } from './chunks';
import { groupBy } from './group-by';
import { withGroupOption, type EntryGroupValue } from './group-drop';
import { taskPropId, taskTagId } from './ids';
import { viewBranch } from './view-branch';
import { viewNeedsRepair, type View } from './views';

/** [DROP-07] Views whose rules can't place a task are not drop targets and are hidden from "Move to…". */
export function isDropTarget(ctx: CoreContext, schema: Schema, view: View): boolean {
  // [PROP-18] [VIEW-17] A view that needs repair (a deleted property, its task gone) is not a drop target:
  // checked, not caught (ADR 052), so a real error isn't mistaken for one.
  if (viewBranch(schema, view)?.state === 'gone' || viewNeedsRepair(schema, view)) return false;
  return newTaskPlan(schema, view, blankTaskRow(ctx)).ok;
}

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
  const property = groupPropertyOf(view, schema.filter);
  if (property) { // [VIEW-18] ADR 212: the option its rules set (a view's own add rule, say), as `createTask` writes it
    const set = (await planNewTask(ctx, schema, { input: { title: '' }, changes })).values.props?.[property.key];
    return { parent, group: typeof set === 'string' && isKnownOption(property, set) ? set : '' };
  }
  const field = groupFieldOf(view);
  if (field === undefined) return { parent };
  const { values } = await planNewTask(ctx, schema, { input: { title: '' }, changes });
  // [DATA-31] as tasks_v reads it: its own date if set, else what its parent passes down
  const own = shownDate(newTaskGroups(values, ctx.clock), field, ctx.clock.timeZone);
  const day = own ?? shownDate(await passedDown(ctx, schema, values.parentId ?? null), field, ctx.clock.timeZone);
  return { parent, group: day?.day ?? '' };
}

/** Which of these tasks match a filter, in SQL: what is stored, not a row as loaded. */
export async function matchingIds(ctx: CoreContext, schema: Schema, filter: Filter, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const compiled = compileFilter(filter, schema.compile);
  const view = tasksViewFor(ctx, schema, filter, ids);
  const rows = (await ctx.storage.query({
    sql: `${view.sql} SELECT id FROM tasks_v WHERE ${compiled.sql}${view.only}`,
    params: [...view.params, ...compiled.params, ...view.onlyParams],
  })) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

/**
 * [DROP-01] Writes a view's rule changes to a task: what `afterRules` makes of its own values, written as the
 * difference from them through the task's own writers (R-56), as `editTaskInRow` writes a row edit. A move
 * writes the yes/no values the rules leave, once ([TREE-15], ADR 157, ADR 158); the rest is the difference
 * from what the move left.
 */
// The one-task form, reading the task and its parent itself: the rules' tests drive one task's changes through it (review F2 of 54ba1b6).
export async function applyChangesTx(tx: Tx, ctx: CoreContext, schema: Schema, input: { taskId: string; changes: readonly Change[] }): Promise<void> {
  const row = await getTask(ctx, schema, input.taskId);
  if (!row) throw new CoreError(NO_SUCH_TASK);
  await applyChangesToRowTx(tx, ctx, schema, { row, changes: input.changes, passed: await passedDown(ctx, schema, parentAfter(input.changes, row.parent_id)) });
}

/**
 * `applyChangesTx` on a task its caller has read (`row`, from `tasks_v` as stored), with what its parent after the
 * changes passes down (`passed`, `passedDownAll`'s) and a multi-select's rows read for the step (`reads`, by property):
 * a step over many tasks reads them together (B-99: two `tasks_v` reads a task made Move to… on 10,000 tasks take 527 s).
 */
async function applyChangesToRowTx(
  tx: Tx, ctx: CoreContext, schema: Schema, input: { row: DecodedTask; changes: readonly Change[]; passed: Readonly<Record<string, unknown>> },
): Promise<void> {
  const planned = planChanges(schema, input);
  const written = planned.next.parent === undefined ? null : await moveTaskTx(tx, ctx, planned.row.id, { parent: planned.next.parent, flags: planned.decided }); // appended last ([INV-11])
  await finishChangesTx(tx, ctx, schema, { planned, written });
}

/** What the rules make of one task (`afterRules`), and the yes/no values they decide, for the move to write. */
function planChanges(schema: Schema, input: { row: DecodedTask; changes: readonly Change[]; passed: Readonly<Record<string, unknown>> }) {
  const { row, changes, passed } = input;
  const next = afterRules({ own: ownValues(row, schema), parentId: row.parent_id, shown: row }, changes, schema, passed);
  // The rules decide the yes/no values they name; the move decides the rest when it writes, and says what it wrote,
  // so the values written after it are the difference from what is there by then ([TREE-15], ADR 157, ADR 158).
  const flags = ruledFlags(schema, changes);
  return { row, next, flags, decided: flags.decided(next.own) };
}

/** A planned task's writes after its move (`written`, what the move wrote; null when it didn't move): its own values, then its status. */
async function finishChangesTx(
  tx: Tx, ctx: CoreContext, schema: Schema,
  w: { planned: ReturnType<typeof planChanges>; written: SettledFlags | null; reads?: ReadonlyMap<PropId, PropertyRows> | undefined },
): Promise<void> {
  const { planned: { row, next, flags }, written, reads } = w;
  const was = flags.after(ownValues(row, schema), written);
  const { status, ...rest } = next.fields;
  await writeOwn(tx, ctx, schema, { taskId: row.id, was, now: flags.keep(next.own, was), fields: rest, reads });
  await writeStatus(tx, ctx, row, status);
}

/**
 * B-103: the moves a step's rules make, the tasks going under one parent moved together in the step's order, each appended
 * after the one before as a task's own move appends it last ([INV-11]), each with the values its rules decided: one
 * `moveTasksTx` a parent, not a move a task (review F1 of 2d10899: grouped by their values too, they lost that order).
 * What each move wrote, by task.
 */
async function moveInBlocksTx(tx: Tx, ctx: CoreContext, planned: readonly ReturnType<typeof planChanges>[]): Promise<Map<string, SettledFlags | null>> {
  const blocks = groupBy(planned.filter((p) => p.next.parent !== undefined), (p) => p.next.parent as string | null, (p) => p.row.id);
  const decided = new Map(planned.map((p) => [p.row.id, p.decided]));
  const written = new Map<string, SettledFlags | null>();
  for (const [parent, ids] of blocks) for (const [id, w] of await moveTasksTx(tx, ctx, ids, { parent, flags: (task) => decided.get(task) })) written.set(id, w);
  return written;
}

/**
 * Writes a task's own values where `now` differs from `was`, each through its own writer, and the other fields
 * the rules set ([INV-25], [INV-26]: a cleared value inherits again; one writer of a flag, R-50).
 */
async function writeOwn(
  tx: Tx, ctx: CoreContext, schema: Schema,
  w: { taskId: string; was: OwnValues; now: OwnValues; fields: Record<string, string | null>; reads?: ReadonlyMap<PropId, PropertyRows> | undefined },
): Promise<void> {
  const { taskId } = w;
  const changes = changedOwnValues(w.was, w.now);
  const fields = { ...changes.dates, ...w.fields } as TaskPatch;
  if (changes.flags.length || Object.keys(fields).length) await updateTasksTx(tx, ctx, [taskId], fields, changes.flags);
  for (const t of changes.tags.add) await addTagTx(tx, ctx, taskId, t);
  for (const t of changes.tags.remove) await removeTagTx(tx, ctx, taskId, t);
  for (const [key, value] of changes.props) {
    const read = w.reads?.get(propertyByKey(schema, key, { flagged: false }).id);
    await setPropertyTx(tx, ctx, schema, taskId, key, value, { read }); // a view's rules name it by key
  }
}

/**
 * The yes/no fields of a drop: the ones its rules name (`decided`: their values, for the move to write), what the
 * task holds once the move has written its own (`after`), and the rules' values with every field they don't
 * name left as the move left it (`keep`): each written once, by the move or after it.
 */
function ruledFlags(schema: Schema, changes: readonly Change[]) {
  const named = new Set(changes.map((c) => c.field));
  const builtin = FLAG_FIELDS.filter((f) => named.has(f));
  const props = schema.properties.filter((p) => p.type === 'boolean');
  const yes = (v: unknown) => (typeof v === 'boolean' ? v : null);
  return {
    decided: (own: OwnValues): SettledFlags => ({
      task: Object.fromEntries(builtin.map((f) => [f, yes(own[f])])),
      props: new Map(props.filter((p) => named.has(p.key)).map((p): [PropId, boolean | null] => [p.id, yes(own.props[p.key])])),
    }),
    after: (own: OwnValues, written: SettledFlags | null): OwnValues => {
      const out = { ...own, tags: [...own.tags], props: { ...own.props } } as OwnValues & Record<string, unknown>;
      for (const [f, v] of Object.entries(written?.task ?? {})) if (v === null || v === undefined) delete out[f]; else out[f] = v;
      for (const p of props) {
        if (!written?.props.has(p.id)) continue;
        const v = written.props.get(p.id);
        if (v === null || v === undefined) delete out.props[p.key]; else out.props[p.key] = v;
      }
      return out;
    },
    keep: (now: OwnValues, was: OwnValues): OwnValues => {
      const out = { ...now, tags: [...now.tags], props: { ...now.props } } as OwnValues & Record<string, unknown>;
      const w = was as OwnValues & Record<string, unknown>;
      for (const f of FLAG_FIELDS) if (!named.has(f)) { if (w[f] === undefined) delete out[f]; else out[f] = w[f]; }
      for (const p of props) if (!named.has(p.key)) { if (was.props[p.key] === undefined) delete out.props[p.key]; else out.props[p.key] = was.props[p.key]; }
      return out;
    },
  };
}

/** [TREE-11] [CMD-26] A rule that completes or reopens goes through the completion writers (ADR 131); [DROP-13] a completion planned plain (D135). */
async function writeStatus(tx: Tx, ctx: CoreContext, row: TaskRow, status: string | null | undefined): Promise<void> {
  if (status === 'done' && row.status !== 'done') await completeTaskTx(tx, ctx, row.id, { plain: true });
  else if (status === 'open' && row.status === 'done') await reopenTaskTx(tx, ctx, row.id);
}

export interface ViewApplyResult {
  taskId: string;
  outcome: 'changed' | 'already' | 'failed';
  changes: Change[];
  /** For the toast: "Already in Today", or why it failed. */
  message?: string;
}

/**
 * The one code path for dropping tasks on a view and choosing a view in "Move to…" ([DROP-01]).
 * Each task gets its own rules ([DROP-11]); all writes land in the caller's transaction, so the
 * whole drop is one undo step ([DROP-10]).
 */
export async function applyViewToTasksTx(
  tx: Tx, ctx: CoreContext, schema: Schema, input: { view: View; ids: readonly string[]; subtasks?: SubtaskChoice | undefined },
): Promise<ViewApplyResult[] | { needsChoice: CompletionChoice }> {
  const { view, ids: taskIds } = input;
  const matching = await matchingIds(ctx, schema, view.filter, taskIds);
  const byId = new Map((await decodedTasksOf(ctx, schema, taskIds)).map((t) => [t.id, t]));
  // R-321: `moveToView`, the one caller, has refused a task that isn't live, so each is read here
  const plans = taskIds.flatMap((taskId) => {
    const row = byId.get(taskId);
    return row ? [{ taskId, row, plan: planViewRules(schema, view, row, matching.has(taskId)) }] : [];
  });
  // The question, unless "only these" was chosen: then nothing below is written, and it needn't be read (review F3 of d6abfbe).
  const choice = input.subtasks === 'only-this' ? undefined : await completionChoice(ctx, plans, taskIds);
  if (choice && input.subtasks === undefined) return { needsChoice: choice };
  // ADR 081 decision 5 (R-317, D94): a dropped task whose ancestor is dropped too keeps its place under it; only the
  // tops take a rule that sets the parent.
  const tops = new Set(await movingBlock(ctx, taskIds));
  const changesOf = (taskId: string, changes: Change[]): Change[] => (tops.has(taskId) ? changes : changes.filter((c) => c.field !== 'parent_id'));
  const writes = plans.flatMap((p) => (p.plan.ok && !p.plan.alreadyMatches ? [{ ...p, changes: changesOf(p.taskId, p.plan.changes) }] : []));
  // B-99: the parents' passed-down values read together, as the tasks were above, not two `tasks_v` reads a task
  const passed = await passedDownAll(ctx, schema, writes.map((w) => parentAfter(w.changes, w.row.parent_id)));
  await readAheadTx(tx, ctx, 'task', writes.map((w) => w.taskId)); // and their rows, which each task's write reads (`liveRowsAheadTx`)
  const reads = await readOwnRowsAheadTx(tx, ctx, schema, writes);
  const planned = writes.map((w) => planChanges(schema, { row: w.row, changes: w.changes, passed: passed.get(parentAfter(w.changes, w.row.parent_id)) ?? {} }));
  // [DROP-13] D135: a task whose completion moves a series forward, or copies it under one, as the step's end will find it,
  // gets nothing of its own: its rules' changes go to its done copy
  const repeating = await repeatingDropsTx(tx, ctx, planned, input.subtasks === 'all' ? (choice?.openSubtasks ?? []) : []);
  const own = planned.filter((p) => !repeating.has(p.row.id));
  const moved = await moveInBlocksTx(tx, ctx, own); // B-103
  for (const p of own) await finishChangesTx(tx, ctx, schema, { planned: p, written: moved.get(p.row.id) ?? null, reads });
  for (const p of planned) if (repeating.has(p.row.id)) await completeTaskTx(tx, ctx, p.row.id, { copy: await copyEditsTx(tx, ctx, schema, p) });
  const results: ViewApplyResult[] = plans.map(({ taskId, plan }) => {
    if (!plan.ok) return { taskId, outcome: 'failed', changes: [], message: plan.reason };
    if (plan.alreadyMatches) return { taskId, outcome: 'already', changes: [], message: `Already in ${view.name}` };
    return { taskId, outcome: 'changed', changes: changesOf(taskId, plan.changes) };
  });
  // [TREE-11] With "all", the open subtasks the question named, each once: a task's own walk would reach a dropped
  // subtask of a dropped task a second time (R-317; ADR 157 refuses that write).
  if (input.subtasks === 'all') await setStatusesTx(tx, ctx, choice?.openSubtasks ?? [], 'done'); // B-85: read together
  return results;
}

/** Whether a task's rules complete it now: they set it done, and it is open. */
const completesNow = (p: ReturnType<typeof planChanges>): boolean => p.next.fields.status === 'done' && p.row.status !== 'done';

/**
 * [DROP-13] Of the planned tasks, those whose rules complete them and whose completion moves a series forward or copies
 * them under one, decided before anything is written as the step's end decides it, with `subtasks` (*all*'s open
 * subtasks, completed with them) among what the step completes (decision 27).
 */
async function repeatingDropsTx(tx: Tx, ctx: CoreContext, planned: readonly ReturnType<typeof planChanges>[], subtasks: readonly string[]): Promise<Set<string>> {
  const completing = [...planned.filter(completesNow).map((p) => p.row.id), ...subtasks];
  if (!completing.length) return new Set();
  await liveRowsAheadTx(tx, ctx, completing); // the rows the end of the step reads them from
  return repeatingCompletionsTx(tx, ctx, completing);
}

/**
 * [DROP-13] D135: what a task's rules change, in the form its done copy stores it: its date groups over its stored row,
 * its yes/no columns, its tags to add and remove, and each changed value as every writer writes it (`propertyWrite`), with
 * a rule's move. Nothing of it is written to the task itself.
 */
async function copyEditsTx(tx: Tx, ctx: CoreContext, schema: Schema, { row, next }: ReturnType<typeof planChanges>): Promise<CopyEdits> {
  const changes = changedOwnValues(ownValues(row, schema), next.own);
  const stored = tx.storedAhead('task', row.id) as Row; // read ahead with the drop's tasks
  const props: CopyEdits['props'][number][] = [];
  for (const [key, value] of changes.props) {
    const property = propertyByKey(schema, key, { flagged: false }); // a view's rules name it by key
    const own = property.type === 'date' ? await ownValueTx(tx, ctx, { property, taskId: row.id }) : undefined;
    props.push({ propertyId: property.id, ...propertyWrite(property, value, own, ctx.clock) });
  }
  return {
    task: { ...editedGroups(validatePatch(changes.dates).edits, stored, ctx.clock), ...Object.fromEntries(changes.flags.map(([f, v]) => [f, flagColumn(v)])) }, // checked as every writer checks them (review F4 of ed0eca9)
    tags: { add: changes.tags.add.map(checkedTag), remove: changes.tags.remove.map(normalizeTag) },
    props,
    ...(next.parent !== undefined ? { parent: next.parent } : {}),
  };
}

/**
 * Review F1 of 54ba1b6: the tag and value rows a step's writes can touch, read per `IN_CHUNK` and handed to it, not one
 * query per tag or value a task: each task's tags and the ones its rules name (a cleared list removes them all, as Inbox's
 * rules do), each value a rule names, and a multi-select's own option rows (returned by property, for its writes).
 */
async function readOwnRowsAheadTx(
  tx: Tx, ctx: CoreContext, schema: Schema, writes: readonly { taskId: string; row: DecodedTask; changes: readonly Change[] }[],
): Promise<Map<PropId, PropertyRows>> {
  const named = (w: (typeof writes)[number], field: string) => w.changes.flatMap((c) => (c.field === field && 'value' in c && typeof c.value === 'string' ? [c.value] : []));
  await readAheadTx(tx, ctx, 'task_tag', writes.flatMap((w) => [...new Set([...w.row.tags, ...named(w, 'tags')])].map((tag) => taskTagId(ctx, w.taskId, normalizeTag(tag))))); // as `addTagTx` stores it (review note N1 of 3f2214f)
  const properties = [...new Set(writes.flatMap((w) => w.changes.map((c) => c.field)))].flatMap((f) => findPropertyByKey(schema, f, { flagged: false }) ?? []);
  const reads: Map<PropId, PropertyRows> = new Map();
  for (const p of properties) {
    const slots = writes.map((w) => ({ taskId: w.taskId, options: [...new Set([...(optionRowsOf(p.type, w.row[p.key]) ?? []), ...named(w, p.key)])] }));
    if (p.type === 'multi_select') reads.set(p.id, await readPropertyRowsTx(tx, ctx, p.id, slots));
    else await readAheadTx(tx, ctx, 'task_prop', writes.map((w) => taskPropId(ctx, w.taskId, p.id)));
  }
  return reads;
}

/**
 * [TREE-11] The choice a drop must ask for: completing's own question (`completionQuestion`, ADR 131) of the open tasks
 * its rules complete, the dropped tasks chosen; none when nothing needs asking.
 */
async function completionChoice(
  ctx: CoreContext, plans: readonly { taskId: string; row: DecodedTask; plan: ReturnType<typeof planViewRules> }[], taskIds: readonly string[],
): Promise<CompletionChoice | undefined> {
  const completes = (p: (typeof plans)[number]): boolean => p.row.status === 'open' && p.plan.ok && !p.plan.alreadyMatches
    && p.plan.changes.some((c) => c.field === 'status' && c.action === 'set' && c.value === 'done');
  return completionQuestion(ctx, plans.filter(completes).map((c) => ({ id: c.taskId, title: c.row.title })), taskIds);
}

/**
 * What a new task gets in a view: the view's add rules' changes ([DROP-01], [CMD-10]), less those for fields the input
 * sets ([CMD-42]); a new subtask keeps the parent it was created under ([CMD-19]).
 */
export async function newTaskChanges(ctx: CoreContext, schema: Schema, into: { view: View; task: NewTask; keepParent?: boolean }): Promise<Change[]> {
  const { view, task: input } = into;
  const parentId = input.parentId ?? null;
  const blank: TaskRow = {
    ...blankTaskRow(ctx, parentId), title: input.title,
    ancestor_ids: parentId ? [parentId, ...(schema.invert.ancestorIdsOf(parentId) ?? [])] : [],
    ...(await passedDown(ctx, schema, parentId)),
  };
  const plan = newTaskPlan(schema, view, blank); // [DROP-12] explicit rules even when it already matches
  // A subtask, or a task created below another ([CMD-22]), keeps the parent it was created under.
  // [CMD-42] Fields the input sets (typed in quick entry) win over the view's rules; its tags stay.
  const typed = new Set<string>([...Object.keys(input).filter((k) => (input as unknown as Record<string, unknown>)[k] !== undefined), ...Object.keys(input.props ?? {})]);
  const typedTags = new Set(input.tags ?? []);
  return (plan.ok ? plan.changes : [])
    .filter((c) => (parentId === null && !into.keepParent) || c.field !== 'parent_id')
    .filter((c) => c.field === 'tags' || c.field === 'parent_id' || !typed.has(c.field))
    .filter((c) => c.field !== 'tags' || c.action !== 'remove' || !typedTags.has(c.value as string));
}


/**
 * Makes a new task with the values the view's `changes` give it ([DROP-01]), and [CMD-60] its repeat planned over them
 * (ADR 204 decision 9), in its one insert; `repeat`, the repeat it got as shown.
 */
export async function makeNewTaskTx(
  tx: Tx, ctx: CoreContext, schema: Schema, w: { input: NewTaskInput; changes: readonly Change[]; group?: EntryGroupValue | undefined },
): Promise<{ id: string; repeat?: string }> {
  const { values, repeat } = await planNewTask(ctx, schema, w);
  if (!repeat) return { id: await createTaskTx(tx, ctx, schema, values) };
  const planned = orRefuse(repeat);
  const moreColumns: MoreColumns = (_stored, groups) => typedRepeatColumns(groups, planned, ctx.clock);
  return { id: await createTaskTx(tx, ctx, schema, { ...values, moreColumns }), repeat: planned.phrase };
}

/** A new task's values after the view's `changes` ([DROP-01]), and [CMD-60] its typed repeat planned over them, or the refusal. */
export async function planNewTask(
  ctx: CoreContext, schema: Schema, w: { input: NewTaskInput; changes: readonly Change[]; group?: EntryGroupValue | undefined },
): Promise<{ values: NewTask; repeat?: Planned<PlannedRepeat> }> {
  const { repeat, ...typed } = w.input;
  const values = await newTaskValues(ctx, schema, typed, w);
  if (!repeat) return { values };
  return { values, repeat: await newTaskRepeat(ctx, { typed, values, repeat, passed: await passedDown(ctx, schema, values.parentId ?? null) }) };
}

/**
 * [DATA-31] What a child of `parentId` inherits, as stored now: its parent's values of the inherited fields
 * (`tasks_v`); nothing at the top level. The writers read it when they write; the planner has the schema's
 * `inheritedUnder`, the same rule (ADR 158).
 */
export async function passedDown(ctx: CoreContext, schema: Schema, parentId: string | null): Promise<Record<string, unknown>> {
  return (await passedDownAll(ctx, schema, [parentId])).get(parentId) ?? {};
}

/** `passedDown` of each of `parentIds`, read in one scoped `tasks_v` query per `IN_CHUNK` (B-99), by parent; none for the top level. */
async function passedDownAll(ctx: CoreContext, schema: Schema, parentIds: readonly (string | null)[]): Promise<Map<string | null, Record<string, unknown>>> {
  const ids = [...new Set(parentIds.filter((p): p is string => p !== null))];
  const out = new Map<string | null, Record<string, unknown>>();
  for (const parent of await decodedTasksOf(ctx, schema, ids)) {
    // A child of a task in or below a loop, or past MAX_DEPTH, inherits nothing ([TREE-08]): `inheritChain`'s cut (review F1 of e548a94).
    const inherits = inheritChain(parent.id, parent.ancestor_ids).length > 0;
    // R-431: an inherited date comes whole, its time, zone and instant with it, as `tasks_v` carries it down
    const columns = (f: string) => (isDateField(f) ? [f, ...Object.values(DATE_GROUPS[f])] : [f]);
    out.set(parent.id, inherits ? Object.fromEntries(inheritedFieldNames(schema).flatMap(columns).map((c) => [c, parent[c] ?? null])) : {});
  }
  return out;
}

/**
 * [CMD-42] [DATA-31] A new task's values: what was typed, then its view's rules (none outside a view), then [CMD-29] its
 * entry row's group's option (`group`, `withGroupOption`). A typed
 * multi-select option adds to what the task would show where it ends up, as an added option does on every
 * path (ADR 084, ADR 158); a cleared list keeps the tags typed.
 */
async function newTaskValues(
  ctx: CoreContext, schema: Schema, input: NewTask, { changes, group }: { changes: readonly Change[]; group?: EntryGroupValue | undefined },
): Promise<NewTask> {
  const parentId = parentAfter(changes, input.parentId ?? null);
  const isList = (key: string) => findPropertyByKey(schema, key, { flagged: false })?.type === 'multi_select';
  const typed = Object.entries(input.props ?? {});
  const adds = typed.filter(([k]) => isList(k)).flatMap(([field, v]) => (v as string[] | null ?? []).map((value): Change => ({ field, action: 'add', value })));
  const own: OwnValues = { tags: [...(input.tags ?? [])], props: Object.fromEntries(typed.filter(([k]) => !isList(k))) };
  const passed = await passedDown(ctx, schema, parentId);
  const next = afterRules({ own, parentId, shown: { id: '(new task)', status: 'open' } }, [...changes, ...adds], schema, passed);
  const flags = Object.fromEntries(FLAG_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const dates = Object.fromEntries(DATE_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  return {
    ...input, ...dates, ...flags, ...next.fields,
    ...(next.parent !== undefined ? { parentId: next.parent } : {}),
    tags: [...new Set([...(input.tags ?? []), ...next.own.tags])],
    props: withGroupOption(next.own.props, group, passed), // [CMD-29] the entry row's group, after the rules
  };
}

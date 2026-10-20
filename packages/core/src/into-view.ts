// A task into a view ([DROP-01]–[DROP-07], [DROP-10], [DROP-11], [CMD-10]): whether a view can take one, and
// the writers that make it match: a drop or "Move to…", and a task created there. Both write what `afterRules`
// makes of the rules, after the move a rule makes (ADR 158).
import { DATE_FIELDS, FLAG_FIELDS, compileFilter, type Change, type Filter, type PropId, type TaskRow } from '@cinnabar/filter';
import { CoreError, type CoreContext } from './context';
import { blankTaskRow, newTaskPlan, planViewRules } from './drop-rules';
import { sameJson } from './json';
import { ownValues, type OwnValues } from './own-values';
import { decodeTaskRow, getTask, withTasksView, type Schema } from './query';
import { afterRules, parentAfter } from './rule-changes';
import {
  addTagTx, completeTaskTx, createTaskTx, moveTaskTx, openSubtasksBelow, removeTagTx, reopenTaskTx, setFlagTx, setPropertyTx, updateTaskTx,
  type CompletionChoice, type NewTask, type SettledFlags, type SubtaskChoice, type TaskPatch,
} from './tasks';
import { MAX_DEPTH } from './tree';
import type { Tx } from './tx';
import { viewBranch } from './view-branch';
import { viewNeedsRepair, type View } from './views';

/** [DROP-07] Views whose rules can't place a task are not drop targets and are hidden from "Move to…". */
export function isDropTarget(ctx: CoreContext, schema: Schema, view: View): boolean {
  // [PROP-18] [VIEW-17] A view that needs repair (a deleted property, its task gone) is not a drop target:
  // checked, not caught (ADR 052), so a real error isn't mistaken for one.
  if (viewBranch(schema, view)?.state === 'gone' || viewNeedsRepair(schema, view)) return false;
  return newTaskPlan(schema, view, blankTaskRow(ctx)).ok;
}

/** Which of these tasks match a filter, in SQL: what is stored, not a row as loaded. */
export async function matchingIds(ctx: CoreContext, schema: Schema, filter: Filter, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const compiled = compileFilter(filter, schema.compile);
  const rows = (await ctx.storage.query({
    sql: `${withTasksView(ctx, schema)} SELECT id FROM tasks_v WHERE ${compiled.sql} AND id IN (${ids.map(() => '?').join(', ')})`,
    params: [...compiled.params, ...ids],
  })) as { id: string }[];
  return new Set(rows.map((r) => r.id));
}

/**
 * [DROP-01] Writes a view's rule changes to a task: what `afterRules` makes of its own values, written as the
 * difference from them through the task's own writers (R-56), as `editTaskInRow` writes a row edit. A move
 * writes the yes/no values the rules leave, once ([TREE-15], ADR 157, ADR 158); the rest is the difference
 * from what the move left.
 */
export async function applyChangesTx(tx: Tx, ctx: CoreContext, schema: Schema, input: { taskId: string; changes: readonly Change[]; subtasks?: SubtaskChoice | undefined }): Promise<void> {
  const { taskId, changes } = input;
  const row = await getTask(ctx, schema, taskId);
  if (!row) throw new CoreError('That task doesn’t exist.');
  const parentId = (row.parent_id as string | null | undefined) ?? null;
  const passed = await passedDown(ctx, schema, parentAfter(changes, parentId));
  const next = afterRules({ own: ownValues(row, schema), parentId, shown: row }, changes, schema, passed);
  // The rules decide the yes/no values they name; the move decides the rest when it writes, and says what it wrote,
  // so the values written after it are the difference from what is there by then ([TREE-15], ADR 157, ADR 158).
  const flags = ruledFlags(schema, changes);
  const written = next.parent === undefined ? null : await moveTaskTx(tx, ctx, taskId, { parent: next.parent, flags: flags.decided(next.own) }); // appended last ([INV-11])
  const was = flags.after(ownValues(row, schema), written);
  const { status, ...rest } = next.fields;
  await writeOwn(tx, ctx, schema, { taskId, was, now: flags.keep(next.own, was), fields: rest });
  await writeStatus(tx, ctx, row, { status, subtasks: input.subtasks });
}

/**
 * Writes a task's own values where `now` differs from `was`, each through its own writer, and the other fields
 * the rules set ([INV-25], [INV-26]: a cleared value inherits again; one writer of a flag, R-50).
 */
async function writeOwn(tx: Tx, ctx: CoreContext, schema: Schema, w: { taskId: string; was: OwnValues; now: OwnValues; fields: Record<string, string | null> }): Promise<void> {
  const { taskId } = w;
  const was = w.was as OwnValues & Record<string, unknown>;
  const now = w.now as OwnValues & Record<string, unknown>;
  for (const f of FLAG_FIELDS) if (was[f] !== now[f]) await setFlagTx(tx, ctx, taskId, f, (now[f] as boolean | undefined) ?? null);
  const dates = Object.fromEntries(DATE_FIELDS.filter((f) => was[f] !== now[f]).map((f) => [f, (now[f] as string | undefined) ?? null]));
  const fields = { ...dates, ...w.fields } as TaskPatch;
  if (Object.keys(fields).length) await updateTaskTx(tx, ctx, taskId, fields);
  for (const t of now.tags) if (!was.tags.includes(t)) await addTagTx(tx, ctx, taskId, t);
  for (const t of was.tags) if (!now.tags.includes(t)) await removeTagTx(tx, ctx, taskId, t);
  for (const [key, value] of Object.entries(now.props)) {
    if (!sameJson(value ?? null, was.props[key] ?? null)) await setPropertyTx(tx, ctx, schema, taskId, key, value);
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

/** [TREE-11] [CMD-26] A rule that completes or reopens goes through the completion writers (ADR 131). */
async function writeStatus(tx: Tx, ctx: CoreContext, row: TaskRow, { status, subtasks }: { status: string | null | undefined; subtasks: SubtaskChoice | undefined }): Promise<void> {
  if (status === 'done' && row.status !== 'done') await completeTaskTx(tx, ctx, row.id, { subtasks: subtasks ?? 'only-this' });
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
  const rows = await ctx.storage.query({
    sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE id IN (${taskIds.map(() => '?').join(', ') || 'NULL'})`,
    params: [...taskIds],
  });
  const byId = new Map(rows.map((r) => [r.id as string, decodeTaskRow(r, schema)]));
  const plans = taskIds.map((taskId) => {
    const row = byId.get(taskId);
    return { taskId, row, plan: row ? planViewRules(schema, view, row, matching.has(taskId)) : undefined };
  });
  const choice = input.subtasks === undefined ? await completionChoice(ctx, plans, taskIds) : undefined;
  if (choice) return { needsChoice: choice };
  const results: ViewApplyResult[] = [];
  for (const { taskId, row, plan } of plans) {
    if (!row || !plan) results.push({ taskId, outcome: 'failed', changes: [], message: 'That task doesn’t exist.' });
    else if (!plan.ok) results.push({ taskId, outcome: 'failed', changes: [], message: plan.reason });
    else if (plan.alreadyMatches) results.push({ taskId, outcome: 'already', changes: [], message: `Already in ${view.name}` });
    else {
      await applyChangesTx(tx, ctx, schema, { taskId, changes: plan.changes, subtasks: input.subtasks });
      results.push({ taskId, outcome: 'changed', changes: plan.changes });
    }
  }
  return results;
}

/**
 * [TREE-11] The choice a drop must ask for: the open tasks its rules complete that have open subtasks below them,
 * not themselves among the dropped tasks (ADR 131); none when nothing needs asking.
 */
async function completionChoice(
  ctx: CoreContext, plans: readonly { taskId: string; row: TaskRow | undefined; plan: ReturnType<typeof planViewRules> | undefined }[], taskIds: readonly string[],
): Promise<CompletionChoice | undefined> {
  const completes = (p: (typeof plans)[number]) => p.row?.status === 'open' && p.plan?.ok === true && !p.plan.alreadyMatches
    && p.plan.changes.some((c) => c.field === 'status' && c.action === 'set' && c.value === 'done');
  const completing = plans.filter(completes);
  if (!completing.length) return undefined;
  const below = await openSubtasksBelow(ctx, completing.map((c) => c.taskId), taskIds);
  return below.length ? { tasks: completing.map((c) => ({ id: c.taskId, title: String(c.row?.title) })), openSubtasks: below } : undefined;
}

/**
 * Creates a task in a view: the view's add rules fill in its fields ([DROP-01], [CMD-10]). A new
 * subtask keeps the parent it was created under ([CMD-19]).
 */
export async function createTaskInViewTx(
  tx: Tx, ctx: CoreContext, schema: Schema, into: { view: View; task: NewTask; keepParent?: boolean },
): Promise<{ id: string; changes: Change[] }> {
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
  const changes = (plan.ok ? plan.changes : [])
    .filter((c) => (parentId === null && !into.keepParent) || c.field !== 'parent_id')
    .filter((c) => c.field === 'tags' || c.field === 'parent_id' || !typed.has(c.field))
    .filter((c) => c.field !== 'tags' || c.action !== 'remove' || !typedTags.has(c.value as string));
  const id = await createTaskTx(tx, ctx, schema, await newTaskValues(ctx, schema, input, changes));
  return { id, changes };
}

/**
 * [DATA-31] What a child of `parentId` inherits, as stored now: its parent's values of the inherited fields
 * (`tasks_v`); nothing at the top level. The writers read it when they write; the planner has the schema's
 * `inheritedUnder`, the same rule (ADR 158).
 */
async function passedDown(ctx: CoreContext, schema: Schema, parentId: string | null): Promise<Record<string, unknown>> {
  if (parentId === null) return {};
  const [row] = await ctx.storage.query({ sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE id = ?`, params: [parentId] });
  if (!row) return {};
  const parent = decodeTaskRow(row, schema);
  // A child of a task in or below a loop, or past MAX_DEPTH, inherits nothing ([TREE-08]), as `inheritedUnder` says.
  if (parent.ancestor_ids === undefined || parent.ancestor_ids.length >= MAX_DEPTH) return {};
  const fields = [...schema.inherited, ...schema.properties.filter((p) => p.inherited).map((p) => p.key)];
  return Object.fromEntries(fields.map((f) => [f, parent[f] ?? null]));
}

/**
 * [CMD-42] [DATA-31] A new task's values: what was typed, then its view's rules (none outside a view). A typed
 * multi-select option adds to what the task would show where it ends up, as an added option does on every
 * path (ADR 084, ADR 158); a cleared list keeps the tags typed.
 */
export async function newTaskValues(ctx: CoreContext, schema: Schema, input: NewTask, changes: readonly Change[]): Promise<NewTask> {
  const parentId = parentAfter(changes, input.parentId ?? null);
  const isList = (key: string) => schema.properties.some((p) => p.key === key && p.type === 'multi_select');
  const typed = Object.entries(input.props ?? {});
  const adds = typed.filter(([k]) => isList(k)).flatMap(([field, v]) => (v as string[] | null ?? []).map((value): Change => ({ field, action: 'add', value })));
  const own: OwnValues = { tags: [...(input.tags ?? [])], props: Object.fromEntries(typed.filter(([k]) => !isList(k))) };
  const next = afterRules({ own, parentId, shown: { id: '(new task)', status: 'open' } }, [...changes, ...adds], schema, await passedDown(ctx, schema, parentId));
  const flags = Object.fromEntries(FLAG_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const dates = Object.fromEntries(DATE_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  return {
    ...input, ...dates, ...flags, ...next.fields,
    ...(next.parent !== undefined ? { parentId: next.parent } : {}),
    tags: [...new Set([...(input.tags ?? []), ...next.own.tags])],
    props: next.own.props,
  };
}

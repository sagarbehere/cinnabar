// Views, built-in seeds, and drop/add rules (docs/spec/views.md).
import {
  compileFilter, DATE_FIELDS, findField, FLAG_FIELDS, hasRawSql, MATCH_ALL,
  parseFilter, validateFilter, type Change, type Filter, type TaskRow,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { builtinViewId } from './ids';
import { notDeleted, revived } from './lifecycle';
import { blankTaskRow, dropPreview, newTaskPlan, planViewRules, ruleProblems, type DropRule } from './drop-rules';
import { decodeTaskRow, getTask, parsedJson, withTasksView, type Schema } from './query';
import { inheritedLists, ownValues, type OwnValues } from './own-values';
import { afterRules } from './rule-changes';
import { sameJson } from './json';
import {
  addTagTx, completeTaskTx, createTaskTx, moveTaskTx, openDescendantIds, removeTagTx, reopenTaskTx, setFlagTx, setPropertyTx, updateTaskTx,
  type CompletionChoice, type NewTask, type SubtaskChoice, type TaskPatch,
} from './tasks';
import { groupingOf, groupingProblems, type GroupBy, type StoredGroupBy } from './grouping';
import { appendKey, lastReadableKey, seedKeys } from './ordering';
import { sortingOf, sortProblems, type StoredSort, type ViewSort } from './sorting';
import type { Tx } from './tx';
import { chipsModeOf, type ChipsMode } from './view-chips';
import { settingsFields, viewFields } from './view-fields';
import { branchesOf, branchStatusText, viewBranch } from './view-branch';

type Layout = 'list' | 'board' | 'calendar';

export interface View {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  filter: Filter;
  layout: Layout;
  layout_opts: Record<string, unknown>;
  /** [VIEW-11] As stored: read it through `sortingOf` (R-72). */
  sort: StoredSort;
  group_by: StoredGroupBy;
  hierarchy_mode: 'context' | 'flat';
  /** [PROP-14] The default chips or the ones chosen for this view (`chip_props`); read by `viewChips`. */
  chips: ChipsMode;
  chip_props: string[];
  drop_rules: DropRule[];
  pinned: boolean;
  sidebar_group_id: string | null;
  order_key: string;
  is_builtin: boolean;
  /** [PROP-12] The stored JSON columns this version couldn't read, each read as its default (ADR 124 decision 6). */
  unreadable?: readonly ViewJsonColumn[];
}

/** A view's JSON columns, with the words a problem names each by. */
const VIEW_JSON_WORDS = { filter: 'filter', layout_opts: 'layout options', sort: 'sort', group_by: 'grouping', chip_props: 'chips', drop_rules: 'drop rules' } as const;
type ViewJsonColumn = keyof typeof VIEW_JSON_WORDS;

// ---------------------------------------------------------------------------
// Built-in views ([VIEW-01], [VIEW-08]). Defined only through the filter language.

export interface Seed {
  key: string;
  name: string;
  icon: string;
  filter: string;
  sort: ViewSort;
  group_by: GroupBy;
  drop_rules: DropRule[];
}

/** [VIEW-08] The Inbox: newest captures first; subtasks keep the order they were written in. */
const INBOX_SORT: ViewSort = { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }], subtasks: false };
const byDoDate: ViewSort = { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] };

export const BUILTIN_VIEWS: readonly Seed[] = [
  // ADR 019, ADR 020: Inbox, Anytime and Someday are plain filters on inherited fields; Today
  // includes what's due or has a deadline today.
  { key: 'inbox', name: 'Inbox', icon: 'inbox', filter: 'open & inbox & no do & no tags & !someday', sort: INBOX_SORT, group_by: null, drop_rules: [] },
  {
    key: 'today', name: 'Today', icon: 'star', filter: 'open & (do <= today | due <= today | deadline <= today)', sort: { kind: 'manual' }, group_by: { by: 'root' },
    drop_rules: [{ field: 'do_date', action: 'set', value: { rel: 'today' } }],
  },
  {
    key: 'upcoming', name: 'Upcoming', icon: 'calendar', filter: 'open & do > today', sort: byDoDate, group_by: { by: 'field', field: 'do_date' },
    drop_rules: [{ field: 'do_date', action: 'set', value: { rel: 'tomorrow' } }],
  },
  { key: 'anytime', name: 'Anytime', icon: 'layers', filter: 'open & no do & !someday', sort: { kind: 'manual' }, group_by: { by: 'root' }, drop_rules: [] },
  {
    key: 'someday', name: 'Someday', icon: 'archive', filter: 'open & someday', sort: { kind: 'manual' }, group_by: { by: 'root' },
    drop_rules: [{ field: 'do_date', action: 'clear' }],
  },
  {
    key: 'logbook', name: 'Logbook', icon: 'check', filter: 'done', sort: { kind: 'fields', fields: [{ field: 'completed_at', dir: 'desc' }] },
    group_by: null, drop_rules: [{ field: 'status', action: 'set', value: 'done' }],
  },  // [VIEW-15] Every task is always somewhere visible. New tasks created here go to the Inbox ([DROP-12]).
  {
    key: 'all', name: 'All tasks', icon: 'list', filter: '', sort: { kind: 'manual' }, group_by: { by: 'root' },
    drop_rules: [{ field: 'inbox', action: 'set', value: true }],
  },

];

export function seedFilter(seed: Pick<Seed, 'key' | 'filter'>): Filter {
  const r = parseFilter(seed.filter, { properties: [] });
  if (!r.ok) throw new Error(`built-in view ${seed.key}: ${r.error.message}`);
  return r.filter;
}

/**
 * A new view's settings before the person chooses any ([VIEW-05]–[VIEW-07], [PROP-14]): one copy for the
 * built-in seed, the write of a view input (`operations/views.ts`) and the view editor's new draft (R-68).
 */
export const NEW_VIEW = {
  filter: { all: [] } as Filter, sort: { kind: 'manual' } as ViewSort, group_by: null as GroupBy, hierarchy_mode: 'context' as const,
  chips: 'default' as ChipsMode, chip_props: [] as string[], drop_rules: [] as DropRule[], layout: 'list' as Layout,
  layout_opts: {} as Record<string, unknown>, pinned: true,
} as const;

/** [ADR 126] What an edit of a view sends: only the fields it changed. */
export type ViewPatch = Partial<ViewInput>;

/** A stored view as the input that would store it again: what an edit's patch is laid over (ADR 126). */
export const viewInputOf = (v: View): ViewInput => ({
  name: v.name, filter: v.filter, icon: v.icon, sort: sortingOf(v), group_by: groupingOf(v), hierarchy_mode: v.hierarchy_mode, chips: v.chips, chip_props: [...v.chip_props],
  drop_rules: v.drop_rules as DropRule[], layout: v.layout, layout_opts: v.layout_opts, sidebar_group_id: v.sidebar_group_id, pinned: v.pinned,
});

/** The seed values for filter, display settings and drop rules ([VIEW-03]). */
export function seedSettings(seed: Seed): Row {
  return {
    filter: JSON.stringify(seedFilter(seed)),
    layout: NEW_VIEW.layout,
    layout_opts: JSON.stringify(NEW_VIEW.layout_opts),
    sort: JSON.stringify(seed.sort),
    group_by: JSON.stringify(seed.group_by),
    hierarchy_mode: NEW_VIEW.hierarchy_mode,
    chips: NEW_VIEW.chips, // [PROP-14] ADR 100
    chip_props: JSON.stringify(NEW_VIEW.chip_props),
    drop_rules: JSON.stringify(seed.drop_rules),
  };
}

/** [VIEW-02] A built-in view's row as the app first makes it (`keys` from `seedKeys`, the same on every device). */
export function builtinViewRow(seed: Seed, i: number, keys: readonly string[]): Row {
  return {
    name: seed.name, icon: seed.icon, color: null, ...seedSettings(seed), pinned: 1, sidebar_group_id: null,
    order_key: keys[i] as string, is_builtin: 1, ...revived('view'),
  };
}

/**
 * [VIEW-02] Writes the built-in views into a new account, once: when this device creates the account
 * (ADR 083), never when one is opened or restored, so a device that hasn't synced yet can't write
 * over the account's own edits and deletions. Ids come from the view key, so they are permanent.
 */
export async function seedNewAccount(ctx: CoreContext): Promise<void> {
  const keys = seedKeys(BUILTIN_VIEWS.length);
  await ctx.storage.mutate(BUILTIN_VIEWS.map((seed, i) => ({
    type: 'upsert' as const, table: 'view' as const, id: builtinViewId(ctx, seed.key), values: builtinViewRow(seed, i, keys),
  })));
}

function decodeView(r: Row): View {
  const unreadable: ViewJsonColumn[] = [];
  /** ADR 124 decision 6: a column that isn't JSON reads as its default, and the view needs repair. */
  const json = <T>(column: ViewJsonColumn, fallback: T): T => {
    const raw = r[column];
    if (typeof raw !== 'string' || raw === '') return fallback;
    const read = parsedJson(raw);
    if (read) return read.value as T;
    unreadable.push(column);
    return fallback;
  };
  const view: View = {
    id: r.id as string,
    name: r.name as string,
    icon: (r.icon as string | null) ?? null,
    color: (r.color as string | null) ?? null,
    filter: json<Filter>('filter', MATCH_ALL),
    layout: (r.layout as Layout | null) ?? NEW_VIEW.layout, // a column a write always sets: missing only in a row older than it
    layout_opts: json<Record<string, unknown>>('layout_opts', NEW_VIEW.layout_opts),
    sort: json<StoredSort>('sort', NEW_VIEW.sort),
    group_by: json<StoredGroupBy>('group_by', NEW_VIEW.group_by),
    hierarchy_mode: r.hierarchy_mode === 'flat' ? 'flat' : NEW_VIEW.hierarchy_mode,
    chips: chipsModeOf(r.chips),
    chip_props: json<string[]>('chip_props', [...NEW_VIEW.chip_props]),
    drop_rules: json<DropRule[]>('drop_rules', [...NEW_VIEW.drop_rules]),
    pinned: r.pinned === 1,
    sidebar_group_id: (r.sidebar_group_id as string | null) ?? null,
    order_key: r.order_key as string,
    is_builtin: r.is_builtin === 1,
  };
  return unreadable.length ? { ...view, unreadable } : view;
}

export async function loadViews(ctx: CoreContext): Promise<View[]> {
  const rows = await ctx.storage.query({ sql: `SELECT * FROM view WHERE ${notDeleted()} ORDER BY order_key, id`, params: [] });
  return rows.map(decodeView);
}

export async function getView(ctx: CoreContext, id: string): Promise<View> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM view WHERE id = ? AND ${notDeleted()}`, params: [id] });
  if (!row) throw new CoreError('That view doesn’t exist.');
  return decodeView(row);
}

/** [VIEW-06] Checks layout options against the layout. Returns a problem, or null. */
export function layoutProblem(layout: string, opts: Record<string, unknown>): string | null {
  switch (layout) {
    case 'list':
      return null;
    case 'board':
      return typeof opts.column_prop === 'string' && opts.column_prop ? null : 'A board needs a column property (column_prop).';
    case 'calendar':
      return typeof opts.date_field === 'string' && opts.date_field ? null : 'A calendar needs a date field (date_field).';
    default:
      return `Unknown layout "${layout}".`;
  }
}

// ---------------------------------------------------------------------------
// Drop and add rules ([DROP-01]–[DROP-07], [DROP-10], [DROP-11])

/** A new subtask's inherited values: its parent's effective values of inherited fields ([DATA-31]). */
async function inheritedFrom(ctx: CoreContext, schema: Schema, parentId: string): Promise<Record<string, unknown>> {
  const [row] = await ctx.storage.query({ sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE id = ?`, params: [parentId] });
  if (!row) return {};
  const parent = decodeTaskRow(row, schema);
  const fields = [...schema.inherited, ...schema.properties.filter((p) => p.inherited).map((p) => p.key)];
  return Object.fromEntries(fields.map((f) => [f, parent[f] ?? null]));
}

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
 * difference from them through the task's own writers (R-56), as `editTaskInRow` writes a row edit.
 */
export async function applyChangesTx(tx: Tx, ctx: CoreContext, schema: Schema, input: { taskId: string; changes: readonly Change[]; subtasks?: SubtaskChoice | undefined }): Promise<void> {
  const { taskId, changes } = input;
  const row = await getTask(ctx, schema, taskId);
  if (!row) throw new CoreError('That task doesn’t exist.');
  const own = ownValues(row, schema);
  const next = afterRules(own, inheritedLists(row, schema), changes, schema);
  if (next.parent !== undefined) await moveTaskTx(tx, ctx, taskId, next.parent); // appended last ([INV-11])
  const was = own as OwnValues & Record<string, unknown>;
  const now = next.own as OwnValues & Record<string, unknown>;
  // [INV-25], [INV-26] the task's own value; cleared, it inherits again. One writer of a flag (R-50).
  for (const f of FLAG_FIELDS) if (was[f] !== now[f]) await setFlagTx(tx, ctx, taskId, f, (now[f] as boolean | undefined) ?? null);
  const dates = Object.fromEntries(DATE_FIELDS.filter((f) => was[f] !== now[f]).map((f) => [f, (now[f] as string | undefined) ?? null]));
  const { status, ...rest } = next.fields;
  const fields = { ...dates, ...rest } as TaskPatch;
  if (Object.keys(fields).length) await updateTaskTx(tx, ctx, taskId, fields);
  await writeStatus(tx, ctx, row, status, input.subtasks);
  for (const t of next.own.tags) if (!own.tags.includes(t)) await addTagTx(tx, ctx, taskId, t);
  for (const t of own.tags) if (!next.own.tags.includes(t)) await removeTagTx(tx, ctx, taskId, t);
  for (const [key, value] of Object.entries(next.own.props)) {
    if (!sameJson(value ?? null, own.props[key] ?? null)) await setPropertyTx(tx, ctx, schema, taskId, key, value);
  }
}

/** [TREE-11] [CMD-26] A rule that completes or reopens goes through the completion writers (ADR 131). */
async function writeStatus(tx: Tx, ctx: CoreContext, row: TaskRow, status: string | null | undefined, subtasks: SubtaskChoice | undefined): Promise<void> {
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
  const chosen = new Set(taskIds);
  const below = [...new Set((await Promise.all(completing.map((c) => openDescendantIds(ctx, c.taskId)))).flat())].filter((id) => !chosen.has(id));
  return below.length ? { tasks: completing.map((c) => ({ id: c.taskId, title: String(c.row?.title) })), openSubtasks: below } : undefined;
}

/**
 * Creates a task in a view: the view's add rules fill in its fields ([DROP-01], [CMD-10]). A new
 * subtask keeps the parent it was created under ([CMD-19]).
 */
export async function createTaskInViewTx(
  tx: Tx, ctx: CoreContext, schema: Schema, view: View, input: NewTask, opts: { keepParent?: boolean } = {},
): Promise<{ id: string; changes: Change[] }> {
  const parentId = input.parentId ?? null;
  const blank: TaskRow = {
    ...blankTaskRow(ctx, parentId), title: input.title,
    ancestor_ids: parentId ? [parentId, ...(schema.invert.ancestorIdsOf(parentId) ?? [])] : [],
    ...(parentId ? await inheritedFrom(ctx, schema, parentId) : {}),
  };
  const plan = newTaskPlan(schema, view, blank); // [DROP-12] explicit rules even when it already matches
  // A subtask, or a task created below another ([CMD-22]), keeps the parent it was created under.
  // [CMD-42] Fields the input sets (typed in quick entry) win over the view's rules; its tags stay.
  const typed = new Set<string>([...Object.keys(input).filter((k) => (input as unknown as Record<string, unknown>)[k] !== undefined), ...Object.keys(input.props ?? {})]);
  const typedTags = new Set(input.tags ?? []);
  const changes = (plan.ok ? plan.changes : [])
    .filter((c) => (parentId === null && !opts.keepParent) || c.field !== 'parent_id')
    .filter((c) => c.field === 'tags' || c.field === 'parent_id' || !typed.has(c.field))
    .filter((c) => c.field !== 'tags' || c.action !== 'remove' || !typedTags.has(c.value as string));
  // [CMD-42] What the input typed is the task's own values to start from; an added option adds to what the new
  // task would show, its typed value else what it inherits (ADR 084); a cleared list keeps the tags typed.
  const typedOwn: OwnValues = { tags: [...(input.tags ?? [])], props: { ...(input.props ?? {}) } };
  const next = afterRules(typedOwn, inheritedLists(blank, schema), changes, schema);
  const flags = Object.fromEntries(FLAG_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const dates = Object.fromEntries(DATE_FIELDS.flatMap((f) => (next.own[f] === undefined ? [] : [[f, next.own[f]]])));
  const task: NewTask = {
    ...input, ...dates, ...flags, ...next.fields,
    ...(next.parent !== undefined ? { parentId: next.parent } : {}),
    tags: [...new Set([...typedTags, ...next.own.tags])],
    props: next.own.props,
  };
  const id = await createTaskTx(tx, ctx, schema, task);
  return { id, changes };
}

// ---------------------------------------------------------------------------
// Creating and editing views ([VIEW-05]–[VIEW-07], [PROP-12]–[PROP-14], [DROP-08])

export interface ViewInput {
  name: string;
  filter: Filter;
  icon?: string | null;
  sort?: ViewSort;
  group_by?: GroupBy;
  hierarchy_mode?: 'context' | 'flat';
  chips?: ChipsMode;
  chip_props?: string[];
  drop_rules?: DropRule[];
  layout?: Layout;
  layout_opts?: Record<string, unknown>;
  sidebar_group_id?: string | null;
  pinned?: boolean;
}

/** A view's fields that point at nothing: a deleted property, say ([PROP-12]). */
export function viewProblems(schema: Schema, view: Pick<View, 'filter' | 'sort' | 'group_by' | 'chips' | 'chip_props' | 'drop_rules' | 'unreadable'>): string[] {
  const known = (field: string) => findField(schema.filter, field) !== undefined;
  const problems = (view.unreadable ?? []).map((c) => `Its ${VIEW_JSON_WORDS[c]} isn’t readable.`); // ADR 124 decision 6
  problems.push(...validateFilter(view.filter, schema.filter).map((i) => i.message));
  for (const r of settingsFields(view)) if (!known(r)) problems.push(`Unknown field "${r}".`);
  // [PROP-22] A key the app now reserves: say which, so the fix (a rename) is clear.
  for (const f of new Set(viewFields(view))) if (schema.flagged.some((p) => p.key === f)) problems.push(`Uses “${f}”, a key the app now reserves: rename it in Settings → Properties.`);
  problems.push(...sortProblems(view), ...groupingProblems(view), ...ruleProblems(schema.filter, view.drop_rules)); // [VIEW-11] [VIEW-18] [DROP-06]
  const branch = viewBranch(schema, view);
  if (branch?.state === 'gone') problems.push(`${branchStatusText({ state: branch.state, title: branch.title })}.`); // [VIEW-17]
  return [...new Set(problems)];
}

/**
 * [PROP-12] [VIEW-11] [VIEW-18] What saving a view writes besides the person's changes, so a stored setting this
 * version reads otherwise is written as read: a sort or grouping it can't use, a JSON column it can't parse (ADR 124).
 * The editor's Save lays the changes over it, so a view that needs repair for one of these is repaired by any save.
 */
export function viewRepairPatch(v: View): ViewPatch {
  const unreadable = new Set(v.unreadable ?? []);
  return {
    ...(unreadable.has('filter') ? { filter: v.filter } : {}),
    ...(unreadable.has('layout_opts') ? { layout_opts: v.layout_opts } : {}),
    ...(unreadable.has('sort') || sortProblems(v).length ? { sort: sortingOf(v) } : {}),
    ...(unreadable.has('group_by') || groupingProblems(v).length ? { group_by: groupingOf(v) } : {}),
    ...(unreadable.has('chip_props') ? { chip_props: [...v.chip_props] } : {}),
    ...(unreadable.has('drop_rules') ? { drop_rules: [...v.drop_rules] } : {}),
  };
}

/** [PROP-12] Views that refer to something that no longer exists are flagged, not changed. */
export const viewNeedsRepair = (schema: Schema, view: View) => viewProblems(schema, view).length > 0;

/** The order key of a new view `id`: after every other (ADR 081). */
export async function nextViewOrder(ctx: CoreContext, id: string): Promise<string> {
  const rows = await ctx.storage.query<{ k: string | null }>({ sql: `SELECT order_key AS k FROM view WHERE ${notDeleted()} ORDER BY order_key`, params: [] });
  return appendKey(lastReadableKey(rows.map((r) => r.k)), id); // Q44: after the last key that reads
}

/** The order key of a new sidebar group `id`: after every other (ADR 081). */
export const nextSidebarGroupOrder = async (ctx: CoreContext, id: string): Promise<string> =>
  appendKey(lastReadableKey((await loadSidebarGroups(ctx)).map((g) => g.order_key)), id); // Q44

export type SidebarGroupRow = { id: string; name: string; order_key: string } & Record<string, string>;

export async function loadSidebarGroups(ctx: CoreContext): Promise<SidebarGroupRow[]> {
  return ctx.storage.query<SidebarGroupRow>({ sql: `SELECT id, name, order_key FROM sidebar_group WHERE ${notDeleted()} ORDER BY order_key, id`, params: [] });
}

/**
 * [DROP-08] The editor's check: the effective rules must make a blank task, and each sample task,
 * match the filter. Returns one problem per failing task (empty when the rules work).
 */
export function dropRuleProblems(ctx: CoreContext, schema: Schema, view: View, samples: readonly TaskRow[]): string[] {
  if (hasRawSql(view.filter)) return [];
  // A branch's own task, and the tasks above it, can't move into the branch: the tree keeps them
  // out, whatever the rules say.
  const outside = new Set(branchesOf(view.filter).flatMap((id) => [id, ...(schema.invert.ancestorIdsOf(id) ?? [])]));
  const problems: string[] = [];
  for (const row of [blankTaskRow(ctx), ...samples.filter((r) => !outside.has(r.id))]) {
    const plan = dropPreview(schema, view, row);
    if (!plan.ok) {
      problems.push(`${row.title ? `“${String(row.title)}”` : 'A new task'}: ${plan.reason}`);
      if (row.title === '') break; // no rules at all: one message is enough
    }
  }
  return problems;
}

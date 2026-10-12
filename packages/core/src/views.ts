// Views, built-in seeds, and drop/add rules (docs/spec/views.md).
import {
  compileFilter, findField, hasRawSql, isFlagField, isAll, isAny, isNot, isMultiValue, isUnder, MATCH_ALL,
  parseFilter, validateFilter, type Change, type Filter, type TaskRow,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { builtinViewId } from './ids';
import { notDeleted } from './lifecycle';
import { blankTaskRow, dropPreview, newTaskPlan, planViewRules, ruleProblems, type DropRule } from './drop-rules';
import { decodeJson, decodeTaskRow, withTasksView, type Schema, type TaskState } from './query';
import {
  addTagTx, createTaskTx, moveTaskTx, removeTagTx, setFlagTx, setPropertyTx, setTagsTx, updateTaskTx, type NewTask, type TaskField,
} from './tasks';
import { groupingProblems, type GroupBy, type StoredGroupBy } from './grouping';
import { appendKey, seedKeys } from './ordering';
import type { Tx } from './tx';
import { settingsFields, viewFields } from './view-fields';
import { knownOptions } from './values';

/** [VIEW-11] `subtasks: false` ("Sort subtasks too" off): the fields order only top-level tasks. */
export type ViewSort = { kind: 'manual' } | { kind: 'fields'; fields: { field: string; dir: 'asc' | 'desc' }[]; subtasks?: boolean };
export type Layout = 'list' | 'board' | 'calendar';

export interface View {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  filter: Filter;
  layout: Layout;
  layout_opts: Record<string, unknown>;
  sort: ViewSort;
  group_by: StoredGroupBy;
  hierarchy_mode: 'context' | 'flat';
  chip_props: string[];
  drop_rules: DropRule[];
  pinned: boolean;
  sidebar_group_id: string | null;
  order_key: string;
  is_builtin: boolean;
}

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
export const INBOX_SORT: ViewSort = { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }], subtasks: false };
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

/** The seed values for filter, display settings and drop rules ([VIEW-03]). */
export function seedSettings(seed: Seed): Row {
  return {
    filter: JSON.stringify(seedFilter(seed)),
    layout: 'list',
    layout_opts: JSON.stringify({}),
    sort: JSON.stringify(seed.sort),
    group_by: JSON.stringify(seed.group_by),
    hierarchy_mode: 'context',
    chip_props: JSON.stringify([]),
    drop_rules: JSON.stringify(seed.drop_rules),
  };
}

/** [VIEW-02] A built-in view's row as the app first makes it (`keys` from `seedKeys`, the same on every device). */
export function builtinViewRow(seed: Seed, i: number, keys: readonly string[]): Row {
  return {
    name: seed.name, icon: seed.icon, color: null, ...seedSettings(seed), pinned: 1, sidebar_group_id: null,
    order_key: keys[i] as string, is_builtin: 1, isDeleted: 0,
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

export function decodeView(r: Row): View {
  return {
    id: r.id as string,
    name: r.name as string,
    icon: (r.icon as string | null) ?? null,
    color: (r.color as string | null) ?? null,
    filter: decodeJson<Filter>(r.filter, MATCH_ALL),
    layout: (r.layout as Layout | null) ?? 'list',
    layout_opts: decodeJson<Record<string, unknown>>(r.layout_opts, {}),
    sort: decodeJson<ViewSort>(r.sort, { kind: 'manual' }),
    group_by: decodeJson<StoredGroupBy>(r.group_by, null),
    hierarchy_mode: r.hierarchy_mode === 'flat' ? 'flat' : 'context',
    chip_props: decodeJson<string[]>(r.chip_props, []),
    drop_rules: decodeJson<DropRule[]>(r.drop_rules, []),
    pinned: r.pinned === 1,
    sidebar_group_id: (r.sidebar_group_id as string | null) ?? null,
    order_key: r.order_key as string,
    is_builtin: r.is_builtin === 1,
  };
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

/** [VIEW-02] The keys of built-in views the app shipped once and no longer does (This week, ADR 031). Never remove one. */
export const RETIRED_BUILTINS: readonly string[] = ['this_week'];

/**
 * [VIEW-02] A built-in view the app lists as retired becomes an ordinary view of yours: nothing is
 * deleted behind your back. A built-in this version doesn't know is left alone: a newer version made
 * it (ADR 083). Runs in `maintenance()` (also after an import or a sync). Returns how many.
 */
export async function retireOldBuiltinViews(ctx: CoreContext): Promise<number> {
  const ids = RETIRED_BUILTINS.map((key) => builtinViewId(ctx, key));
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM view WHERE is_builtin = 1 AND ${notDeleted()} AND id IN (${ids.map(() => '?').join(', ')})`,
    params: ids,
  });
  if (rows.length) await ctx.storage.mutate(rows.map(({ id }) => ({ type: 'update' as const, table: 'view' as const, id, values: { is_builtin: 0 } })));
  return rows.length;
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

/** Writes inverter/rule changes to a task. */
export async function applyChangesTx(tx: Tx, ctx: CoreContext, schema: Schema, taskId: string, changes: readonly Change[]): Promise<void> {
  for (const c of changes) {
    if (c.field === 'parent_id') {
      await moveTaskTx(tx, ctx, taskId, c.action === 'set' ? (c.value as string) : null); // appended last ([INV-11])
      continue;
    }
    if (isFlagField(c.field)) {
      // [INV-25], [INV-26] the task's own value; clear inherits again. One writer of a flag (R-50).
      await setFlagTx(tx, ctx, taskId, c.field, c.action === 'clear' ? null : c.action === 'set' && c.value === true);
      continue;
    }
    if (c.field === 'tags') {
      if (c.action === 'add') await addTagTx(tx, ctx, taskId, c.value);
      else if (c.action === 'remove') await removeTagTx(tx, ctx, taskId, c.value);
      else if (c.action === 'clear') await setTagsTx(tx, ctx, taskId, []);
      continue;
    }
    const property = schema.properties.find((p) => p.key === c.field);
    if (property) {
      const field = findField(schema.filter, c.field);
      if (field && isMultiValue(field.type) && (c.action === 'add' || c.action === 'remove')) {
        const [row] = await ctx.storage.query({
          sql: `${withTasksView(ctx, schema)} SELECT "${property.key}" AS v FROM tasks_v WHERE id = ?`,
          params: [taskId],
        });
        const current = knownOptions(property, decodeJson<string[]>(row?.v, [])); // [DATA-12] an unknown option is replaced (ADR 087)
        const next = c.action === 'add' ? [...new Set([...current, c.value])] : current.filter((v) => v !== c.value);
        await setPropertyTx(tx, ctx, schema, taskId, property.key, next);
      } else {
        await setPropertyTx(tx, ctx, schema, taskId, property.key, c.action === 'set' ? c.value : null);
      }
      continue;
    }
    await updateTaskTx(tx, ctx, taskId, { [c.field as TaskField]: c.action === 'set' ? String(c.value) : null });
  }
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
export async function applyViewToTasksTx(tx: Tx, ctx: CoreContext, schema: Schema, view: View, taskIds: readonly string[]): Promise<ViewApplyResult[]> {
  const matching = await matchingIds(ctx, schema, view.filter, taskIds);
  const compiled = compileFilter(MATCH_ALL, schema.compile);
  const rows = await ctx.storage.query({
    sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE ${compiled.sql} AND id IN (${taskIds.map(() => '?').join(', ') || 'NULL'})`,
    params: [...compiled.params, ...taskIds],
  });
  const byId = new Map(rows.map((r) => [r.id as string, decodeTaskRow(r, schema)]));
  const results: ViewApplyResult[] = [];
  for (const taskId of taskIds) {
    const row = byId.get(taskId);
    if (!row) {
      results.push({ taskId, outcome: 'failed', changes: [], message: 'That task doesn’t exist.' });
      continue;
    }
    const plan = planViewRules(schema, view, row, matching.has(taskId));
    if (!plan.ok) {
      results.push({ taskId, outcome: 'failed', changes: [], message: plan.reason });
      continue;
    }
    if (plan.alreadyMatches) results.push({ taskId, outcome: 'already', changes: [], message: `Already in ${view.name}` });
    else {
      await applyChangesTx(tx, ctx, schema, taskId, plan.changes);
      results.push({ taskId, outcome: 'changed', changes: plan.changes });
    }
  }
  return results;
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
  const task: NewTask = { ...input, tags: [...(input.tags ?? [])], props: { ...(input.props ?? {}) } };
  for (const c of changes) {
    if (c.field === 'parent_id') task.parentId = c.action === 'set' ? (c.value as string) : null;
    else if (isFlagField(c.field)) {
      if (c.action === 'set') task[c.field] = c.value === true; // [INV-25]
    }
    else if (c.field === 'tags') {
      if (c.action === 'add') (task.tags as string[]).push(c.value);
      if (c.action === 'remove' || c.action === 'clear') task.tags = (task.tags as string[]).filter((t) => (c.action === 'clear' ? typedTags.has(t) : t !== c.value));
    } else if (schema.properties.some((p) => p.key === c.field)) {
      const props = task.props as Record<string, unknown>;
      if (c.action === 'set') props[c.field] = c.value;
      else if (c.action === 'clear') props[c.field] = null;
      else {
        // [DATA-31] An added option adds to what the new task would show: its typed value, else what it inherits (ADR 084).
        const shown = props[c.field] ?? blank[c.field];
        const current = Array.isArray(shown) ? knownOptions(schema.properties.find((p) => p.key === c.field)!, shown as string[]) : [];
        props[c.field] = c.action === 'add' ? [...new Set([...current, c.value])] : current.filter((v) => v !== c.value);
      }
    } else (task as unknown as Record<string, unknown>)[c.field] = c.action === 'set' ? String(c.value) : null;
  }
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
  chip_props?: string[];
  drop_rules?: DropRule[];
  layout?: Layout;
  layout_opts?: Record<string, unknown>;
  sidebar_group_id?: string | null;
  pinned?: boolean;
}

/** A view's fields that point at nothing: a deleted property, say ([PROP-12]). */
export function viewProblems(schema: Schema, view: Pick<View, 'filter' | 'sort' | 'group_by' | 'chip_props' | 'drop_rules'>): string[] {
  const known = (field: string) => findField(schema.filter, field) !== undefined;
  const problems = validateFilter(view.filter, schema.filter).map((i) => i.message);
  for (const r of settingsFields(view)) if (!known(r)) problems.push(`Unknown field "${r}".`);
  // [PROP-22] A key the app now reserves: say which, so the fix (a rename) is clear.
  for (const f of new Set(viewFields(view))) if (schema.flagged.some((p) => p.key === f)) problems.push(`Uses “${f}”, a key the app now reserves: rename it in Settings → Properties.`);
  problems.push(...groupingProblems(view), ...ruleProblems(schema.filter, view.drop_rules)); // [VIEW-18] [DROP-06]
  if (viewBranch(schema, view)?.state === 'gone') problems.push('The task this view showed was deleted forever.'); // [VIEW-17]
  return [...new Set(problems)];
}

/** [PROP-12] Views that refer to something that no longer exists are flagged, not changed. */
export const viewNeedsRepair = (schema: Schema, view: View) => viewProblems(schema, view).length > 0;

/** The order key of a new view `id`: after every other (ADR 081). */
export async function nextViewOrder(ctx: CoreContext, id: string): Promise<string> {
  const [row] = await ctx.storage.query<{ k: string | null }>({ sql: `SELECT max(order_key) AS k FROM view WHERE ${notDeleted()}`, params: [] });
  return appendKey(row?.k ?? null, id);
}

/** The order key of a new sidebar group `id`: after every other (ADR 081). */
export const nextSidebarGroupOrder = async (ctx: CoreContext, id: string): Promise<string> =>
  appendKey((await loadSidebarGroups(ctx)).at(-1)?.order_key ?? null, id);

export type SidebarGroupRow = { id: string; name: string; order_key: string } & Record<string, string>;

export async function loadSidebarGroups(ctx: CoreContext): Promise<SidebarGroupRow[]> {
  return ctx.storage.query<SidebarGroupRow>({ sql: `SELECT id, name, order_key FROM sidebar_group WHERE ${notDeleted()} ORDER BY order_key, id`, params: [] });
}

/**
 * [VIEW-17] The task a view follows: the one task its filter names with `under:` (none when it
 * names several), and where that task stands.
 */
export function viewBranch(schema: Schema, view: Pick<View, 'filter'>): { id: string; state: TaskState; title: string } | null {
  const ids = [...new Set(branchesOf(view.filter))];
  if (ids.length !== 1 || !schema.taskState) return null;
  const id = ids[0] as string;
  return { id, ...schema.taskState(id) };
}

/** The tasks whose branches a filter names with `under:`. */
function branchesOf(f: Filter): string[] {
  if (isUnder(f)) return [f.under];
  if (isAll(f)) return f.all.flatMap(branchesOf);
  if (isAny(f)) return f.any.flatMap(branchesOf);
  if (isNot(f)) return branchesOf(f.not);
  return [];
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

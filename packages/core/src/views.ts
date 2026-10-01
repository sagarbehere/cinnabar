// Views, built-in seeds, and drop/add rules (docs/spec/views.md).
import {
  applyChanges, evaluateFilter, findField, invertFilter, isAll, isAny, isNot, isRelValue, isMultiValue, isUnder, MATCH_ALL,
  parseFilter, resolveRelDate, validateFilter, type Change, type Filter, type Literal, type RelDate, type TaskRow,
} from '@cinnabar/filter';
import { generateKeyBetween } from 'fractional-indexing';
import { compileFilter } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { decodeTaskRow, withTasksView, type Schema, type TaskState } from './query';
import {
  addTagTx, createTaskTx, moveTaskTx, removeTagTx, setPropertyTx, setTagsTx, updateTaskTx, type NewTask, type TaskField,
} from './tasks';
import type { Tx } from './tx';

export type DropAction = 'set' | 'set_if_empty' | 'add' | 'remove' | 'clear';
export interface DropRule {
  field: string;
  action: DropAction;
  value?: Literal | { rel: RelDate };
}
/** [VIEW-11] `subtasks: false` ("Sort subtasks too" off): the fields order only top-level tasks. */
export type ViewSort = { kind: 'manual' } | { kind: 'fields'; fields: { field: string; dir: 'asc' | 'desc' }[]; subtasks?: boolean };
export type GroupBy = { by: 'root' } | { by: 'field'; field: string } | null;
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
  group_by: GroupBy;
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

export const builtinViewId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`builtin_view:${key}`);

export function seedFilter(seed: Pick<Seed, 'key' | 'filter'>): Filter {
  const r = parseFilter(seed.filter, { properties: [] });
  if (!r.ok) throw new Error(`built-in view ${seed.key}: ${r.error.message}`);
  return r.filter;
}

/** The seed values for filter, display settings and drop rules ([VIEW-03]). */
function seedSettings(seed: Seed): Row {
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

/**
 * Creates any missing built-in views. Ids are derived from the view key, so every device creates
 * the same rows and sync never duplicates them. Existing rows (and user edits) are left alone.
 */
export async function ensureBuiltinViews(ctx: CoreContext): Promise<void> {
  const ids = BUILTIN_VIEWS.map((s) => builtinViewId(ctx, s.key));
  const existing = new Set(
    ((await ctx.storage.query({ sql: `SELECT id FROM view WHERE id IN (${ids.map(() => '?').join(', ')})`, params: ids })) as { id: string }[]).map((r) => r.id),
  );
  const ops = BUILTIN_VIEWS.flatMap((seed, i) =>
    existing.has(ids[i] as string)
      ? []
      : [{
          type: 'upsert' as const, table: 'view' as const, id: ids[i] as string,
          values: {
            name: seed.name, icon: seed.icon, color: null, ...seedSettings(seed), pinned: 1, sidebar_group_id: null,
            order_key: `a${i}`, is_builtin: 1, isDeleted: 0,
          },
        }],
  );
  if (ops.length) await ctx.storage.mutate(ops);
}

const json = <T>(v: unknown, fallback: T): T => (typeof v === 'string' && v !== '' ? (JSON.parse(v) as T) : fallback);

export function decodeView(r: Row): View {
  return {
    id: r.id as string,
    name: r.name as string,
    icon: (r.icon as string | null) ?? null,
    color: (r.color as string | null) ?? null,
    filter: json<Filter>(r.filter, MATCH_ALL),
    layout: (r.layout as Layout | null) ?? 'list',
    layout_opts: json<Record<string, unknown>>(r.layout_opts, {}),
    sort: json<ViewSort>(r.sort, { kind: 'manual' }),
    group_by: json<GroupBy>(r.group_by, null),
    hierarchy_mode: r.hierarchy_mode === 'flat' ? 'flat' : 'context',
    chip_props: json<string[]>(r.chip_props, []),
    drop_rules: json<DropRule[]>(r.drop_rules, []),
    pinned: r.pinned === 1,
    sidebar_group_id: (r.sidebar_group_id as string | null) ?? null,
    order_key: r.order_key as string,
    is_builtin: r.is_builtin === 1,
  };
}

export async function loadViews(ctx: CoreContext): Promise<View[]> {
  const rows = await ctx.storage.query({ sql: 'SELECT * FROM view WHERE isDeleted IS NOT 1 ORDER BY order_key, id', params: [] });
  return rows.map(decodeView);
}

export async function getView(ctx: CoreContext, id: string): Promise<View> {
  const [row] = await ctx.storage.query({ sql: 'SELECT * FROM view WHERE id = ? AND isDeleted IS NOT 1', params: [id] });
  if (!row) throw new CoreError('That view doesn’t exist.');
  return decodeView(row);
}

/** [VIEW-02] Any view can be deleted, built-in ones too (ADR 032); "Restore built-in views" brings those back. */
export async function deleteViewTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  await getView(ctx, id); // throws if it doesn't exist
  await tx.update('view', id, { isDeleted: 1 });
}

/** [VIEW-02] Brings back every deleted built-in view as the app first made it, pinned. Returns how many. */
export async function restoreBuiltinViewsTx(tx: Tx, ctx: CoreContext): Promise<number> {
  const ids = BUILTIN_VIEWS.map((s) => builtinViewId(ctx, s.key));
  const deleted = new Set(
    (await ctx.storage.query<{ id: string }>({ sql: `SELECT id FROM view WHERE isDeleted = 1 AND id IN (${ids.map(() => '?').join(', ')})`, params: ids })).map((r) => r.id),
  );
  let n = 0;
  for (const [i, seed] of BUILTIN_VIEWS.entries()) {
    const id = ids[i] as string;
    if (!deleted.has(id)) continue;
    await tx.update('view', id, { name: seed.name, icon: seed.icon, ...seedSettings(seed), pinned: 1, sidebar_group_id: null, order_key: `a${i}`, is_builtin: 1, isDeleted: 0 });
    n++;
  }
  return n;
}

/**
 * [VIEW-02] A view marked built-in whose seed the app no longer ships (e.g. This week, ADR 031)
 * becomes an ordinary view of yours: nothing is deleted behind your back. Cheap, so it runs whenever
 * the app loads or refreshes (also after an import, or a sync from an older device). Returns how many.
 */
export async function retireOldBuiltinViews(ctx: CoreContext): Promise<number> {
  const ids = BUILTIN_VIEWS.map((s) => builtinViewId(ctx, s.key));
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM view WHERE is_builtin = 1 AND isDeleted IS NOT 1 AND id NOT IN (${ids.map(() => '?').join(', ')})`,
    params: ids,
  });
  if (rows.length) await ctx.storage.mutate(rows.map(({ id }) => ({ type: 'update' as const, table: 'view' as const, id, values: { is_builtin: 0 } })));
  return rows.length;
}

/** [VIEW-03] Restores a built-in view's filter, display settings and drop rules. */
export async function resetViewTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const seed = BUILTIN_VIEWS.find((s) => builtinViewId(ctx, s.key) === id);
  if (!seed) throw new CoreError('Only built-in views can be reset to their defaults.');
  await tx.update('view', id, seedSettings(seed));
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

export type RulePlan =
  | { ok: true; alreadyMatches: true; changes: [] }
  | { ok: true; alreadyMatches: false; changes: Change[] }
  | { ok: false; reason: string };

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/** The view's explicit rules as changes to `row`; [DROP-02] relative values resolve now, locally. */
export function explicitChanges(schema: Schema, view: View, row: TaskRow): Change[] {
  const ctx = schema.invert;
  const explicit: Change[] = [];
  for (const rule of view.drop_rules) {
    const value = isRelValue(rule.value) ? resolveRelDate(rule.value.rel as RelDate, ctx) : rule.value;
    switch (rule.action) {
      case 'set':
        if (value !== undefined) explicit.push({ field: rule.field, action: 'set', value });
        break;
      case 'set_if_empty':
        if (value !== undefined && isEmpty(row[rule.field])) explicit.push({ field: rule.field, action: 'set', value });
        break;
      case 'add':
      case 'remove':
        if (typeof value === 'string') explicit.push({ field: rule.field, action: rule.action, value });
        break;
      case 'clear':
        explicit.push({ field: rule.field, action: 'clear' });
        break;
    }
  }

  return explicit;
}

/**
 * The effective rules for putting `row` into `view`: the inverter's output with the view's
 * explicit rules layered on top ([DROP-03], [DROP-04]). `matches` says whether the task already
 * matches the view's filter ([DROP-05]).
 */
export function planViewRules(schema: Schema, view: View, row: TaskRow, matches: boolean): RulePlan {
  if (matches) return { ok: true, alreadyMatches: true, changes: [] };
  const ctx = schema.invert;
  const explicitFields = new Set(view.drop_rules.map((r) => r.field));

  // The view's explicit rules first ([DROP-04]).
  const explicit = explicitChanges(schema, view, row);

  // Then the inverter fills in whatever the filter still needs ([DROP-03]). Inferring after the
  // explicit rules lets them settle a choice the inverter can't make, such as an `any` ([INV-14]).
  const raw = JSON.stringify(view.filter).includes('"sql"');
  const partial = applyChanges(row, explicit, ctx);
  const inferred = raw ? ({ ok: false, reason: 'A raw SQL filter can’t infer a change.' } as const) : invertFilter(view.filter, partial, ctx);
  if (!inferred.ok && view.drop_rules.length === 0) return { ok: false, reason: inferred.reason }; // [DROP-07]
  const changes: Change[] = [...(inferred.ok ? inferred.changes : []).filter((c) => !explicitFields.has(c.field)), ...explicit];

  if (!raw && !evaluateFilter(view.filter, applyChanges(row, changes, ctx), ctx)) {
    return { ok: false, reason: `These rules don’t make the task match “${view.name}”.` };
  }
  return { ok: true, alreadyMatches: false, changes };
}

/** A new subtask's inherited values: its parent's effective values of inherited fields ([DATA-31]). */
async function inheritedFrom(ctx: CoreContext, schema: Schema, parentId: string): Promise<Record<string, unknown>> {
  const [row] = await ctx.storage.query({ sql: `${withTasksView(ctx, schema)} SELECT * FROM tasks_v WHERE id = ?`, params: [parentId] });
  if (!row) return {};
  const parent = decodeTaskRow(row, schema);
  const fields = [...schema.inherited, ...schema.properties.filter((p) => p.inherited).map((p) => p.key)];
  return Object.fromEntries(fields.map((f) => [f, parent[f] ?? null]));
}

/** A task with nothing set, as a view's add rules see it. */
export function blankTaskRow(ctx: CoreContext, parentId: string | null = null): TaskRow {
  return {
    id: '(new task)', title: '', notes: null, status: 'open', parent_id: parentId, ancestor_ids: [], depth: 0, tags: [],
    do_date: null, do_time: null, due_date: null, deadline: null, completed_at: null, created_by: ctx.device, updated_by: ctx.device,
    child_count: 0, open_child_count: 0,
  };
}

/** [DROP-07] Views whose rules can't place a task are not drop targets and are hidden from "Move to…". */
export function isDropTarget(ctx: CoreContext, schema: Schema, view: View): boolean {
  if (viewBranch(schema, view)?.state === 'gone') return false; // [PROP-18] [VIEW-17] it needs repair
  const blank = blankTaskRow(ctx);
  try {
    const matches = !JSON.stringify(view.filter).includes('"sql"') && evaluateFilter(view.filter, blank, schema.invert);
    if (matches) return true;
    return planViewRules(schema, view, blank, false).ok;
  } catch {
    return false; // [PROP-18] a view that needs repair (e.g. a deleted property) is not a drop target
  }
}

async function matchingIds(ctx: CoreContext, schema: Schema, view: View, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const compiled = compileFilter(view.filter, schema.compile);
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
    if (c.field === 'inbox' || c.field === 'someday') {
      // [INV-25], [INV-26] the task's own value; clear inherits again.
      await tx.update('task', taskId, { [c.field]: c.action === 'clear' ? null : c.action === 'set' && c.value === true ? 1 : 0, updated_by: ctx.device });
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
        const current = json<string[]>(row?.v, []);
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
  const matching = await matchingIds(ctx, schema, view, taskIds);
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
  const matches = !JSON.stringify(view.filter).includes('"sql"') && evaluateFilter(view.filter, blank, schema.invert);
  // [DROP-12] A new task always gets the view's explicit rules, even when it already matches.
  const plan = matches ? { ok: true as const, changes: explicitChanges(schema, view, blank) } : planViewRules(schema, view, blank, false);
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
    else if (c.field === 'inbox' || c.field === 'someday') {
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
        const current = Array.isArray(props[c.field]) ? (props[c.field] as string[]) : [];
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
  const refs = [
    ...(view.sort.kind === 'fields' ? view.sort.fields.map((s) => s.field) : []),
    ...(view.group_by?.by === 'field' ? [view.group_by.field] : []),
    ...view.chip_props,
    ...view.drop_rules.map((r) => r.field),
  ];
  for (const r of refs) if (!known(r)) problems.push(`Unknown field "${r}".`);
  if (viewBranch(schema, view)?.state === 'gone') problems.push('The task this view showed was deleted forever.'); // [VIEW-17]
  return [...new Set(problems)];
}

/** [PROP-12] Views that refer to something that no longer exists are flagged, not changed. */
export const viewNeedsRepair = (schema: Schema, view: View) => viewProblems(schema, view).length > 0;

function checkView(schema: Schema, v: ViewInput): void {
  if (!v.name.trim()) throw new CoreError('A view needs a name.');
  const layout = v.layout ?? 'list';
  if (layout !== 'list') throw new CoreError('Only the list layout is available for now; board and calendar come later.'); // [VIEW-07]
  const problem = layoutProblem(layout, v.layout_opts ?? {}); // [VIEW-06]
  if (problem) throw new CoreError(problem);
  const problems = viewProblems(schema, {
    filter: v.filter, sort: v.sort ?? { kind: 'manual' }, group_by: v.group_by ?? null, chip_props: v.chip_props ?? [], drop_rules: v.drop_rules ?? [],
  });
  if (problems.length) throw new CoreError(problems[0] as string);
}

async function nextViewOrder(ctx: CoreContext): Promise<string> {
  const [row] = await ctx.storage.query<{ k: string | null }>({ sql: 'SELECT max(order_key) AS k FROM view WHERE isDeleted IS NOT 1', params: [] });
  return generateKeyBetween(row?.k ?? null, null);
}

/** Creates a view. New views show the properties marked "show as chip" ([PROP-13]). */
export async function createViewTx(tx: Tx, ctx: CoreContext, schema: Schema, v: ViewInput): Promise<string> {
  checkView(schema, v);
  return tx.insert('view', {
    name: v.name.trim(),
    icon: v.icon ?? null,
    color: null,
    filter: JSON.stringify(v.filter),
    layout: 'list',
    layout_opts: JSON.stringify(v.layout_opts ?? {}),
    sort: JSON.stringify(v.sort ?? { kind: 'manual' }),
    group_by: JSON.stringify(v.group_by ?? null),
    hierarchy_mode: v.hierarchy_mode ?? 'context',
    chip_props: JSON.stringify(v.chip_props ?? schema.properties.filter((p) => p.show_as_chip).map((p) => p.key)),
    drop_rules: JSON.stringify(v.drop_rules ?? []),
    pinned: v.pinned === false ? 0 : 1,
    sidebar_group_id: v.sidebar_group_id ?? null,
    order_key: await nextViewOrder(ctx),
    is_builtin: 0,
  });
}

/** Saves an edited view (built-in views too: they can be edited, not deleted). */
export async function updateViewTx(tx: Tx, ctx: CoreContext, schema: Schema, id: string, v: ViewInput): Promise<void> {
  await getView(ctx, id);
  checkView(schema, v);
  await tx.update('view', id, {
    name: v.name.trim(),
    ...(v.icon !== undefined ? { icon: v.icon } : {}),
    filter: JSON.stringify(v.filter),
    layout: 'list',
    layout_opts: JSON.stringify(v.layout_opts ?? {}),
    sort: JSON.stringify(v.sort ?? { kind: 'manual' }),
    group_by: JSON.stringify(v.group_by ?? null),
    hierarchy_mode: v.hierarchy_mode ?? 'context',
    chip_props: JSON.stringify(v.chip_props ?? []),
    drop_rules: JSON.stringify(v.drop_rules ?? []),
    ...(v.sidebar_group_id !== undefined ? { sidebar_group_id: v.sidebar_group_id } : {}),
    ...(v.pinned !== undefined ? { pinned: v.pinned ? 1 : 0 } : {}),
  });
}

export type SidebarGroupRow = { id: string; name: string; order_key: string } & Record<string, string>;

export async function loadSidebarGroups(ctx: CoreContext): Promise<SidebarGroupRow[]> {
  return ctx.storage.query<SidebarGroupRow>({ sql: 'SELECT id, name, order_key FROM sidebar_group WHERE isDeleted IS NOT 1 ORDER BY order_key, id', params: [] });
}

export async function createSidebarGroupTx(tx: Tx, ctx: CoreContext, name: string): Promise<string> {
  if (!name.trim()) throw new CoreError('A group needs a name.');
  const groups = await loadSidebarGroups(ctx);
  return tx.insert('sidebar_group', { name: name.trim(), order_key: generateKeyBetween(groups.at(-1)?.order_key ?? null, null) });
}

/** [VIEW-05] "Pin as view": a view of the open tasks in the task's subtree, named after it, in the chosen group. */
export async function pinTaskAsViewTx(tx: Tx, ctx: CoreContext, schema: Schema, taskId: string, groupId: string | null): Promise<string> {
  const [task] = await ctx.storage.query<{ title: string }>({ sql: 'SELECT title FROM task WHERE id = ? AND isDeleted IS NOT 1', params: [taskId] });
  if (!task) throw new CoreError('That task doesn’t exist.');
  return createViewTx(tx, ctx, schema, {
    name: task.title,
    icon: 'project',
    filter: { all: [seedFilter({ key: 'pinned', filter: 'open' }), { under: taskId }] },
    group_by: null,
    sidebar_group_id: groupId,
  });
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
  if (JSON.stringify(view.filter).includes('"sql"')) return [];
  // A branch's own task, and the tasks above it, can't move into the branch: the tree keeps them
  // out, whatever the rules say.
  const outside = new Set(branchesOf(view.filter).flatMap((id) => [id, ...(schema.invert.ancestorIdsOf(id) ?? [])]));
  const problems: string[] = [];
  for (const row of [blankTaskRow(ctx), ...samples.filter((r) => !outside.has(r.id))]) {
    const matches = evaluateFilter(view.filter, row, schema.invert);
    const plan = planViewRules(schema, view, row, matches);
    if (!plan.ok) {
      problems.push(`${row.title ? `“${String(row.title)}”` : 'A new task'}: ${plan.reason}`);
      if (row.title === '') break; // no rules at all: one message is enough
    }
  }
  return problems;
}

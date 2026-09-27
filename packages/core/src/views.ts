// Views, built-in seeds, and drop/add rules (docs/spec/views.md).
import {
  applyChanges, evaluateFilter, findField, invertFilter, isAll, isCondition, isRelValue, isMultiValue, MATCH_ALL,
  parseFilter, resolveRelDate, type Change, type Filter, type Literal, type RelDate, type TaskRow,
} from '@cmtodo/filter';
import { compileFilter } from '@cmtodo/filter';
import type { Row } from '@cmtodo/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { decodeTaskRow, withTasksView, type Schema } from './query';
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
export type ViewSort = { kind: 'manual' } | { kind: 'fields'; fields: { field: string; dir: 'asc' | 'desc' }[] };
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

interface Seed {
  key: string;
  name: string;
  icon: string;
  filter: string;
  sort: ViewSort;
  group_by: GroupBy;
  drop_rules: DropRule[];
}

const byCreatedDesc: ViewSort = { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }] };
const byDoDate: ViewSort = { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] };

export const BUILTIN_VIEWS: readonly Seed[] = [
  { key: 'inbox', name: 'Inbox', icon: 'inbox', filter: 'open & no parent & no do & no tags & child_count = 0', sort: byCreatedDesc, group_by: null, drop_rules: [] },
  { key: 'today', name: 'Today', icon: 'star', filter: 'open & do <= today', sort: { kind: 'manual' }, group_by: { by: 'root' }, drop_rules: [] },
  {
    key: 'upcoming', name: 'Upcoming', icon: 'calendar', filter: 'open & do > today', sort: byDoDate, group_by: { by: 'field', field: 'do_date' },
    drop_rules: [{ field: 'do_date', action: 'set', value: { rel: 'tomorrow' } }],
  },
  { key: 'this_week', name: 'This week', icon: 'week', filter: 'open & do in this_week', sort: byDoDate, group_by: { by: 'field', field: 'do_date' }, drop_rules: [] },
  { key: 'anytime', name: 'Anytime', icon: 'layers', filter: 'open & no do & !#someday', sort: { kind: 'manual' }, group_by: { by: 'root' }, drop_rules: [] },
  {
    key: 'someday', name: 'Someday', icon: 'archive', filter: 'open & #someday', sort: { kind: 'manual' }, group_by: { by: 'root' },
    drop_rules: [{ field: 'do_date', action: 'clear' }],
  },
  {
    key: 'logbook', name: 'Logbook', icon: 'check', filter: 'done | cancelled', sort: { kind: 'fields', fields: [{ field: 'completed_at', dir: 'desc' }] },
    group_by: null, drop_rules: [{ field: 'status', action: 'set', value: 'done' }],
  },
];

export const builtinViewId = (ctx: CoreContext, key: string) => ctx.storage.idFromString(`builtin_view:${key}`);

function seedFilter(seed: Seed): Filter {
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

/** [VIEW-02] Built-in views can be edited but not deleted. */
export async function deleteViewTx(tx: Tx, ctx: CoreContext, id: string): Promise<void> {
  const view = await getView(ctx, id);
  if (view.is_builtin) throw new CoreError(`“${view.name}” is a built-in view; it can be edited or reset, but not deleted.`);
  await tx.update('view', id, { isDeleted: 1 });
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

const fieldsOf = (f: Filter): string[] =>
  isCondition(f) ? [f.field] : 'all' in f ? f.all.flatMap(fieldsOf) : 'any' in f ? f.any.flatMap(fieldsOf) : 'not' in f ? fieldsOf(f.not) : 'under' in f ? ['parent_id'] : ['sql'];

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/**
 * The effective rules for putting `row` into `view`: the inverter's output with the view's
 * explicit rules layered on top ([DROP-03], [DROP-04]). `matches` says whether the task already
 * matches the view's filter ([DROP-05]).
 */
export function planViewRules(schema: Schema, view: View, row: TaskRow, matches: boolean): RulePlan {
  if (matches) return { ok: true, alreadyMatches: true, changes: [] };
  const ctx = schema.invert;
  const explicitFields = new Set(view.drop_rules.map((r) => r.field));

  // Conditions on fields that explicit rules handle are left to those rules.
  const top = isAll(view.filter) ? view.filter.all : [view.filter];
  const rest = top.filter((f) => !fieldsOf(f).every((field) => explicitFields.has(field)));
  const reduced: Filter = rest.length === 1 ? (rest[0] as Filter) : { all: rest };

  const inferred = invertFilter(reduced, row, ctx);
  if (!inferred.ok && view.drop_rules.length === 0) return { ok: false, reason: inferred.reason }; // [DROP-07]
  const changes: Change[] = (inferred.ok ? inferred.changes : []).filter((c) => !explicitFields.has(c.field));

  for (const rule of view.drop_rules) {
    // [DROP-02] relative values resolve now, in the local timezone.
    const value = isRelValue(rule.value) ? resolveRelDate(rule.value.rel as RelDate, ctx) : rule.value;
    switch (rule.action) {
      case 'set':
        if (value !== undefined) changes.push({ field: rule.field, action: 'set', value });
        break;
      case 'set_if_empty':
        if (value !== undefined && isEmpty(row[rule.field])) changes.push({ field: rule.field, action: 'set', value });
        break;
      case 'add':
      case 'remove':
        if (typeof value === 'string') changes.push({ field: rule.field, action: rule.action, value });
        break;
      case 'clear':
        changes.push({ field: rule.field, action: 'clear' });
        break;
    }
  }
  if (!JSON.stringify(view.filter).includes('"sql"') && !evaluateFilter(view.filter, applyChanges(row, changes, ctx), ctx)) {
    return { ok: false, reason: `These rules don’t make the task match “${view.name}”.` };
  }
  return { ok: true, alreadyMatches: false, changes };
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
  const blank = blankTaskRow(ctx);
  const matches = !JSON.stringify(view.filter).includes('"sql"') && evaluateFilter(view.filter, blank, schema.invert);
  if (matches) return true;
  return planViewRules(schema, view, blank, false).ok;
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
    if (!plan.ok) results.push({ taskId, outcome: 'failed', changes: [], message: plan.reason });
    else if (plan.alreadyMatches) results.push({ taskId, outcome: 'already', changes: [], message: `Already in ${view.name}` });
    else {
      await applyChangesTx(tx, ctx, schema, taskId, plan.changes);
      results.push({ taskId, outcome: 'changed', changes: plan.changes });
    }
  }
  return results;
}

/** Creates a task in a view: the view's add rules fill in its fields ([DROP-01], [CMD-10]). */
export async function createTaskInViewTx(tx: Tx, ctx: CoreContext, schema: Schema, view: View, input: NewTask): Promise<{ id: string; changes: Change[] }> {
  const blank = { ...blankTaskRow(ctx, input.parentId ?? null), title: input.title };
  const matches = !JSON.stringify(view.filter).includes('"sql"') && evaluateFilter(view.filter, blank, schema.invert);
  const plan = planViewRules(schema, view, blank, matches);
  const changes = plan.ok ? plan.changes : [];
  const task: NewTask = { ...input, tags: [...(input.tags ?? [])], props: { ...(input.props ?? {}) } };
  for (const c of changes) {
    if (c.field === 'parent_id') task.parentId = c.action === 'set' ? (c.value as string) : null;
    else if (c.field === 'tags') {
      if (c.action === 'add') (task.tags as string[]).push(c.value);
      if (c.action === 'remove' || c.action === 'clear') task.tags = (task.tags as string[]).filter((t) => c.action === 'clear' ? false : t !== c.value);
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

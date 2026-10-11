// What a view's drop and add rules do to a task ([DROP-01]–[DROP-08], [DROP-12]): one plan for a
// drop, one for a new task, used by every caller (ADR 068 decision 3, Q10).
import {
  applyChanges, evaluateFilter, hasRawSql, invertFilter, isRelValue, resolveRelDate, type Change, type Filter, type Literal, type RelDate, type TaskRow,
} from '@cinnabar/filter';
import type { CoreContext } from './context';
import { queryTasks, type Schema } from './query';

export type DropAction = 'set' | 'set_if_empty' | 'add' | 'remove' | 'clear';
export interface DropRule {
  field: string;
  action: DropAction;
  value?: Literal | { rel: RelDate };
}

/** What a plan reads of a view. */
interface RuledView {
  name: string;
  filter: Filter;
  drop_rules: readonly DropRule[];
}

export type RulePlan =
  | { ok: true; alreadyMatches: true; changes: [] }
  | { ok: true; alreadyMatches: false; changes: Change[] }
  | { ok: false; reason: string };

/** What a new task gets: when it already matches, still the view's explicit rules ([DROP-12]). */
export type NewTaskPlan = { ok: true; alreadyMatches: boolean; changes: Change[] } | { ok: false; reason: string };

const isEmpty = (v: unknown) => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0);

/** Whether `row` matches the view's filter as it stands. A raw SQL filter can't be judged on a row. */
const rowMatches = (schema: Schema, view: RuledView, row: TaskRow) => !hasRawSql(view.filter) && evaluateFilter(view.filter, row, schema.invert);

/** The view's explicit rules as changes to `row`; [DROP-02] relative values resolve now, locally. */
export function explicitChanges(schema: Schema, view: RuledView, row: TaskRow): Change[] {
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
export function planViewRules(schema: Schema, view: RuledView, row: TaskRow, matches: boolean): RulePlan {
  if (matches) return { ok: true, alreadyMatches: true, changes: [] };
  const ctx = schema.invert;
  const explicitFields = new Set(view.drop_rules.map((r) => r.field));

  // The view's explicit rules first ([DROP-04]).
  const explicit = explicitChanges(schema, view, row);

  // Then the inverter fills in whatever the filter still needs ([DROP-03]). Inferring after the
  // explicit rules lets them settle a choice the inverter can't make, such as an `any` ([INV-14]).
  const raw = hasRawSql(view.filter);
  const partial = applyChanges(row, explicit, ctx);
  const inferred = raw ? ({ ok: false, reason: 'A raw SQL filter can’t infer a change.' } as const) : invertFilter(view.filter, partial, ctx);
  if (!inferred.ok && view.drop_rules.length === 0) return { ok: false, reason: inferred.reason }; // [DROP-07]
  const changes: Change[] = [...(inferred.ok ? inferred.changes : []).filter((c) => !explicitFields.has(c.field)), ...explicit];

  if (!raw && !evaluateFilter(view.filter, applyChanges(row, changes, ctx), ctx)) {
    return { ok: false, reason: `These rules don’t make the task match “${view.name}”.` };
  }
  return { ok: true, alreadyMatches: false, changes };
}

/** [DROP-01] What dropping `row` on the view does, judged on the row as loaded (a drag's preview). */
export const dropPreview = (schema: Schema, view: RuledView, row: TaskRow): RulePlan => planViewRules(schema, view, row, rowMatches(schema, view, row));

/**
 * What a new task `row` gets in the view: the full plan, or [DROP-12] the explicit rules alone when
 * it already matches. Creating a task, `isDropTarget` and the editor's list all ask this (Q10).
 */
export function newTaskPlan(schema: Schema, view: RuledView, row: TaskRow): NewTaskPlan {
  if (rowMatches(schema, view, row)) return { ok: true, alreadyMatches: true, changes: explicitChanges(schema, view, row) };
  return planViewRules(schema, view, row, false);
}

/**
 * [DROP-08] The editor's list for a new task added here: the inferred changes (null when nothing can
 * be inferred: a raw SQL filter, or no rules and a filter the inverter can't invert), none when
 * the plan fails, and whether a blank task already matches.
 */
export function newTaskRules(schema: Schema, view: RuledView, row: TaskRow): { inferred: Change[] | null; alreadyMatches: boolean } {
  const plan = newTaskPlan(schema, view, row);
  if (hasRawSql(view.filter) || (!plan.ok && view.drop_rules.length === 0)) return { inferred: null, alreadyMatches: false };
  if (!plan.ok) return { inferred: [], alreadyMatches: false };
  const explicit = new Set(view.drop_rules.map((r) => r.field));
  return { inferred: plan.alreadyMatches ? [] : plan.changes.filter((c) => !explicit.has(c.field)), alreadyMatches: plan.alreadyMatches };
}

/** A task with nothing set, as a view's add rules see it. */
export function blankTaskRow(ctx: CoreContext, parentId: string | null = null): TaskRow {
  return {
    id: '(new task)', title: '', notes: null, status: 'open', parent_id: parentId, ancestor_ids: [], depth: 0, tags: [],
    do_date: null, do_time: null, due_date: null, deadline: null, completed_at: null, created_by: ctx.device, updated_by: ctx.device,
    child_count: 0, open_child_count: 0,
  };
}

/** [DROP-08] The tasks the editor checks a view's rules against: up to 20 open tasks (the lowest ids). */
export async function dropRuleSamples(ctx: CoreContext, schema: Schema): Promise<TaskRow[]> {
  const ids = await ctx.storage.query<{ id: string }>({ sql: "SELECT id FROM task WHERE isDeleted IS NOT 1 AND status = 'open' ORDER BY id LIMIT 20", params: [] });
  return queryTasks(ctx, schema, { ids: ids.map((r) => r.id) });
}

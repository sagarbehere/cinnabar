// What a view's drop and add rules do to a task ([DROP-01]–[DROP-08], [DROP-12]): one plan for a
// drop, one for a new task, used by every caller (ADR 068 decision 3, Q10).
import {
  applyChanges,
  evaluateFilter,
  findField,
  fixedWords,
  hasRawSql,
  invertFilter,
  isLiteral,
  isRecord,
  isRelDate,
  isRelValue,
  literalProblem,
  propertyField,
  resolveRelDate,
  RULE_FIELDS,
  type Change,
  type FieldInfo,
  type FieldType,
  type Filter,
  type Literal,
  type RelDate,
  type SchemaContext,
  type TaskRow,
} from '@cinnabar/filter';
import type { CoreContext } from './context';
import { decidedDrop } from './decisions';
import type { Schema } from './query';
import { statusOf } from './status';
import { kindOf } from './task-kind';

export type DropAction = 'set' | 'set_if_empty' | 'add' | 'remove' | 'clear';
export interface DropRule {
  field: string;
  action: DropAction;
  value?: Literal | { rel: RelDate };
}

const ACTION_LABELS: Record<DropAction, string> = {
  set: 'set to',
  set_if_empty: 'set if empty',
  add: 'add',
  remove: 'remove',
  clear: 'clear',
};
/**
 * ADR 250 decision 11: whether stored drop rules are wholly of forms this version reads: each a field, an action this
 * version has, and a value that is none, a literal, or a relative date, with no key beyond those. A field that names
 * nothing now is a known form (`ruleProblem`'s, "needs repair").
 */
export function knownRules(stored: unknown): boolean {
  const value = (v: unknown) =>
    v === undefined || isLiteral(v) || (isRecord(v) && Object.keys(v).length === 1 && isRelDate(v.rel));
  return (
    Array.isArray(stored) &&
    stored.every(
      (r) =>
        isRecord(r) &&
        Object.keys(r).every((k) => ['field', 'action', 'value'].includes(k)) &&
        typeof r.field === 'string' &&
        typeof r.action === 'string' &&
        r.action in ACTION_LABELS &&
        value(r.value),
    )
  );
}

/** [UI-21] An action in words, as the view editor shows it. */
export const ruleActionLabel = (a: DropAction) => ACTION_LABELS[a];

/** [DROP-06] The actions a rule may take on a field of this type (ADR 076). */
export function ruleActions(type: FieldType): DropAction[] {
  if (type === 'tags' || type === 'multi_select') return ['add', 'remove', 'clear'];
  // A yes/no is never empty, so "set if empty" would never fire (ADR 071).
  return fixedWords(type) ? ['set'] : type === 'boolean' ? ['set', 'clear'] : ['set', 'set_if_empty', 'clear'];
}

/** [DROP-06] The fields a rule may change: the settable built-ins but the parent and the time (filter's `RULE_FIELDS`), and every property (ADR 076). */
export const ruleFields = (ctx: SchemaContext): FieldInfo[] => [...RULE_FIELDS, ...ctx.properties.map(propertyField)];

/** [DROP-06] What a date rule's value can be (Q71: the rule editor says it for any text that isn't one). */
const DATE_NEEDS = 'a date (YYYY-MM-DD) or a relative date';

/** [DROP-06] Why a rule can't be stored, or null: its field, its action for that field's type, its value (ADR 076). */
export function ruleProblem(ctx: SchemaContext, rule: DropRule): string | null {
  const f = ruleFields(ctx).find((x) => x.name === rule.field);
  if (!f)
    return findField(ctx, rule.field)
      ? `A rule can’t change ${findField(ctx, rule.field)?.label}.`
      : `Unknown field "${rule.field}".`;
  if (!ruleActions(f.type).includes(rule.action))
    return `“${ruleActionLabel(rule.action)}” doesn’t apply to ${f.label}.`;
  if (rule.action === 'clear') return null;
  const v = rule.value;
  if (v === undefined) return `${f.label} needs a value.`;
  if (isRelValue(v))
    return f.type === 'date' && isRelDate(v.rel)
      ? null
      : `${f.label} needs ${f.type === 'date' ? DATE_NEEDS : literalProblem(f.type, v)}.`;
  const needs = literalProblem(f.type, v, f.property?.options ?? []);
  return needs ? `${f.label} needs ${f.type === 'date' ? DATE_NEEDS : needs}.` : null; // a date rule sets one date: a range or text is no date
}

/** [DROP-06] The problems of a view's rules, for `viewProblems`. */
export const ruleProblems = (ctx: SchemaContext, rules: readonly DropRule[]): string[] =>
  rules.flatMap((r) => ruleProblem(ctx, r) ?? []);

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
const rowMatches = (schema: Schema, view: RuledView, row: TaskRow) =>
  !hasRawSql(view.filter) && evaluateFilter(view.filter, row, schema.invert);

/** The view's explicit rules as changes to `row`; [DROP-02] relative values resolve now, locally. */
function explicitChanges(schema: Schema, view: RuledView, row: TaskRow): Change[] {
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
  const inferred = raw
    ? ({ ok: false, reason: 'A raw SQL filter can’t infer a change.' } as const)
    : invertFilter(view.filter, partial, ctx);
  if (!inferred.ok && view.drop_rules.length === 0) return { ok: false, reason: inferred.reason }; // [DROP-07]
  const changes: Change[] = [
    ...(inferred.ok ? inferred.changes : []).filter((c) => !explicitFields.has(c.field)),
    ...explicit,
  ];

  if (!raw && !evaluateFilter(view.filter, applyChanges(row, changes, ctx), ctx)) {
    return { ok: false, reason: `These rules don’t make the task match “${view.name}”.` };
  }
  return { ok: true, alreadyMatches: false, changes };
}

/**
 * [DROP-01] [DROP-05] What a drop or *Move to…* onto the view does to `row`: its effective rules, and what the decision a
 * move is makes of them ([DATA-63], ADR 216): a task in the Inbox leaves it, even one the view already matches, unless the
 * view asks for the Inbox; a do date or Someday its rules set alone takes the other away (`decidedDrop`).
 */
export function planDrop(schema: Schema, view: RuledView, row: TaskRow, matches: boolean): RulePlan {
  const plan = planViewRules(schema, view, row, matches);
  if (!plan.ok) return plan;
  const changes = decidedDrop(schema, view.filter, row, plan.changes);
  return changes === plan.changes ? plan : { ok: true, alreadyMatches: false, changes: [...changes] };
}

/** [DROP-01] What dropping `row` on the view does, judged on the row as loaded (a drag's preview). */
export const dropPreview = (schema: Schema, view: RuledView, row: TaskRow): RulePlan =>
  planDrop(schema, view, row, rowMatches(schema, view, row));

/**
 * What a new task `row` gets in the view: the full plan, or [DROP-12] the explicit rules alone when
 * it already matches. Creating a task, `isDropTarget` and the editor's list all ask this (Q10).
 */
export function newTaskPlan(schema: Schema, view: RuledView, row: TaskRow): NewTaskPlan {
  if (rowMatches(schema, view, row))
    return { ok: true, alreadyMatches: true, changes: explicitChanges(schema, view, row) };
  return planViewRules(schema, view, row, false);
}

/**
 * [DROP-08] The editor's list for a new task added here: the inferred changes (null when nothing can
 * be inferred: a raw SQL filter, or no rules and a filter the inverter can't invert), none when
 * the plan fails, and whether a blank task already matches.
 */
export function newTaskRules(
  schema: Schema,
  view: RuledView,
  row: TaskRow,
): { inferred: Change[] | null; alreadyMatches: boolean } {
  const plan = newTaskPlan(schema, view, row);
  if (hasRawSql(view.filter) || (!plan.ok && view.drop_rules.length === 0))
    return { inferred: null, alreadyMatches: false };
  if (!plan.ok) return { inferred: [], alreadyMatches: false };
  const explicit = new Set(view.drop_rules.map((r) => r.field));
  return {
    inferred: plan.alreadyMatches ? [] : plan.changes.filter((c) => !explicit.has(c.field)),
    alreadyMatches: plan.alreadyMatches,
  };
}

/** A row the rule check names by its title: a decoded task, or a new task's blank (R-162). */
export type TitledRow = TaskRow & { title: string };

/**
 * A new task's status and kind as `tasks_v` reads them with nothing stored (open, a task: [DATA-06], [FILT-31]), from
 * their readers, so a blank row matches `kind = task` as the task it becomes does.
 */
export const BLANK_READ = { status: statusOf(null), kind: kindOf(null) } as const;

/** A task with nothing set, as a view's add rules see it. */
export function blankTaskRow(ctx: CoreContext, parentId: string | null = null): TitledRow {
  return {
    id: '(new task)',
    title: '',
    notes: null,
    ...BLANK_READ,
    parent_id: parentId,
    ancestor_ids: [],
    depth: 0,
    tags: [],
    do_date: null,
    do_time: null,
    due_date: null,
    deadline: null,
    completed_at: null,
    created_by: ctx.device,
    // arch-exception(hand-signed-write): a row for a preview, never written: it reads as the task this device would make
    updated_by: ctx.device,
    child_count: 0,
    open_child_count: 0,
  };
}

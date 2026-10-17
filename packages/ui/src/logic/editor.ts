// View editor helpers: the SQL tab's text ([UI-41]) and drop/add rules as editable rows ([UI-21]).
import {
  BUILDER_FIELDS, builtinField, compileFilter, findOption, parseFilter, normalizeTag, scanSql, STATUS_VALUES, DATE_FIELDS, findField, isMultiValue, propertyField, formatConditionValue, quoteLiteral, readConditionValue, SORT_FIELDS, validateFilter, type Change, type CompileContext, type CompiledSql, type FieldInfo, type Filter, type Literal, type RelDate, type SchemaContext,
} from '@cinnabar/filter';
import { DURATION_EXAMPLE, formatValue, parseValue, ruleActions, ruleProblem, type DropAction, type DropRule, type GroupBy } from '@cinnabar/core';

/** Compiled SQL with its parameters written in, for reading (and editing into a raw fragment). */
export function sqlText(c: CompiledSql): string {
  let i = 0;
  const literal = (v: unknown) => (typeof v === 'number' ? String(v) : v === null || v === undefined ? 'NULL' : quoteLiteral(String(v)));
  return scanSql(c.sql).map((t) => (t.kind === 'param' && t.text === '?' ? literal(c.params[i++]) : t.text)).join('');
}

/**
 * [UI-41] The Text tab's SQL for a filter: compiled, its parameters written in. A filter that doesn't read
 * (a view that needs repair, ADR 098) gives its problem in the validator's words, never an exception's.
 */
export function filterSql(filter: Filter, ctx: CompileContext): string {
  const issue = validateFilter(filter, ctx)[0];
  return issue ? issue.message : sqlText(compileFilter(filter, ctx));
}

export interface RuleRow {
  field: string;
  action: DropAction;
  /** As typed: "today", "end_of_week", "2026-10-01", "P2", "work". */
  value: string;
}

/** A field as people read it: a built-in's label, a property's name (ADR 068, [UI-21]). */
export const fieldLabel = (ctx: SchemaContext, name: string) => findField(ctx, name)?.label ?? name;

const named = (fields: readonly FieldInfo[]) => fields.map((f) => ({ name: f.name, label: f.label }));

/** [UI-21] The builder's fields: the built-ins a filter is written with, then every property by name. */
export const filterFields = (ctx: SchemaContext) =>
  named([...BUILDER_FIELDS, ...ctx.properties.map(propertyField)]);

/** [UI-21] The fields a view sorts by: the dates, then a few others, then every property by name. */
export const sortableFields = (ctx: SchemaContext) =>
  named([...SORT_FIELDS, ...ctx.properties.map(propertyField)]);

/** [UI-21] What a view groups by: nothing, top-level tasks, or a built-in date (Q11). */
export const groupOptions = (): { value: string; label: string }[] => [
  { value: '', label: 'None' }, { value: 'root', label: 'Top-level task' }, ...named(DATE_FIELDS.flatMap((n) => builtinField(n) ?? [])).map((f) => ({ value: f.name, label: f.label })),
];
/** The grouping picker's value for a grouping, and back ([VIEW-18]). */
export const groupOption = (g: GroupBy): string => (g === null ? '' : g.by === 'root' ? 'root' : g.field);
export function groupingOfOption(value: string): GroupBy {
  if (value === 'root') return { by: 'root' };
  const field = DATE_FIELDS.find((f) => f === value);
  return field ? { by: 'field', field } : null;
}

/** A stored rule value as the editor shows it. */
function ruleValueText(ctx: SchemaContext, r: DropRule): string {
  const v = r.value;
  if (v === undefined) return '';
  if (typeof v === 'object') return formatConditionValue({ field: r.field, op: 'eq', value: v }, ctx); // ADR 119: filter writes a relative date
  const f = findField(ctx, r.field);
  return f ? (formatValue({ type: f.type, options: f.property?.options }, v) ?? '') : '?'; // [UI-13] [PROP-21] the one writer; a field that's gone, "?" (ADR 098)
}

export type RuleParse = { ok: true; rule: DropRule } | { ok: false; error: string };

const RULE_ERRORS: Record<string, string> = { number: 'Enter a number.', duration: `Enter a duration: ${DURATION_EXAMPLE}`, boolean: 'Enter yes or no.' };

/** The typed rule, or why core won't store it ([DROP-06], ADR 076: core decides what a rule may be). */
function checked(ctx: SchemaContext, rule: DropRule): RuleParse {
  const problem = ruleProblem(ctx, rule);
  return problem ? { ok: false, error: problem } : { ok: true, rule };
}

/** An editor row as a stored rule, or why it can't be one. The editor reads the text; core checks the rule. */
export function ruleFromRow(ctx: SchemaContext, row: RuleRow): RuleParse {
  const f = findField(ctx, row.field);
  if (!f) return checked(ctx, { field: row.field, action: row.action });
  if (row.action === 'clear' || !ruleActions(f.type).includes(row.action)) return checked(ctx, { field: f.name, action: row.action });
  const text = row.value.trim().replace(isMultiValue(f.type) ? /^#/ : /(?!)/, '');
  if (!text) return { ok: false, error: 'Enter a value.' };
  const rule = (value: Literal | { rel: RelDate }): RuleParse => checked(ctx, { field: f.name, action: row.action, value });
  switch (f.type) {
    case 'date': {
      // ADR 119: read as filter reads a date (its validator refuses 2026-02-31, R-02).
      const read = readConditionValue(ctx, f.name, 'eq', text);
      if (read.ok) return rule(read.condition.value as Literal | { rel: RelDate });
      return { ok: false, error: 'Use a date (2026-10-01), today, tomorrow, end_of_week… or today+3d.' };
    }
    case 'status':
      return (STATUS_VALUES as readonly string[]).includes(text) ? rule(text) : { ok: false, error: 'Status is open or done.' };
    case 'select':
    case 'multi_select': {
      const opt = findOption(f.property?.options ?? [], text); // one option per rule, found as everywhere ([PROP-20])
      return opt ? rule(opt.id) : { ok: false, error: `"${text}" is not an option of ${f.name}.` };
    }
    case 'number': case 'duration': case 'boolean': {
      const v = parseValue(f, text) as Literal | undefined; // [PROP-20] [PROP-21] the one reader
      return v === undefined ? { ok: false, error: RULE_ERRORS[f.type] ?? 'Enter a value.' } : rule(v);
    }
    case 'tags':
      return rule(normalizeTag(text)); // [DATA-08]
    default:
      return rule(text);
  }
}

/** Why filter text doesn't read, for the Text tab; null when it does. A view that needs repair opens with such text (ADR 098). */
export function filterTextProblem(text: string, ctx: SchemaContext): string | null {
  const r = parseFilter(text, ctx);
  return r.ok ? null : r.error.message;
}

export const ruleRow = (ctx: SchemaContext, r: DropRule): RuleRow => ({ field: r.field, action: r.action, value: ruleValueText(ctx, r) });

/** An inferred change in the editor's words (Do date · set to · 2026-09-27). */
export function changeRow(ctx: SchemaContext, c: Change): RuleRow {
  if (c.action === 'clear') return { field: c.field, action: 'clear', value: '' };
  return { field: c.field, action: c.action, value: ruleValueText(ctx, { field: c.field, action: c.action, value: c.value }) };
}

// View editor helpers: the SQL tab's text ([UI-41]) and drop/add rules as editable rows ([UI-21]).
import {
  BUILTIN_FIELDS, builtinField, formatDuration, formatYesNo, normalizeTag, parseDuration, parseYesNo, scanSql, DATE_FIELDS, findField, isMultiValue, NAMED_REL_DATES, propertyField, type Change, type CompiledSql, type FieldInfo, type Literal, type RelDate, type SchemaContext,
} from '@cinnabar/filter';

/** Compiled SQL with its parameters written in, for reading (and editing into a raw fragment). */
export function sqlText(c: CompiledSql): string {
  let i = 0;
  const literal = (v: unknown) => (typeof v === 'number' ? String(v) : v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
  return scanSql(c.sql).map((t) => (t.kind === 'param' && t.text === '?' ? literal(c.params[i++]) : t.text)).join('');
}

export type RuleAction = 'set' | 'set_if_empty' | 'add' | 'remove' | 'clear';
export interface RuleRow {
  field: string;
  action: RuleAction;
  /** As typed: "today", "end_of_week", "2026-10-01", "P2", "work". */
  value: string;
}
export interface StoredRule {
  field: string;
  action: RuleAction;
  value?: Literal | { rel: RelDate };
}

const ACTION_LABELS: Record<RuleAction, string> = { set: 'set to', set_if_empty: 'set if empty', add: 'add', remove: 'remove', clear: 'clear' };
export const ruleActionLabel = (a: RuleAction) => ACTION_LABELS[a];

/** A field as people read it: a built-in's label, a property's name (ADR 068, [UI-21]). */
export const fieldLabel = (ctx: SchemaContext, name: string) => findField(ctx, name)?.label ?? name;

const NOT_FILTERED: readonly string[] = ['do_time', 'parent_id', 'depth', 'created_by', 'updated_by', 'open_child_count'];
const SORTED: readonly string[] = [...DATE_FIELDS, 'title', 'status', 'created_at', 'updated_at', 'completed_at'];
const named = (fields: readonly FieldInfo[]) => fields.map((f) => ({ name: f.name, label: f.label }));

/** [UI-21] The builder's fields: the built-ins a filter is written with, then every property by name. */
export const filterFields = (ctx: SchemaContext) =>
  named([...BUILTIN_FIELDS.filter((f) => !NOT_FILTERED.includes(f.name)), ...ctx.properties.map(propertyField)]);

/** [UI-21] The fields a view sorts by: the dates, then a few others, then every property by name. */
export const sortableFields = (ctx: SchemaContext) =>
  named([...SORTED.flatMap((n) => builtinField(n) ?? []), ...ctx.properties.map(propertyField)]);

/** [UI-21] What a view groups by: nothing, top-level tasks, or a built-in date (Q11). */
export const groupOptions = (): { value: string; label: string }[] => [
  { value: '', label: 'None' }, { value: 'root', label: 'Top-level task' }, ...named(DATE_FIELDS.flatMap((n) => builtinField(n) ?? [])).map((f) => ({ value: f.name, label: f.label })),
];

/** Fields a rule can change: the settable built-ins (not the parent) and every property. */
export function ruleFields(ctx: SchemaContext): { name: string; label: string; type: string }[] {
  const builtin = BUILTIN_FIELDS.filter((f) => f.settable && f.name !== 'parent_id' && f.name !== 'do_time');
  return [...builtin, ...ctx.properties.map(propertyField)].map((f) => ({ name: f.name, label: f.label, type: f.type }));
}

export function ruleActionsFor(type: string): RuleAction[] {
  if (type === 'tags' || type === 'multi_select') return ['add', 'remove', 'clear'];
  // [DROP-06] a yes/no is never empty, so "set if empty" would never fire (ADR 071).
  return type === 'status' ? ['set'] : type === 'boolean' ? ['set', 'clear'] : ['set', 'set_if_empty', 'clear'];
}

const REL_TEXT = /^today([+-])(\d+)d$/;

/** A stored rule value as the editor shows it. */
export function ruleValueText(ctx: SchemaContext, r: StoredRule): string {
  const v = r.value;
  if (v === undefined) return '';
  if (typeof v === 'object') return typeof v.rel === 'string' ? v.rel : `today${v.rel.offsetDays < 0 ? '-' : '+'}${Math.abs(v.rel.offsetDays)}d`;
  const f = findField(ctx, r.field);
  const opt = f?.property?.options?.find((o) => o.id === v);
  if (opt) return opt.label;
  if (f?.type === 'duration' && typeof v === 'number') return formatDuration(v); // [UI-13]
  if (typeof v === 'boolean') return formatYesNo(v); // [PROP-21]
  return String(v);
}

export type RuleParse = { ok: true; rule: StoredRule } | { ok: false; error: string };

/** An editor row as a stored rule, or why it can't be one. */
export function ruleFromRow(ctx: SchemaContext, row: RuleRow): RuleParse {
  const f = findField(ctx, row.field);
  if (!f) return { ok: false, error: `Unknown field "${row.field}".` };
  if (!ruleActionsFor(f.type).includes(row.action)) return { ok: false, error: `“${ruleActionLabel(row.action)}” doesn’t apply to ${row.field}.` };
  if (row.action === 'clear') return { ok: true, rule: { field: f.name, action: 'clear' } };
  const text = row.value.trim().replace(isMultiValue(f.type) ? /^#/ : /(?!)/, '');
  if (!text) return { ok: false, error: 'Enter a value.' };
  const rule = (value: Literal | { rel: RelDate }): RuleParse => ({ ok: true, rule: { field: f.name, action: row.action, value } });
  switch (f.type) {
    case 'date': {
      if ((NAMED_REL_DATES as readonly string[]).includes(text)) return rule({ rel: text as RelDate });
      const m = REL_TEXT.exec(text);
      if (m) return rule({ rel: { offsetDays: (m[1] === '-' ? -1 : 1) * Number(m[2]) } });
      if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return rule(text);
      return { ok: false, error: 'Use a date (2026-10-01), today, tomorrow, end_of_week… or today+3d.' };
    }
    case 'status':
      return ['open', 'done'].includes(text) ? rule(text) : { ok: false, error: 'Status is open or done.' };
    case 'select':
    case 'multi_select': {
      const opt = f.property?.options?.find((o) => o.label.toLowerCase() === text.toLowerCase());
      return opt ? rule(opt.id) : { ok: false, error: `"${text}" is not an option of ${f.name}.` };
    }
    case 'number': {
      const n = Number(text);
      return Number.isFinite(n) ? rule(n) : { ok: false, error: 'Enter a number.' };
    }
    case 'duration': {
      const minutes = parseDuration(text); // [PROP-20]
      return minutes !== undefined ? rule(minutes) : { ok: false, error: 'Enter a duration: 15m, 1h 30m…' };
    }
    case 'boolean':
      return parseYesNo(text) === undefined ? { ok: false, error: 'Enter yes or no.' } : rule(parseYesNo(text) as boolean); // [PROP-21]
    case 'tags':
      return rule(normalizeTag(text)); // [DATA-08]
    default:
      return rule(text);
  }
}

export const ruleRow = (ctx: SchemaContext, r: StoredRule): RuleRow => ({ field: r.field, action: r.action, value: ruleValueText(ctx, r) });

/** An inferred change in the editor's words (Do date · set to · 2026-09-27). */
export function changeRow(ctx: SchemaContext, c: Change): RuleRow {
  if (c.action === 'clear') return { field: c.field, action: 'clear', value: '' };
  return { field: c.field, action: c.action, value: ruleValueText(ctx, { field: c.field, action: c.action, value: c.value }) };
}

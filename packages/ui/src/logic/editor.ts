// View editor helpers: the SQL tab's text ([UI-41]) and drop/add rules as editable rows ([UI-21]).
import {
  BUILTIN_FIELDS, NAMED_REL_DATES, type Change, type CompiledSql, type FieldInfo, type Literal, type RelDate, type SchemaContext,
} from '@cmtodo/filter';

/** Compiled SQL with its parameters written in, for reading (and editing into a raw fragment). */
export function sqlText(c: CompiledSql): string {
  let i = 0;
  let out = '';
  let quote: string | null = null;
  for (const ch of c.sql) {
    if (quote) {
      if (ch === quote) quote = null;
      out += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === '?') {
      const v = c.params[i++];
      out += typeof v === 'number' ? String(v) : v === null || v === undefined ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`;
    } else out += ch;
  }
  return out;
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

const isMulti = (f: FieldInfo) => f.type === 'tags' || f.type === 'multi_select';

/** Fields a rule can change: the settable built-ins (not the parent) and every property. */
export function ruleFields(ctx: SchemaContext): { name: string; label: string; type: string }[] {
  const builtin = BUILTIN_FIELDS.filter((f) => f.settable && f.name !== 'parent_id' && f.name !== 'do_time');
  const label = (n: string) => ({ status: 'Status', do_date: 'Do date', due_date: 'Due date', deadline: 'Deadline', tags: 'Tags' })[n] ?? n;
  return [
    ...builtin.map((f) => ({ name: f.name, label: label(f.name), type: f.type })),
    ...ctx.properties.map((p) => ({ name: p.key, label: p.key, type: p.type })),
  ];
}

export function ruleActionsFor(type: string): RuleAction[] {
  return type === 'tags' || type === 'multi_select' ? ['add', 'remove', 'clear'] : type === 'status' ? ['set'] : ['set', 'set_if_empty', 'clear'];
}

function fieldInfo(ctx: SchemaContext, name: string): FieldInfo | undefined {
  const b = BUILTIN_FIELDS.find((f) => f.name === name);
  if (b) return b;
  const p = ctx.properties.find((x) => x.key === name);
  return p ? { name: p.key, alias: p.key, type: p.type, settable: true, property: p } : undefined;
}

const REL_TEXT = /^today([+-])(\d+)d$/;

/** A stored rule value as the editor shows it. */
export function ruleValueText(ctx: SchemaContext, r: StoredRule): string {
  const v = r.value;
  if (v === undefined) return '';
  if (typeof v === 'object') return typeof v.rel === 'string' ? v.rel : `today${v.rel.offsetDays < 0 ? '-' : '+'}${Math.abs(v.rel.offsetDays)}d`;
  const f = fieldInfo(ctx, r.field);
  const opt = f?.property?.options?.find((o) => o.id === v);
  if (opt) return opt.label;
  if (f?.type === 'duration' && typeof v === 'number') return `${v}m`;
  return String(v);
}

export type RuleParse = { ok: true; rule: StoredRule } | { ok: false; error: string };

/** An editor row as a stored rule, or why it can't be one. */
export function ruleFromRow(ctx: SchemaContext, row: RuleRow): RuleParse {
  const f = fieldInfo(ctx, row.field);
  if (!f) return { ok: false, error: `Unknown field "${row.field}".` };
  if (!ruleActionsFor(f.type).includes(row.action)) return { ok: false, error: `“${ruleActionLabel(row.action)}” doesn’t apply to ${row.field}.` };
  if (row.action === 'clear') return { ok: true, rule: { field: f.name, action: 'clear' } };
  const text = row.value.trim().replace(isMulti(f) ? /^#/ : /(?!)/, '');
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
      return ['open', 'done', 'cancelled'].includes(text) ? rule(text) : { ok: false, error: 'Status is open, done or cancelled.' };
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
      const m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(text);
      return m && (m[1] || m[2]) ? rule(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) : { ok: false, error: 'Enter a duration: 15m, 1h 30m…' };
    }
    case 'boolean':
      return text === 'true' || text === 'false' ? rule(text === 'true') : { ok: false, error: 'Enter true or false.' };
    case 'tags':
      return rule(text.toLowerCase());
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

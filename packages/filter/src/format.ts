// AST → canonical text ([FILT-05], [FILT-06]). parse(format(ast)) returns the same (normalized) AST.
import {
  isAll, isAny, isCondition, isNot, isRelValue, isSql, isUnder, normalize,
  type Condition, type Filter, type Literal, type RelDate, type RelRange, type Value,
} from './ast';
import { formatDuration } from './durations';
import { formatYesNo, isTagWord } from './literals';
import { findField, KEYWORDS, type FieldInfo, type SchemaContext } from './fields';

export function formatFilter(filter: Filter, ctx: SchemaContext): string {
  const f = normalize(filter);
  return isAll(f) && f.all.length === 0 ? '' : fmt(f, 0, ctx);
}

// Binding strength: any (|) = 1, all (&) = 2, everything else = 3.
const level = (f: Filter) => (isAny(f) ? 1 : isAll(f) ? 2 : 3);

function fmt(f: Filter, minLevel: number, ctx: SchemaContext): string {
  let text: string;
  if (isAll(f)) {
    if (f.all.length === 0) return '()';
    text = f.all.map((c) => fmt(c, 2.5, ctx)).join(' & ');
  } else if (isAny(f)) {
    text = f.any.map((c) => fmt(c, 1.5, ctx)).join(' | ');
  } else if (isNot(f)) {
    text = `!${fmt(f.not, 3, ctx)}`;
  } else if (isUnder(f)) {
    text = `${f.includeSelf ? 'under_or_self' : 'under'}:${taskRef(f.under, ctx)}`;
  } else if (isSql(f)) {
    text = `sql:${quote(f.sql)}`;
  } else if (isCondition(f)) {
    text = condition(f, ctx);
  } else {
    throw new Error(`Unknown filter node ${JSON.stringify(f)}`);
  }
  return level(f) < minLevel ? `(${text})` : text;
}

function taskRef(id: string, ctx: SchemaContext): string {
  const title = ctx.tasks?.titleOf(id);
  const ids = title === undefined ? [] : (ctx.tasks?.idsByTitle(title) ?? []);
  return title !== undefined && ids.length === 1 && ids[0] === id ? quote(title) : `id:${quote(id)}`;
}

function condition(c: Condition, ctx: SchemaContext): string {
  const field = findField(ctx, c.field);
  // ADR 098: a field the schema doesn't have (a deleted property, a stored view needing repair) is
  // written by its stored name, its value as "?": the text doesn't read until it is fixed.
  if (!field) return written(c, c.field, () => '?');
  if (field.type === 'status' && c.op === 'eq' && typeof c.value === 'string') return c.value;
  if (field.type === 'boolean' && c.op === 'eq' && c.value === true) return field.alias; // [FILT-21]
  if (field.type === 'tags' && c.op === 'contains' && typeof c.value === 'string' && isTagWord(c.value)) return `#${c.value}`;
  return written(c, field.alias, () => value(c.value, field));
}

/** A condition as text: `name`, the operator, and the value `val` writes. */
function written(c: Condition, name: string, val: () => string): string {
  switch (c.op) {
    case 'is_empty':
      return `no ${name}`;
    case 'not_empty':
      return `has ${name}`;
    case 'eq':
      return `${name} = ${val()}`;
    case 'neq':
      return `${name} != ${val()}`;
    case 'lt':
      return `${name} < ${val()}`;
    case 'lte':
      return `${name} <= ${val()}`;
    case 'gt':
      return `${name} > ${val()}`;
    case 'gte':
      return `${name} >= ${val()}`;
    case 'in':
      return `${name} in ${val()}`;
    case 'nin':
      return `${name} not in ${val()}`;
    case 'contains':
      return `${name} contains ${val()}`;
    case 'has_any':
    case 'has_all':
    case 'has_none':
      return `${name} ${c.op} ${val()}`;
    case 'within': {
      const rel = isRelValue(c.value) ? (c.value.rel as RelRange) : null;
      if (!rel) throw new Error('"within" needs a range');
      return typeof rel === 'string' ? `${name} in ${rel}` : `${name} within ${range(rel)}`;
    }
  }
}

function value(v: Value | undefined, field: FieldInfo): string {
  if (v === undefined) throw new Error(`Missing value for ${field.alias}`);
  if (Array.isArray(v)) return `[${v.map((x) => literal(x, field)).join(', ')}]`;
  if (isRelValue(v)) return relDate(v.rel as RelDate);
  return literal(v, field);
}

function literal(v: Literal, field: FieldInfo): string {
  if (typeof v === 'boolean') return formatYesNo(v); // [PROP-21]
  if (typeof v === 'number') return field.type === 'duration' ? formatDuration(v) : String(v);
  if (field.type === 'select' || field.type === 'multi_select') {
    const options = field.property?.options ?? [];
    const option = options.find((o) => o.id === v);
    const unique = option && options.filter((o) => o.label.toLowerCase() === option.label.toLowerCase()).length === 1;
    return option && unique && option.label ? word(option.label) : `id:${quote(v)}`;
  }
  if (field.type === 'date' || field.type === 'timestamp' || field.type === 'time') return v;
  return word(v);
}

const relDate = (rel: RelDate) =>
  typeof rel === 'string' ? rel : `today${rel.offsetDays < 0 ? '-' : '+'}${Math.abs(rel.offsetDays)}d`;

const range = (rel: Exclude<RelRange, string>) => ('nextDays' in rel ? `next ${rel.nextDays}d` : `past ${rel.pastDays}d`);

const WORD_RE = /^[^ \t\r\n()&|!#,[\]"=<>≤≥≠]+$/;
const LOOKS_SPECIAL = /^(-?\d|today[+-]|id:)/;

/** A bare word when it would parse back as the same word, otherwise a quoted string. */
function word(s: string): string {
  return WORD_RE.test(s) && !LOOKS_SPECIAL.test(s) && !(KEYWORDS as readonly string[]).includes(s) ? s : quote(s);
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

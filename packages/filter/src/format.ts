// AST → canonical text ([FILT-05], [FILT-06]). parse(format(ast)) returns the same (normalized) AST.
import {
  isAll, isAny, isCondition, isNot, isRelValue, isSql, isUnder, normalize,
  type Condition, type Filter, type Literal, type RelDate, type RelRange, type Value,
} from './ast';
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

const TAG_RE = /^[^ \t\r\n()&|!#,[\]"]+$/;

function condition(c: Condition, ctx: SchemaContext): string {
  const field = findField(ctx, c.field);
  if (!field) throw new Error(`Unknown field "${c.field}"`);
  const name = field.alias;
  if (field.type === 'status' && c.op === 'eq' && typeof c.value === 'string') return c.value;
  if ((field.name === 'inbox' || field.name === 'someday') && c.op === 'eq' && c.value === true) return field.name;
  if (field.type === 'tags' && c.op === 'contains' && typeof c.value === 'string' && TAG_RE.test(c.value)) return `#${c.value}`;
  switch (c.op) {
    case 'is_empty':
      return `no ${name}`;
    case 'not_empty':
      return `has ${name}`;
    case 'eq':
      return `${name} = ${value(c.value, field)}`;
    case 'neq':
      return `${name} != ${value(c.value, field)}`;
    case 'lt':
      return `${name} < ${value(c.value, field)}`;
    case 'lte':
      return `${name} <= ${value(c.value, field)}`;
    case 'gt':
      return `${name} > ${value(c.value, field)}`;
    case 'gte':
      return `${name} >= ${value(c.value, field)}`;
    case 'in':
      return `${name} in ${value(c.value, field)}`;
    case 'nin':
      return `${name} not in ${value(c.value, field)}`;
    case 'contains':
      return `${name} contains ${value(c.value, field)}`;
    case 'has_any':
    case 'has_all':
    case 'has_none':
      return `${name} ${c.op} ${value(c.value, field)}`;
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
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'number') return field.type === 'duration' ? duration(v) : String(v);
  if (field.type === 'select' || field.type === 'multi_select') {
    const options = field.property?.options ?? [];
    const option = options.find((o) => o.id === v);
    const unique = option && options.filter((o) => o.label.toLowerCase() === option.label.toLowerCase()).length === 1;
    return option && unique && option.label ? word(option.label) : `id:${quote(v)}`;
  }
  if (field.type === 'date' || field.type === 'timestamp' || field.type === 'time') return v;
  return word(v);
}

const duration = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h}h${m ? `${m}m` : ''}` : `${m}m`;
};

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

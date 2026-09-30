// AST → parameterized WHERE clause over tasks_v ([FILT-08], [FILT-09], [FILT-10], [FILT-16]).
import { isAll, isAny, isCondition, isNot, isSql, isUnder, type Condition, type Filter, type Literal, type NamedRelDate } from './ast';
import { resolveRelDate, type TimeContext } from './dates';
import { findField, isMultiValue, tasksViewColumns, type FieldInfo, type SchemaContext } from './fields';
import { dateBounds, optionRank } from './resolve';
import { checkReadOnlySql } from './validate';

/** SQL text with `?` placeholders, and the values to bind to them in order. */
export interface CompiledSql {
  sql: string;
  params: unknown[];
}

export type CompileContext = SchemaContext & TimeContext;

export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

/**
 * Compiles a filter to a boolean SQL expression over the columns of `tasks_v` (the view must be
 * in scope under that name). Every leaf is wrapped so it yields 0/1, never NULL, which keeps
 * `NOT` correct for empty values.
 */
export function compileFilter(filter: Filter, ctx: CompileContext): CompiledSql {
  const params: unknown[] = [];
  const bind = (v: unknown) => {
    params.push(typeof v === 'boolean' ? (v ? 1 : 0) : v);
    return '?';
  };
  const sql = compileNode(filter, ctx, bind);
  return { sql, params };
}

type Bind = (v: unknown) => string;

function compileNode(f: Filter, ctx: CompileContext, bind: Bind): string {
  if (isAll(f)) return f.all.length ? `(${f.all.map((c) => compileNode(c, ctx, bind)).join(' AND ')})` : '1';
  if (isAny(f)) return f.any.length ? `(${f.any.map((c) => compileNode(c, ctx, bind)).join(' OR ')})` : '0';
  if (isNot(f)) return `(NOT ${compileNode(f.not, ctx, bind)})`;
  if (isUnder(f)) {
    // Descendants through parent_id. UNION (not UNION ALL) stops at cycles ([TREE-08]).
    const sub = `SELECT id FROM (WITH RECURSIVE sub(id) AS (SELECT id FROM tasks_v WHERE parent_id = ${bind(f.under)} UNION SELECT v.id FROM tasks_v v JOIN sub ON v.parent_id = sub.id) SELECT id FROM sub)`;
    return f.includeSelf ? `(id = ${bind(f.under)} OR id IN (${sub}))` : `(id IN (${sub}))`;
  }
  if (isSql(f)) {
    // Never let an unverified fragment reach storage: Evolu can't recover from a failing query ([FILT-18]).
    const problem = checkReadOnlySql(f.sql, tasksViewColumns(ctx));
    if (problem) throw new Error(problem);
    return `coalesce((${bindDateNames(f.sql, ctx, bind)}), 0)`;
  }
  if (isCondition(f)) {
    const field = findField(ctx, f.field);
    if (!field) throw new Error(`Unknown field "${f.field}"`);
    return `coalesce(${leaf(f, field, ctx, bind)}, 0)`;
  }
  throw new Error(`Unknown filter node ${JSON.stringify(f)}`);
}

/**
 * [FILT-19] Replaces each named relative date (:today …) outside quotes with a bound parameter
 * holding that date, resolved now. The fragment was validated first, so every :name is known.
 */
function bindDateNames(sql: string, time: TimeContext, bind: Bind): string {
  let out = '';
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i] as string;
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let j = i + 1;
      while (j < sql.length && !(sql[j] === close && (close === ']' || sql[j + 1] !== close))) j += sql[j] === close ? 2 : 1;
      out += sql.slice(i, j + 1);
      i = j + 1;
    } else if (ch === ':' && /[A-Za-z_]/.test(sql[i + 1] ?? '')) {
      let j = i + 1;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j] as string)) j++;
      out += bind(resolveRelDate(sql.slice(i + 1, j) as NamedRelDate, time));
      i = j;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function leaf(c: Condition, field: FieldInfo, ctx: CompileContext, bind: Bind): string {
  const col = quoteIdent(field.name);
  const multi = isMultiValue(field.type);
  const list = () => (c.value as Literal[]).map(bind).join(', ');
  const values = () => c.value as Literal[];

  if (c.op === 'is_empty' || c.op === 'not_empty') {
    const empty = multi
      ? `(${col} IS NULL OR json_array_length(${col}) = 0)`
      : field.type === 'text' || field.type === 'long_text' || field.type === 'url'
        ? `(${col} IS NULL OR ${col} = '')`
        : `(${col} IS NULL)`;
    return c.op === 'is_empty' ? empty : `(NOT ${empty})`;
  }

  if (multi) {
    const each = `json_each(${col})`;
    switch (c.op) {
      case 'contains':
        return `EXISTS (SELECT 1 FROM ${each} WHERE value = ${bind(c.value)})`;
      case 'has_any':
        return values().length ? `EXISTS (SELECT 1 FROM ${each} WHERE value IN (${list()}))` : '0';
      case 'has_all':
        return values().length ? `(${values().map((v) => `EXISTS (SELECT 1 FROM ${each} WHERE value = ${bind(v)})`).join(' AND ')})` : '1';
      case 'has_none':
        return values().length ? `(NOT EXISTS (SELECT 1 FROM ${each} WHERE value IN (${list()})))` : '1';
      default:
        throw new Error(`"${c.op}" is not valid for ${field.alias}`);
    }
  }

  if (field.type === 'date' || field.type === 'timestamp') {
    const b = dateBounds(c, field, ctx);
    const parts = [
      ...(b.lo !== undefined ? [`${col} >= ${bind(b.lo)}`] : []),
      ...(b.hi !== undefined ? [`${col} < ${bind(b.hi)}`] : []),
    ];
    const inRange = `(${col} IS NOT NULL AND ${parts.join(' AND ')})`;
    return c.op === 'neq' ? `(NOT ${inRange})` : inRange;
  }

  if (field.type === 'select' && ['lt', 'lte', 'gt', 'gte'].includes(c.op)) {
    // Options are listed highest first: "priority >= P2" means rank <= rank(P2) ([FILT-03]).
    const rank = quoteIdent(`${field.name}__rank`);
    const r = bind(optionRank(field, c.value as Literal));
    const op = { gte: '<=', gt: '<', lte: '>=', lt: '>' }[c.op as 'lt' | 'lte' | 'gt' | 'gte'];
    return `(${rank} IS NOT NULL AND ${rank} ${op} ${r})`;
  }

  switch (c.op) {
    case 'eq':
      return `(${col} = ${bind(c.value)})`;
    case 'neq':
      return `(${col} IS NOT ${bind(c.value)})`;
    case 'lt':
      return `(${col} < ${bind(c.value)})`;
    case 'lte':
      return `(${col} <= ${bind(c.value)})`;
    case 'gt':
      return `(${col} > ${bind(c.value)})`;
    case 'gte':
      return `(${col} >= ${bind(c.value)})`;
    case 'in':
      return values().length ? `(${col} IN (${list()}))` : '0';
    case 'nin':
      return values().length ? `(${col} IS NULL OR ${col} NOT IN (${list()}))` : '1';
    case 'contains':
      return `(instr(lower(${col}), lower(${bind(c.value)})) > 0)`;
    default:
      throw new Error(`"${c.op}" is not valid for ${field.alias}`);
  }
}

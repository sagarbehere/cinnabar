// AST → parameterized WHERE clause over tasks_v ([FILT-08], [FILT-09], [FILT-10], [FILT-16]).
import {
  isAll,
  isAny,
  isCondition,
  isNot,
  isSql,
  isUnder,
  movesWithNow,
  type Condition,
  type Filter,
  type Literal,
  type Op,
  type NamedRelDate,
} from './ast';
import { resolveRelDate, type TimeContext } from './dates';
import {
  findField,
  instantColumnOf,
  isMultiValue,
  isTextType,
  rankColumn,
  tasksViewColumns,
  type FieldInfo,
  type SchemaContext,
} from './fields';
import { formSql, nowForms, nowInstant, nowTests, passesSql } from './now';
import { dateBounds, optionRank, type Bounds } from './resolve';
import { scanSql } from './sql';
import { checkReadOnlySql } from './validate';

/** SQL text with `?` placeholders, and the values to bind to them in order. */
export interface CompiledSql {
  sql: string;
  params: unknown[];
}

export type CompileContext = SchemaContext & TimeContext;

/** A name as SQL writes it, quoted, so any text is one name (R-08; signature `sql-ident-quote`). */
export const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

/** Text as an SQL string literal, for SQL that can't take a bound parameter (a projection, Show SQL; R-71, signature `sql-literal-quote`). */
export const quoteLiteral = (text: string) => `'${text.replace(/'/g, "''")}'`;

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
    // Descendants are the rows whose ancestors include the task: tasks_v is the one tree projection
    // (R-09), so a task in a cycle not yet repaired (no ancestors) is under nothing, as the evaluator says ([FILT-13]).
    // The quoted id is found in the JSON list as text: ids hold no quotes, so it matches whole entries only, and it
    // measured faster than json_each and than the old recursive walk (10,000 tasks, 2026-10-12).
    // coalesce: a task with no ancestors is under nothing, never "unknown", so `!under:` matches it ([FILT-13]).
    const below = `coalesce(instr(ancestor_ids, json_quote(${bind(f.under)})), 0) > 0`;
    return f.includeSelf ? `(id = ${bind(f.under)} OR ${below})` : `(${below})`;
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
 * [FILT-19] Replaces each named relative date (:today …) outside quotes with a bound parameter holding that date, and
 * :now with the instant `now` ([FILT-22]), resolved now. The fragment was validated first, so every :name is known.
 */
function bindDateNames(sql: string, time: TimeContext, bind: Bind): string {
  const valueOf = (name: string) => (name === 'now' ? nowInstant(time) : resolveRelDate(name as NamedRelDate, time));
  return scanSql(sql)
    .map((t) => (t.kind === 'param' && t.text.startsWith(':') ? bind(valueOf(t.text.slice(1))) : t.text))
    .join('');
}

/** A condition's list of literals, and that list bound as SQL's placeholders when it is asked for (binding in that order). */
function literalList(c: Condition, bind: Bind): { values: Literal[]; list: () => string } {
  const values = c.value as Literal[];
  return { values, list: () => values.map(bind).join(', ') };
}

function leaf(c: Condition, field: FieldInfo, ctx: CompileContext, bind: Bind): string {
  const col = quoteIdent(field.name);
  const multi = isMultiValue(field.type);
  const { values, list } = literalList(c, bind);

  if (c.op === 'is_empty' || c.op === 'not_empty') {
    const empty = multi
      ? `(${col} IS NULL OR json_array_length(${col}) = 0)`
      : isTextType(field.type)
        ? `(${col} IS NULL OR ${col} = '')`
        : `(${col} IS NULL)`;
    return c.op === 'is_empty' ? empty : `(NOT ${empty})`;
  }

  if (multi) return multiSql(c, field, bind);

  if (field.type === 'date' || field.type === 'timestamp') {
    return dateSql(c, field, ctx, bind);
  }

  if (comparesRank(field, c.op)) return rankSql(c, field, bind);

  if (foldsCase(field, c.op)) return foldedTextSql({ ...c, op: c.op as FoldedOp }, col, bind);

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
      return values.length ? `(${col} IN (${list()}))` : '0';
    case 'nin':
      return values.length ? `(${col} IS NULL OR ${col} NOT IN (${list()}))` : '1';
    case 'contains':
      return `(instr(lower(${col}), lower(${bind(c.value)})) > 0)`;
    default:
      throw new Error(`"${c.op}" is not valid for ${field.alias}`);
  }
}

/** [FILT-03] Whether a condition compares a select's options by their order (`<`, `<=`, `>`, `>=`). */
export const comparesRank = (field: Pick<FieldInfo, 'type'>, op: Op): boolean =>
  field.type === 'select' && ['lt', 'lte', 'gt', 'gte'].includes(op);

/** [FILT-03] Options are listed highest first: "priority >= P2" means rank <= rank(P2). */
function rankSql(c: Condition, field: FieldInfo, bind: Bind): string {
  const rank = quoteIdent(rankColumn(field.name));
  const r = bind(optionRank(field, c.value as Literal));
  const op = { gte: '<=', gt: '<', lte: '>=', lt: '>' }[c.op as 'lt' | 'lte' | 'gt' | 'gte'];
  return `(${rank} IS NOT NULL AND ${rank} ${op} ${r})`;
}

/** [FILT-29] ADR 227: the text comparisons that ignore case, A–Z only (SQLite's `lower()`; Unicode later, decision 4). */
export type FoldedOp = 'eq' | 'neq' | 'in' | 'nin';
const FOLDED_SQL: Record<FoldedOp, (folded: string, list: string, col: string) => string> = {
  eq: (f, l) => `(${f} = ${l})`,
  neq: (f, l) => `(${f} IS NOT ${l})`,
  in: (f, l) => (l ? `(${f} IN (${l}))` : '0'),
  nin: (f, l, col) => (l ? `(${col} IS NULL OR ${f} NOT IN (${l}))` : '1'),
};

/** [FILT-29] Whether a condition compares text ignoring case: a text field's `=`, `!=`, `in` or `not in`. */
export const foldsCase = (field: Pick<FieldInfo, 'type'>, op: Op): boolean =>
  isTextType(field.type) && Object.hasOwn(FOLDED_SQL, op);

/** [FILT-29] A text field's `=`, `!=`, `in` or `not in`, case folded on both sides. */
function foldedTextSql(c: Condition & { op: FoldedOp }, col: string, bind: Bind): string {
  const values = Array.isArray(c.value) ? (c.value as Literal[]) : [c.value as Literal];
  const list = values.map((v) => `lower(${bind(v)})`).join(', ');
  return FOLDED_SQL[c.op](`lower(${col})`, list, col);
}

/** A condition on a list (tags, a multi-select): whether it holds a value, any, all or none of a list. */
function multiSql(c: Condition, field: FieldInfo, bind: Bind): string {
  const each = `json_each(${quoteIdent(field.name)})`;
  const { values, list } = literalList(c, bind);
  switch (c.op) {
    case 'contains':
      return `EXISTS (SELECT 1 FROM ${each} WHERE value = ${bind(c.value)})`;
    case 'has_any':
      return values.length ? `EXISTS (SELECT 1 FROM ${each} WHERE value IN (${list()}))` : '0';
    case 'has_all':
      return values.length
        ? `(${values.map((v) => `EXISTS (SELECT 1 FROM ${each} WHERE value = ${bind(v)})`).join(' AND ')})`
        : '1';
    case 'has_none':
      return values.length ? `(NOT EXISTS (SELECT 1 FROM ${each} WHERE value IN (${list()})))` : '1';
    default:
      throw new Error(`"${c.op}" is not valid for ${field.alias}`);
  }
}

/** [FILT-22] [FILT-23] A condition on now: the first form of the field's value that is set, against its test (`nowForms`, `nowTests`). */
function nowSql(c: Condition, field: FieldInfo, ctx: CompileContext, bind: Bind): string {
  const tests = nowTests(c, ctx);
  const branches = nowForms(field).map((f) => {
    const set = f.columns.map((col) => `${quoteIdent(col)} IS NOT NULL`).join(' AND ');
    return `WHEN ${set} THEN ${passesSql(tests[f.test], formSql(f, quoteIdent), bind)}`;
  });
  return `(CASE ${branches.join(' ')} ELSE ${c.op === 'neq' ? 1 : 0} END)`; // [FILT-16] an empty value: only != matches
}

/** A date condition: the column within the condition's day bounds, `NOT` for `!=`; one on now, by `nowSql`. */
function dateSql(c: Condition, field: FieldInfo, ctx: CompileContext, bind: Bind): string {
  if (movesWithNow(c.value)) return nowSql(c, field, ctx, bind);
  const col = quoteIdent(field.name);
  const within = (column: string, b: Bounds) =>
    [
      `${column} IS NOT NULL`,
      ...(b.lo !== undefined ? [`${column} >= ${bind(b.lo)}`] : []),
      ...(b.hi !== undefined ? [`${column} < ${bind(b.hi)}`] : []),
    ].join(' AND ');
  const at = instantColumnOf(field);
  // [DATA-48] A fixed time's day is its instant's in the clock's zone: the instant against the day bounds' instants.
  const inRange =
    at === undefined
      ? `(${within(col, dateBounds(c, field, ctx))})`
      : `(CASE WHEN ${quoteIdent(at)} IS NOT NULL THEN (${within(quoteIdent(at), dateBounds(c, { ...field, type: 'timestamp' }, ctx))}) ELSE (${within(col, dateBounds(c, field, ctx))}) END)`;
  return c.op === 'neq' ? `(NOT ${inRange})` : inRange;
}

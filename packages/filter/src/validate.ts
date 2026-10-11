// Validation of a filter AST against the user's properties ([FILT-01], [FILT-11], [FILT-17]).
import {
  isAll, isAny, isCondition, isNot, isRelRange, isRelValue, isSql, isUnder, NAMED_REL_DATES,
  type Condition, type Filter, type Literal, type Value,
} from './ast';
import { isIsoDate } from './dates';
import { findField, isMultiValue, OPS_BY_TYPE, STATUS_VALUES, tasksViewColumns, type FieldInfo, type SchemaContext } from './fields';
import { scanSql, type SqlToken } from './sql';

export interface FilterIssue {
  message: string;
}

export function validateFilter(filter: Filter, ctx: SchemaContext): FilterIssue[] {
  const issues: FilterIssue[] = [];
  const visit = (f: Filter): void => {
    if (isAll(f)) f.all.forEach(visit);
    else if (isAny(f)) {
      if (f.any.length === 0) issues.push({ message: 'An "any" group needs at least one condition.' });
      f.any.forEach(visit);
    } else if (isNot(f)) visit(f.not);
    else if (isUnder(f)) {
      if (typeof f.under !== 'string' || !f.under) issues.push({ message: '"under" needs a task id.' });
    } else if (isSql(f)) {
      const problem = checkReadOnlySql(f.sql, tasksViewColumns(ctx));
      if (problem) issues.push({ message: problem });
    } else if (isCondition(f)) issues.push(...validateCondition(f, ctx));
    else issues.push({ message: `Unknown filter node ${JSON.stringify(f)}.` });
  };
  visit(filter);
  return issues;
}

function validateCondition(c: Condition, ctx: SchemaContext): FilterIssue[] {
  const field = findField(ctx, c.field);
  if (!field || field.name !== c.field) {
    // The AST stores canonical names; aliases are only for the text syntax.
    return [{ message: field ? `Use "${field.name}", not "${c.field}".` : `Unknown field "${c.field}".` }];
  }
  if (!OPS_BY_TYPE[field.type].includes(c.op)) {
    return [{ message: `"${c.op}" can't be used with ${field.alias} (${field.type}).` }];
  }
  const problem = valueProblem(field, c.op, c.value);
  return problem ? [{ message: problem }] : [];
}

function valueProblem(field: FieldInfo, op: Condition['op'], value: Value | undefined): string | null {
  if (op === 'is_empty' || op === 'not_empty') return value === undefined ? null : `"${op}" takes no value.`;
  if (value === undefined) return `"${op}" on ${field.alias} needs a value.`;

  if (op === 'within') {
    return isRelValue(value) && isRelRange(value.rel) && rangeOk(value.rel) ? null : `"within" needs a range such as this_week or next 7d.`;
  }
  const listOps = ['in', 'nin', 'has_any', 'has_all', 'has_none'];
  if (listOps.includes(op)) {
    if (!Array.isArray(value)) return `"${op}" needs a list.`;
    for (const v of value) {
      const p = elementProblem(field, v);
      if (p) return p;
    }
    return null;
  }
  if (Array.isArray(value)) return `"${op}" takes a single value.`;
  if (isRelValue(value)) {
    if (field.type !== 'date' && field.type !== 'timestamp') return `${field.alias} doesn't take relative dates.`;
    return !isRelRange(value.rel) && relDateOk(value.rel) ? null : `Use "within" for ranges.`;
  }
  if (op === 'contains' && !isMultiValue(field.type)) {
    return typeof value === 'string' ? null : `"contains" needs text.`;
  }
  return elementProblem(field, value);
}

const relDateOk = (rel: Exclude<Value, Literal | Literal[]>['rel']) =>
  typeof rel === 'string' || ('offsetDays' in rel && Number.isInteger(rel.offsetDays));
const rangeOk = (rel: Exclude<Value, Literal | Literal[]>['rel']) =>
  typeof rel === 'string' ||
  ('nextDays' in rel && Number.isInteger(rel.nextDays) && rel.nextDays >= 0) ||
  ('pastDays' in rel && Number.isInteger(rel.pastDays) && rel.pastDays >= 0);

function elementProblem(field: FieldInfo, v: Literal): string | null {
  switch (field.type) {
    case 'text':
    case 'long_text':
    case 'url':
      return typeof v === 'string' ? null : `${field.alias} needs text.`;
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? null : `${field.alias} needs a number.`;
    case 'duration':
      return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? null : `${field.alias} needs a duration such as 45m or 1h30m.`;
    case 'date':
    case 'timestamp':
      return isIsoDate(v) ? null : `${field.alias} needs a date (YYYY-MM-DD) or a relative date.`;
    case 'time':
      return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? null : `${field.alias} needs a time (HH:MM).`;
    case 'boolean':
      return typeof v === 'boolean' ? null : `${field.alias} needs true or false.`;
    case 'status':
      return (STATUS_VALUES as readonly Literal[]).includes(v) ? null : `Status is open or done.`;
    case 'tags':
      // [DATA-08] lowercase, no leading "#", no surrounding whitespace.
      return typeof v === 'string' && v !== '' && v === v.trim() && !v.startsWith('#') && v === v.toLowerCase()
        ? null
        : `Tags are lowercase, without a leading "#".`;
    case 'select':
    case 'multi_select': {
      const options = field.property?.options ?? [];
      return typeof v === 'string' && options.some((o) => o.id === v) ? null : `Unknown option for ${field.alias}.`;
    }
    case 'parent':
      return `${field.alias} only supports "no" and "has".`;
  }
}

// ---------------------------------------------------------------------------
// [FILT-11] Raw SQL fragments: one read-only expression.

const FORBIDDEN_KEYWORDS = new Set([
  'insert', 'update', 'delete', 'upsert', 'drop', 'create', 'alter', 'attach', 'detach', 'pragma',
  'vacuum', 'reindex', 'analyze', 'begin', 'commit', 'rollback', 'savepoint', 'release', 'transaction',
  'load_extension', 'returning', 'into',
]);

// [FILT-18] What a fragment may name besides tasks_v columns.
const SQL_KEYWORDS = new Set([
  'and', 'or', 'not', 'null', 'is', 'in', 'like', 'glob', 'between', 'case', 'when', 'then', 'else', 'end', 'exists',
  'select', 'from', 'where', 'as', 'distinct', 'escape', 'collate', 'cast', 'true', 'false', 'group', 'by', 'having',
  'order', 'asc', 'desc', 'limit', 'offset', 'join', 'on', 'left', 'inner', 'cross', 'using', 'union', 'all', 'intersect',
  'except', 'nocase', 'binary', 'rtrim', 'integer', 'int', 'text', 'real', 'blob', 'numeric', 'current_date',
  'current_time', 'current_timestamp', 'isnull', 'notnull', 'nulls', 'first', 'last',
]);
const SQL_FUNCTIONS = new Set([
  'abs', 'char', 'coalesce', 'concat', 'concat_ws', 'format', 'glob', 'hex', 'ifnull', 'iif', 'instr', 'length', 'like',
  'likelihood', 'likely', 'lower', 'ltrim', 'max', 'min', 'nullif', 'octet_length', 'printf', 'quote', 'random', 'replace',
  'round', 'rtrim', 'sign', 'substr', 'substring', 'trim', 'typeof', 'unhex', 'unicode', 'unlikely', 'upper',
  'avg', 'count', 'group_concat', 'string_agg', 'sum', 'total',
  'date', 'time', 'datetime', 'julianday', 'unixepoch', 'strftime', 'timediff',
  'json', 'json_array', 'json_array_length', 'json_extract', 'json_insert', 'json_object', 'json_patch', 'json_remove',
  'json_replace', 'json_set', 'json_type', 'json_valid', 'json_quote', 'json_group_array', 'json_group_object', 'json_each',
  'json_tree', 'acos', 'asin', 'atan', 'atan2', 'ceil', 'ceiling', 'cos', 'exp', 'floor', 'ln', 'log', 'log10', 'log2', 'mod',
  'pi', 'pow', 'power', 'sin', 'sqrt', 'tan', 'trunc', 'exists',
]);
const JSON_EACH_COLUMNS = new Set(['key', 'value', 'type', 'atom', 'parent', 'fullkey', 'path', 'json_each', 'json_tree', 'tasks_v']);

/** A name a fragment uses: a column, or a function when called. */
interface UsedName {
  name: string;
  isCall: boolean;
}

/** What a token says about the fragment as a whole: a problem, or nothing. */
function tokenProblem(t: SqlToken): string | null {
  if (t.kind === 'unterminated') return 'Unterminated quote in the SQL fragment.';
  if (t.kind === 'comment') return 'Comments are not allowed in the SQL fragment.';
  if (t.text === ';') return 'The SQL fragment must be a single expression (no ";").';
  if (t.kind !== 'param') return null;
  // [FILT-19] The named relative dates (:today …) are the only parameters a fragment may use.
  if (!t.text.startsWith(':')) return 'Parameters are not allowed in the SQL fragment.';
  const name = t.text.slice(1);
  return (NAMED_REL_DATES as readonly string[]).includes(name)
    ? null
    : `Unknown date ":${name}". Fragments can use ${NAMED_REL_DATES.map((n) => `:${n}`).join(', ')}.`;
}

/** A bare word's problem: a write, or WITH. */
function wordProblem(word: string): string | null {
  if (FORBIDDEN_KEYWORDS.has(word)) return `"${word.toUpperCase()}" is not allowed in a read-only filter.`;
  return word === 'with' || word === 'recursive' ? '"WITH" is not allowed in a filter fragment.' : null;
}

/** Whether the next token that isn't a space opens a call. */
function calls(tokens: readonly SqlToken[], i: number): boolean {
  let j = i + 1;
  while (tokens[j]?.kind === 'other' && /\s/.test(tokens[j]?.text ?? '')) j++;
  return tokens[j]?.text === '(';
}

/** The fragment's names and aliases, or its first problem. */
function namesIn(tokens: readonly SqlToken[]): { names: UsedName[]; aliases: Set<string> } | string {
  const aliases = new Set<string>();
  const names: UsedName[] = [];
  let previousWord = '';
  let depth = 0;
  for (const [i, t] of tokens.entries()) {
    const problem = tokenProblem(t);
    if (problem) return problem;
    if (t.kind === 'name' && t.quoted) {
      if (previousWord === 'as') aliases.add(t.name.toLowerCase());
      else names.push({ name: t.name, isCall: false });
      previousWord = '';
    } else if (t.kind === 'name') {
      const word = t.name.toLowerCase();
      const bad = wordProblem(word);
      if (bad) return bad;
      if (previousWord === 'as' && !SQL_KEYWORDS.has(word)) aliases.add(word);
      else if (!SQL_KEYWORDS.has(word)) names.push({ name: word, isCall: calls(tokens, i) });
      previousWord = word;
    } else if (t.kind === 'other') {
      if (t.text === '(') depth++;
      if (t.text === ')' && --depth < 0) return 'Unbalanced parentheses in the SQL fragment.';
      if (!/\s/.test(t.text)) previousWord = '';
    } else if (t.kind === 'param') previousWord = '';
  }
  return depth === 0 ? { names, aliases } : 'Unbalanced parentheses in the SQL fragment.';
}

/**
 * Returns a problem description, or null if the fragment is an acceptable read-only expression
 * ([FILT-11]). With `columns`, every identifier and function must also be known ([FILT-18]).
 */
export function checkReadOnlySql(sql: string, columns?: ReadonlySet<string>): string | null {
  if (!sql.trim()) return 'The SQL fragment is empty.';
  const found = namesIn(scanSql(sql));
  if (typeof found === 'string') return found;
  if (columns) {
    const known = new Set([...columns].map((c) => c.toLowerCase()));
    for (const { name, isCall } of found.names) {
      const n = name.toLowerCase();
      if (isCall ? SQL_FUNCTIONS.has(n) : known.has(n) || found.aliases.has(n) || JSON_EACH_COLUMNS.has(n)) continue;
      return isCall ? `Unknown SQL function "${name}".` : `Unknown column "${name}"; fragments can use the columns of tasks_v.`;
    }
  }
  return null;
}

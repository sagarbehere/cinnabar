// Validation of a filter AST against the user's properties ([FILT-01], [FILT-11], [FILT-17]).
import {
  isAll, isAny, isCondition, isNot, isRelRange, isRelValue, isSql, isUnder, NAMED_REL_DATES,
  type Condition, type Filter, type Literal, type Value,
} from './ast';
import { isIsoDate } from './dates';
import { findField, isMultiValue, OPS_BY_TYPE, STATUS_VALUES, tasksViewColumns, type FieldInfo, type SchemaContext } from './fields';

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

/**
 * Returns a problem description, or null if the fragment is an acceptable read-only expression
 * ([FILT-11]). With `columns`, every identifier and function must also be known ([FILT-18]).
 */
export function checkReadOnlySql(sql: string, columns?: ReadonlySet<string>): string | null {
  if (!sql.trim()) return 'The SQL fragment is empty.';
  const aliases = new Set<string>();
  const names: { name: string; isCall: boolean }[] = [];
  let previousWord = '';
  let depth = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i] as string;
    const next = sql[i + 1];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      let j = i + 1;
      for (;;) {
        if (j >= sql.length) return 'Unterminated quote in the SQL fragment.';
        if (sql[j] === close) {
          if (close !== ']' && sql[j + 1] === close) j += 2; // doubled quote escapes itself
          else break;
        } else j++;
      }
      if (ch !== "'") {
        // A quoted identifier.
        const name = sql.slice(i + 1, j).replace(ch === '[' ? /(?!)/ : new RegExp(`${close}${close}`, 'g'), close);
        if (previousWord === 'as') aliases.add(name.toLowerCase());
        else names.push({ name, isCall: false });
        previousWord = '';
      }
      i = j + 1;
      continue;
    }
    if (ch === ';') return 'The SQL fragment must be a single expression (no ";").';
    if ((ch === '-' && next === '-') || (ch === '/' && next === '*')) return 'Comments are not allowed in the SQL fragment.';
    // [FILT-19] The named relative dates (:today …) are the only parameters a fragment may use.
    if (ch === ':' && /[A-Za-z_]/.test(next ?? '')) {
      let j = i + 1;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j] as string)) j++;
      const name = sql.slice(i + 1, j);
      if (!(NAMED_REL_DATES as readonly string[]).includes(name)) {
        return `Unknown date ":${name}". Fragments can use ${NAMED_REL_DATES.map((n) => `:${n}`).join(', ')}.`;
      }
      previousWord = '';
      i = j;
      continue;
    }
    if (ch === '?' || ((ch === '@' || ch === '$') && /[A-Za-z_]/.test(next ?? ''))) {
      return 'Parameters are not allowed in the SQL fragment.';
    }
    if (ch === '(') depth++;
    if (ch === ')' && --depth < 0) return 'Unbalanced parentheses in the SQL fragment.';
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < sql.length && /[A-Za-z0-9_]/.test(sql[j] as string)) j++;
      const word = sql.slice(i, j).toLowerCase();
      if (FORBIDDEN_KEYWORDS.has(word)) return `"${word.toUpperCase()}" is not allowed in a read-only filter.`;
      if (word === 'with' || word === 'recursive') return '"WITH" is not allowed in a filter fragment.';
      let k = j;
      while (k < sql.length && /\s/.test(sql[k] as string)) k++;
      if (previousWord === 'as' && !SQL_KEYWORDS.has(word)) aliases.add(word);
      else if (!SQL_KEYWORDS.has(word)) names.push({ name: word, isCall: sql[k] === '(' });
      previousWord = word;
      i = j;
      continue;
    }
    if (!/\s/.test(ch)) previousWord = '';
    i++;
  }
  if (depth !== 0) return 'Unbalanced parentheses in the SQL fragment.';
  if (columns) {
    const known = new Set([...columns].map((c) => c.toLowerCase()));
    for (const { name, isCall } of names) {
      const n = name.toLowerCase();
      if (isCall ? SQL_FUNCTIONS.has(n) : known.has(n) || aliases.has(n) || JSON_EACH_COLUMNS.has(n)) continue;
      return isCall ? `Unknown SQL function "${name}".` : `Unknown column "${name}"; fragments can use the columns of tasks_v.`;
    }
  }
  return null;
}

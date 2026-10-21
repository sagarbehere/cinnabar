// Validation of a filter AST against the user's properties ([FILT-01], [FILT-11], [FILT-17]).
import {
  isAll, isAny, isCondition, isNot, isRelDate, isRelRange, isRelValue, isSql, isUnder, LIST_OPS, NAMED_REL_DATES,
  type Condition, type Filter, type Literal, type Value,
} from './ast';
import { findField, isMultiValue, OPS_BY_TYPE, tasksViewColumns, typeLabel, type FieldInfo, type SchemaContext } from './fields';
import { literalProblem } from './literals';
import { scanSql, type SqlToken } from './sql';
import { sqlGrammarProblem, type SqlColumns } from './sql-grammar';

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
    // [FILT-17] [FILT-16] A yes/no is never empty: not set reads as no (ADR 071).
    if (field.type === 'boolean') return [{ message: `A yes/no is never empty: use \`!${field.alias}\`.` }];
    return [{ message: `"${c.op}" can't be used with ${field.alias} (${typeLabel(field.type, 'hint')}).` }]; // R-135: the type's word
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
  if (LIST_OPS.includes(op)) {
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
    if (isRelRange(value.rel)) return `Use "within" for ranges.`;
    return isRelDate(value.rel) ? null : `${field.alias} needs a date (YYYY-MM-DD) or a relative date such as today or today+3d.`;
  }
  if (op === 'contains' && !isMultiValue(field.type)) {
    return typeof value === 'string' ? null : `"contains" needs text.`;
  }
  return elementProblem(field, value);
}

const rangeOk = (rel: Exclude<Value, Literal | Literal[]>['rel']) =>
  typeof rel === 'string' ||
  ('nextDays' in rel && Number.isInteger(rel.nextDays) && rel.nextDays >= 0) ||
  ('pastDays' in rel && Number.isInteger(rel.pastDays) && rel.pastDays >= 0);

function elementProblem(field: FieldInfo, v: Literal): string | null {
  if (field.type === 'parent') return `${field.alias} only supports "no" and "has".`;
  const needs = literalProblem(field.type, v, field.property?.options ?? []);
  if (!needs) return null;
  // A filter may also compare a date with a relative one (today, next 7d), checked before it gets here.
  return `${field.alias} needs ${needs}${field.type === 'date' || field.type === 'timestamp' ? ' or a relative date' : ''}.`;
}

// ---------------------------------------------------------------------------
// [FILT-11] Raw SQL fragments: one read-only expression.

const FORBIDDEN_KEYWORDS = new Set([
  'insert', 'update', 'delete', 'upsert', 'drop', 'create', 'alter', 'attach', 'detach', 'pragma',
  'vacuum', 'reindex', 'analyze', 'begin', 'commit', 'rollback', 'savepoint', 'release', 'transaction',
  'load_extension', 'returning', 'into',
]);

/** What a token says about the fragment as a whole: a problem, or nothing. */
function tokenProblem(t: SqlToken): string | null {
  if (t.kind === 'unterminated') return 'Unterminated quote in the SQL fragment.';
  if (t.kind === 'comment') return 'Comments are not allowed in the SQL fragment.';
  if (t.text === ';') return 'The SQL fragment must be a single expression (no ";").';
  if (t.kind === 'name' && !t.quoted) return wordProblem(t.name.toLowerCase());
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

/** The fragment's first problem with its tokens or brackets, or null. */
function shapeProblem(tokens: readonly SqlToken[]): string | null {
  let depth = 0;
  for (const t of tokens) {
    const problem = tokenProblem(t);
    if (problem) return problem;
    if (t.text === '(' && t.kind === 'other') depth++;
    if (t.text === ')' && t.kind === 'other' && --depth < 0) return 'Unbalanced parentheses in the SQL fragment.';
  }
  return depth === 0 ? null : 'Unbalanced parentheses in the SQL fragment.';
}

/**
 * Returns a problem description, or null if the fragment is a read-only expression SQLite will run over
 * tasks_v ([FILT-11], [FILT-18], ADR 094): its tokens and brackets, then its grammar, which also finds each name it uses.
 */
export function checkReadOnlySql(sql: string, columns: SqlColumns): string | null {
  if (!sql.trim()) return 'The SQL fragment is empty.';
  const tokens = scanSql(sql);
  const problem = shapeProblem(tokens);
  if (problem) return problem;
  return sqlGrammarProblem(tokens, columns);
}

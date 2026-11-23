// Validation of a filter AST against the user's properties ([FILT-01], [FILT-11], [FILT-17]).
import {
  isAll,
  isAny,
  isCondition,
  isNot,
  isRelDate,
  isRelNow,
  isRelRange,
  isRelValue,
  isSql,
  isUnder,
  LIST_OPS,
  SQL_PARAM_NAMES,
  type Condition,
  type DateUnit,
  type Filter,
  type Literal,
  type RelNow,
  type Value,
} from './ast';
import {
  findField,
  isMultiValue,
  OPS_BY_TYPE,
  tasksViewColumns,
  typeLabel,
  type FieldInfo,
  type SchemaContext,
} from './fields';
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

  if (op === 'within') return withinProblem(value);
  if (LIST_OPS.includes(op)) {
    if (!Array.isArray(value)) return `"${op}" needs a list.`;
    for (const v of value) {
      const p = elementProblem(field, v);
      if (p) return p;
    }
    return null;
  }
  if (Array.isArray(value)) return `"${op}" takes a single value.`;
  if (isRelValue(value)) return relProblem(field, op, value.rel);
  if (op === 'contains' && !isMultiValue(field.type)) {
    return typeof value === 'string' ? null : `"contains" needs text.`;
  }
  return elementProblem(field, value);
}

/** [FILT-22] How far from now a filter may reach, either way: ten years (a typed `now+99999999h` has no date at all). */
const MAX_NOW_MINUTES = 10 * 366 * 24 * 60;
const hoursOk = (n: number) => Number.isInteger(n) && n >= 1 && n * 60 <= MAX_NOW_MINUTES;

/** [FILT-26] How far from today a date or a span may reach, either way, in each unit: ten years, as `now` ([FILT-22]). */
const MAX_UNITS: Record<DateUnit, number> = { d: 10 * 366, w: Math.floor((10 * 366) / 7), m: 10 * 12, y: 10 };
const unitsOk = (n: number, unit: DateUnit) => Number.isInteger(n) && Math.abs(n) <= MAX_UNITS[unit];
/** [FILT-26] What a date moved too far says. */
const TOO_FAR = 'A date can be moved by at most ten years.';

type Rel = Exclude<Value, Literal | Literal[]>['rel'];

/** [FILT-25] [FILT-26] A span counted from today: its count and unit (`next 7d`, `past 2w`); null for any other value. */
function spanCount(rel: Rel): [unknown, DateUnit] | null {
  if (typeof rel !== 'object') return null;
  if ('nextDays' in rel) return [rel.nextDays, 'd'];
  if ('pastDays' in rel) return [rel.pastDays, 'd'];
  if ('next' in rel) return [rel.next, rel.unit];
  return 'past' in rel ? [rel.past, rel.unit] : null;
}

const countOk = ([n, unit]: [unknown, DateUnit]) => typeof n === 'number' && n >= 0 && unitsOk(n, unit);

const rangeOk = (rel: Rel) => {
  if (typeof rel === 'string') return true;
  const count = spanCount(rel);
  if (count) return countOk(count);
  return ('nextHours' in rel && hoursOk(rel.nextHours)) || ('pastHours' in rel && hoursOk(rel.pastHours));
};

const WITHIN_NEEDS = `"within" needs a range such as this week, next 7d or next 3h.`;

/** `within`'s value: a span, whole and near enough; a count past ten years says so ([FILT-26]). */
function withinProblem(value: Value): string | null {
  if (!isRelValue(value) || !isRelRange(value.rel)) return WITHIN_NEEDS;
  if (rangeOk(value.rel)) return null;
  const count = spanCount(value.rel);
  return count && Number.isInteger(count[0]) && (count[0] as number) > 0 ? TOO_FAR : WITHIN_NEEDS;
}

/** A relative value: a date or timestamp's, a single date or now ([FILT-22]), a range going with "within". */
function relProblem(
  field: FieldInfo,
  op: Condition['op'],
  rel: Exclude<Value, Literal | Literal[]>['rel'],
): string | null {
  if (field.type !== 'date' && field.type !== 'timestamp') return `${field.alias} doesn't take relative dates.`;
  if (isRelRange(rel)) return `Use "within" for ranges.`;
  if (isRelNow(rel)) return nowProblem(field, op, rel);
  if (!isRelDate(rel)) return `${field.alias} needs a date (YYYY-MM-DD) or a relative date such as today or today+3d.`;
  if (typeof rel === 'object' && 'offsetDays' in rel && !unitsOk(rel.offsetDays, 'd')) return TOO_FAR;
  return typeof rel === 'object' && 'offset' in rel && !unitsOk(rel.offset, rel.unit) ? TOO_FAR : null;
}

/** [FILT-22] `now` is compared by =, !=, <, <=, >, >=, at most ten years away. */
function nowProblem(field: FieldInfo, op: Condition['op'], rel: RelNow): string | null {
  if (!['eq', 'neq', 'lt', 'lte', 'gt', 'gte'].includes(op))
    return `${field.alias} is compared with now by =, !=, <, <=, > or >=.`;
  return rel === 'now' || Math.abs(rel.nowMinutes) <= MAX_NOW_MINUTES ? null : 'Now can be moved by at most ten years.';
}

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
  'insert',
  'update',
  'delete',
  'upsert',
  'drop',
  'create',
  'alter',
  'attach',
  'detach',
  'pragma',
  'vacuum',
  'reindex',
  'analyze',
  'begin',
  'commit',
  'rollback',
  'savepoint',
  'release',
  'transaction',
  'load_extension',
  'returning',
  'into',
]);

/** What a token says about the fragment as a whole: a problem, or nothing. */
function tokenProblem(t: SqlToken): string | null {
  if (t.kind === 'unterminated') return 'Unterminated quote in the SQL fragment.';
  if (t.kind === 'comment') return 'Comments are not allowed in the SQL fragment.';
  if (t.text === ';') return 'The SQL fragment must be a single expression (no ";").';
  if (t.kind === 'name' && !t.quoted) return wordProblem(t.name.toLowerCase());
  if (t.kind !== 'param') return null;
  // [FILT-19] The named relative dates (:today …) and :now are the only parameters a fragment may use.
  if (!t.text.startsWith(':')) return 'Parameters are not allowed in the SQL fragment.';
  const name = t.text.slice(1);
  return (SQL_PARAM_NAMES as readonly string[]).includes(name)
    ? null
    : `Unknown date ":${name}". Fragments can use ${SQL_PARAM_NAMES.map((n) => `:${n}`).join(', ')}.`;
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

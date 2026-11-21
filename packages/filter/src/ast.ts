// The stored form of a filter (docs/spec/filters.md → AST).

export type TaskId = string;

export type Filter =
  | { all: Filter[] }
  | { any: Filter[] }
  | { not: Filter }
  | Condition
  | { under: TaskId; includeSelf?: boolean }
  | { sql: string };

export interface Condition {
  field: FieldRef;
  op: Op;
  value?: Value;
}

/** A built-in field name (e.g. `do_date`) or a custom property key. */
type FieldRef = string;

export type Op =
  | 'eq'
  | 'neq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte'
  | 'in'
  | 'nin'
  | 'contains'
  | 'has_any'
  | 'has_all'
  | 'has_none'
  | 'is_empty'
  | 'not_empty'
  | 'within';

/** The operators whose value is a list. */
export const LIST_OPS: readonly Op[] = ['in', 'nin', 'has_any', 'has_all', 'has_none'];

export type Literal = string | number | boolean;
export type Value = Literal | Literal[] | { rel: RelDate | RelRange | RelNow };

export const NAMED_REL_DATES = [
  'today',
  'tomorrow',
  'yesterday',
  'start_of_week',
  'end_of_week',
  'start_of_month',
  'end_of_month',
] as const;
export type NamedRelDate = (typeof NAMED_REL_DATES)[number];
export type RelDate = NamedRelDate | { offsetDays: number };
/** A relative date a stored value may hold: a named one, or a whole number of days from today. */
export const isRelDate = (rel: unknown): rel is RelDate =>
  (NAMED_REL_DATES as readonly unknown[]).includes(rel) ||
  (oneKey(rel, ['offsetDays']) && Number.isInteger((rel as { offsetDays: unknown }).offsetDays));

export const NAMED_REL_RANGES = ['this_week', 'next_week', 'this_month'] as const;
type NamedRelRange = (typeof NAMED_REL_RANGES)[number];
/** [FILT-22] `next 3h` and `past 3h` are spans of hours from now; `next 7d` and `past 7d` spans of days from today. */
export type RelRange = NamedRelRange | { nextDays: number } | { pastDays: number } | HourRange;
export type HourRange = { nextHours: number } | { pastHours: number };
/** A span of days, resolved against today (`resolveRelRange`). */
export type DayRange = Exclude<RelRange, HourRange>;
/** [FILT-22] `now`, or now moved by a whole number of minutes (`now+3h` is 180, `now-30m` is -30). */
export type RelNow = 'now' | { nowMinutes: number };
/** A `now` a stored value may hold. */
export const isRelNow = (rel: unknown): rel is RelNow =>
  rel === 'now' || (oneKey(rel, ['nowMinutes']) && Number.isInteger((rel as { nowMinutes: unknown }).nowMinutes));
/** [FILT-22] A span of hours from now (`next 3h`, `past 3h`), not of days. */
export const isHourRange = (rel: RelRange): rel is HourRange =>
  typeof rel === 'object' && ('nextHours' in rel || 'pastHours' in rel);

export const isAll = (f: Filter): f is { all: Filter[] } => 'all' in f;
export const isAny = (f: Filter): f is { any: Filter[] } => 'any' in f;
export const isNot = (f: Filter): f is { not: Filter } => 'not' in f;
export const isUnder = (f: Filter): f is { under: TaskId; includeSelf?: boolean } => 'under' in f;
export const isSql = (f: Filter): f is { sql: string } => 'sql' in f;
export const isCondition = (f: Filter): f is Condition => 'field' in f;

/** Every operator, once: the type holds it to the `Op` union, so an operator added there is added here too. */
const OP_SET = {
  eq: true,
  neq: true,
  lt: true,
  lte: true,
  gt: true,
  gte: true,
  in: true,
  nin: true,
  contains: true,
  has_any: true,
  has_all: true,
  has_none: true,
  is_empty: true,
  not_empty: true,
  within: true,
} as const satisfies Record<Op, true>;
const OPS: readonly string[] = Object.keys(OP_SET);
/**
 * R-403: whether a stored relative value is an object with exactly one key, one of `keys`: the one reading of its kind
 * every reader shares (a span with two keys would be validated, shown and run as different spans).
 */
const oneKey = (v: unknown, keys: readonly string[]): boolean => {
  if (!isRecord(v)) return false;
  const own = Object.keys(v);
  return own.length === 1 && keys.includes(own[0] as string);
};

/** A JSON object (not an array): what a stored shape's reader asks first. */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isLiteral = (v: unknown): v is Literal =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));
const isValue = (v: unknown): v is Value =>
  isLiteral(v) ||
  (Array.isArray(v) && v.every(isLiteral)) ||
  (isRecord(v) && (typeof v.rel === 'string' || isRecord(v.rel)));
const isCount = (v: unknown, n: number) => isRecord(v) && Object.keys(v).length === n;

/**
 * Whether a stored value has a filter's form (B-04, lesson 6): what every walk of a filter can take without
 * throwing. Whether its fields, operators and values make sense is `validateFilter`'s question, not this one.
 */
export function isFilter(v: unknown): v is Filter {
  if (!isRecord(v)) return false;
  const one = ONE_KEY_FORMS.find(([key]) => key in v);
  if (one) return isCount(v, 1) && one[1](v[one[0]]);
  if ('under' in v)
    return typeof v.under === 'string' && (v.includeSelf === undefined || typeof v.includeSelf === 'boolean');
  return (
    typeof v.field === 'string' &&
    typeof v.op === 'string' &&
    OPS.includes(v.op) &&
    (v.value === undefined || isValue(v.value))
  );
}
/** The forms that are one key: a group, a negation, raw SQL. */
const ONE_KEY_FORMS: readonly (readonly [string, (v: unknown) => boolean])[] = [
  ['all', (v) => Array.isArray(v) && v.every(isFilter)],
  ['any', (v) => Array.isArray(v) && v.every(isFilter)],
  ['not', (v) => isFilter(v)],
  ['sql', (v) => typeof v === 'string'],
];

/** A filter's leaves: what it tests, as opposed to how it combines tests. */
export type FilterLeaf = Condition | { under: TaskId; includeSelf?: boolean } | { sql: string };

/**
 * The filter's leaves (conditions, `under:` and raw SQL), in order, whatever groups and negations hold
 * them: the one walk for every question about what a filter names (R-08). Code that needs what the
 * groups mean (compiling, evaluating, inverting, formatting) walks the tree itself.
 */
export function filterLeaves(f: Filter): FilterLeaf[] {
  if (isAll(f)) return f.all.flatMap(filterLeaves);
  if (isAny(f)) return f.any.flatMap(filterLeaves);
  if (isNot(f)) return filterLeaves(f.not);
  return [f as FilterLeaf];
}

/** The filter with each leaf replaced by `map(leaf)`, its groups and negations kept (R-08). */
export function mapFilterLeaves(f: Filter, map: (leaf: FilterLeaf) => Filter): Filter {
  if (isAll(f)) return { all: f.all.map((x) => mapFilterLeaves(x, map)) };
  if (isAny(f)) return { any: f.any.map((x) => mapFilterLeaves(x, map)) };
  if (isNot(f)) return { not: mapFilterLeaves(f.not, map) };
  return map(f as FilterLeaf);
}

/** Whether a raw SQL node appears anywhere in the filter ([INV-17]): a walk of the tree, never a text search (R-05). */
export const hasRawSql = (f: Filter): boolean => filterLeaves(f).some(isSql);

export const isRelValue = (v: Value | undefined): v is { rel: RelDate | RelRange | RelNow } =>
  isRecord(v) && 'rel' in v;

export const isRelRange = (rel: RelDate | RelRange | RelNow): rel is RelRange =>
  typeof rel === 'string' ? (NAMED_REL_RANGES as readonly string[]).includes(rel) : oneKey(rel, RANGE_KEYS);

/** R-403: the keys a stored span may have, one of them alone: two would be read by each reader as another. */
const RANGE_KEYS = ['nextDays', 'pastDays', 'nextHours', 'pastHours'];

/** [FILT-22] Whether a condition's value moves with `now`: `now`, `now±N`, or a span of hours. */
export const movesWithNow = (v: Value | undefined): boolean =>
  isRelValue(v) && (isRelNow(v.rel) || (isRelRange(v.rel) && isHourRange(v.rel)));

/** [FILT-19] The parameters a raw SQL fragment may use: the named relative dates, and `:now` ([FILT-22]). */
export const SQL_PARAM_NAMES = [...NAMED_REL_DATES, 'now'] as const;

/**
 * Canonical shape: nested groups of the same kind are flattened, one-element groups are
 * replaced by their element, and `{all: []}` inside `all` disappears. Parsing always returns
 * a normalized filter, and formatting expects one.
 */
export function normalize(f: Filter): Filter {
  if (isAll(f) || isAny(f)) {
    const kind = isAll(f) ? 'all' : 'any';
    const children: Filter[] = [];
    for (const child of (isAll(f) ? f.all : f.any).map(normalize)) {
      if (kind === 'all' && isAll(child)) children.push(...child.all);
      else if (kind === 'any' && isAny(child)) children.push(...child.any);
      else children.push(child);
    }
    if (children.length === 1) return children[0] as Filter;
    return kind === 'all' ? { all: children } : { any: children };
  }
  if (isNot(f)) return { not: normalize(f.not) };
  return f;
}

/** The filter that matches every task. */
export const MATCH_ALL: Filter = { all: [] };

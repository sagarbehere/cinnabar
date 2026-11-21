// [FILT-18] The SQLite functions a raw `sql` fragment may call, with how many arguments each takes (ADR 094).
// A call SQLite would refuse, or that can fail while the query runs, must never reach the database: the
// view would fail to load (and before Evolu 8.22.1 every later write stopped, evoluhq/evolu#734). The table is held to SQLite by
// `tests/integration/sql-grammar.test.ts` (better-sqlite3) and to the app's own SQLite by an end-to-end
// test (`sqliteRefusedCalls`, each call prepared there).
import { Refused } from './sql-lex';

export interface SqlFunction {
  min: number;
  /** `Infinity` for any number. */
  max: number;
  /** An aggregate: only in a `(SELECT …)`'s columns, HAVING or ORDER BY (there, only when the select already adds up rows). */
  aggregate?: true;
  /** Its first argument must be a column that holds JSON, and the rest JSON paths written as text (`'$.a'`, `'$[0]'`). */
  json?: true;
}

const ANY = Infinity;
const one = { min: 1, max: 1 };

export const SQL_FUNCTIONS: Readonly<Record<string, SqlFunction>> = {
  char: { min: 0, max: ANY },
  coalesce: { min: 2, max: ANY },
  concat: { min: 1, max: ANY },
  concat_ws: { min: 2, max: ANY },
  format: { min: 1, max: ANY },
  printf: { min: 1, max: ANY },
  glob: { min: 2, max: 2 },
  like: { min: 2, max: 3 },
  hex: one,
  ifnull: { min: 2, max: 2 },
  iif: { min: 3, max: 3 },
  instr: { min: 2, max: 2 },
  length: one,
  likely: one,
  unlikely: one,
  lower: one,
  upper: one,
  ltrim: { min: 1, max: 2 },
  rtrim: { min: 1, max: 2 },
  trim: { min: 1, max: 2 },
  nullif: { min: 2, max: 2 },
  octet_length: one,
  quote: one,
  random: { min: 0, max: 0 },
  replace: { min: 3, max: 3 },
  round: { min: 1, max: 2 },
  sign: one,
  substr: { min: 2, max: 3 },
  substring: { min: 2, max: 3 },
  typeof: one,
  unhex: { min: 1, max: 2 },
  unicode: one,
  // min and max with one argument are aggregates; see `isAggregateCall`.
  min: { min: 1, max: ANY },
  max: { min: 1, max: ANY },
  avg: { ...one, aggregate: true },
  count: { min: 0, max: 1, aggregate: true },
  group_concat: { min: 1, max: 2, aggregate: true },
  string_agg: { min: 2, max: 2, aggregate: true },
  total: { ...one, aggregate: true },
  json_group_array: { ...one, aggregate: true },
  date: { min: 0, max: ANY },
  time: { min: 0, max: ANY },
  datetime: { min: 0, max: ANY },
  julianday: { min: 0, max: ANY },
  unixepoch: { min: 0, max: ANY },
  strftime: { min: 1, max: ANY },
  timediff: { min: 2, max: 2 },
  json_array: { min: 0, max: ANY },
  json_quote: one,
  json_valid: one,
  json_array_length: { min: 1, max: 2, json: true },
  json_extract: { min: 2, max: ANY, json: true },
  json_type: { min: 1, max: 2, json: true },
  acos: one,
  asin: one,
  atan: one,
  cos: one,
  sin: one,
  tan: one,
  ceil: one,
  ceiling: one,
  exp: one,
  floor: one,
  ln: one,
  log10: one,
  log2: one,
  sqrt: one,
  trunc: one,
  pi: { min: 0, max: 0 },
  atan2: { min: 2, max: 2 },
  log: { min: 1, max: 2 },
  mod: { min: 2, max: 2 },
  pow: { min: 2, max: 2 },
  power: { min: 2, max: 2 },
};

/** Table-valued functions: only after FROM in a `(SELECT …)`, over a column that holds JSON (and a path). */
export const SQL_TABLE_FUNCTIONS: ReadonlySet<string> = new Set(['json_each', 'json_tree']);
/** The columns `json_each` and `json_tree` give. */
export const JSON_EACH_COLUMNS: ReadonlySet<string> = new Set([
  'key',
  'value',
  'type',
  'atom',
  'id',
  'parent',
  'fullkey',
  'path',
]);

/** Functions SQLite has that a fragment may not call, and why: each can fail while the query runs. */
export const REFUSED_SQL_FUNCTIONS: Readonly<Record<string, string>> = {
  abs: 'abs() can fail on the largest numbers; use max(x, -x).',
  sum: 'sum() can fail on the largest numbers; use total().',
  likelihood: 'likelihood() isn’t allowed in a filter; use likely() or unlikely().',
  json: 'json() fails on text that isn’t JSON; use json_valid() to test it.',
  json_insert: 'json_insert() isn’t allowed in a filter.',
  json_replace: 'json_replace() isn’t allowed in a filter.',
  json_set: 'json_set() isn’t allowed in a filter.',
  json_remove: 'json_remove() isn’t allowed in a filter.',
  json_patch: 'json_patch() isn’t allowed in a filter.',
  json_object: 'json_object() isn’t allowed in a filter.',
  json_group_object: 'json_group_object() isn’t allowed in a filter.',
};

/** Whether a call with `args` arguments is an aggregate (min and max are, with one). */
export const isAggregateCall = (name: string, args: number): boolean =>
  SQL_FUNCTIONS[name]?.aggregate === true || ((name === 'min' || name === 'max') && args === 1);

/** A JSON path written as text: `$`, then `.name`, `."name"`, `[n]` or `[#-n]` steps. */
export const isJsonPath = (path: string): boolean =>
  /^\$(?:\.[A-Za-z_][A-Za-z0-9_]*|\."[^"]+"|\[\d+\]|\[#(?:-\d+)?\])*$/.test(path);

/** What the grammar knows of an argument (`sql-grammar.ts`): a literal, a column and whether it holds JSON, or anything else. */
export type SqlArg =
  { kind: 'str'; value: string } | { kind: 'num' } | { kind: 'col'; json: boolean } | { kind: 'expr' };

/** like(pattern, text[, escape]): the pattern and the escape written as text, the escape one character. */
export function likeArguments(args: readonly SqlArg[]): void {
  if (args[0]?.kind !== 'str') throw new Refused("Write the pattern as text: like('%word%', title).");
  const escape = args[2];
  if (escape && (escape.kind !== 'str' || [...escape.value].length !== 1))
    throw new Refused('like()’s escape takes one character, as text.');
}

/** A JSON function's arguments: a column that holds JSON, then JSON paths written as text. */
export function jsonArguments(name: string, args: readonly SqlArg[]): void {
  const [json, ...paths] = args;
  if (json?.kind !== 'col' || !json.json)
    throw new Refused(`${name}() needs a column that holds JSON, such as tags, as its first argument.`);
  for (const p of paths)
    if (p.kind !== 'str' || !isJsonPath(p.value))
      throw new Refused(`${name}() takes JSON paths written as text, such as '$[0]'.`);
}

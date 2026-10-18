// [FILT-11] [FILT-18] Whether SQLite can run a raw `sql` fragment, decided without running it (ADR 094).
// A query that fails, while it is prepared or while it runs, fails its view (and before Evolu 8.22.1
// stopped every later write, evoluhq/evolu#734), so nothing SQLite may refuse is ever sent. This parser accepts a subset of
// SQLite's expression grammar and refuses everything else: refusing a fragment SQLite would run costs
// a rewrite; accepting one it refuses costs data. `tests/integration/sql-grammar.test.ts` holds it to
// SQLite: what it accepts, SQLite runs over real rows.
import { SQL_KEYWORDS, type SqlToken } from './sql';
import { lex, Refused, type Lexeme } from './sql-lex';
import {
  isAggregateCall, jsonArguments, JSON_EACH_COLUMNS, likeArguments, REFUSED_SQL_FUNCTIONS, SQL_FUNCTIONS, SQL_TABLE_FUNCTIONS, type SqlArg,
} from './sql-functions';

/** The columns a fragment can use: tasks_v's, and which of them hold JSON. Names are lower case. */
export interface SqlColumns {
  columns: ReadonlySet<string>;
  json: ReadonlySet<string>;
}


/**
 * What an expression is, as far as the checks need: a literal, a column, or anything else; `whole` when
 * SQLite may read it as a whole number, which after GROUP BY or ORDER BY is a column's position.
 */
type Node = SqlArg & { whole?: true };
const EXPR: Node = { kind: 'expr' };
/**
 * Measured (SQLite 3.53, 2026-10-13): a whole number in any parentheses, behind + or -, with COLLATE after it,
 * is a position, refused outside 1…N; and while SQLite reads the query, an AND with a 0 or an empty `IN ()` in it
 * becomes 0, which is then a position too.
 */
const WHOLE: Node = { kind: 'expr', whole: true };
/** Kept through parentheses, + or -, and COLLATE, as SQLite keeps it (and through ~, which SQLite doesn't: stricter). */
const keepWhole = (node: Node): Node => (node.whole ? WHOLE : EXPR);

/** Columns, the names that qualify them, and which hold JSON; one per FROM, the fragment's own row outermost. */
interface Scope {
  columns: ReadonlySet<string>;
  qualifiers: ReadonlySet<string>;
  json: ReadonlySet<string>;
}


/** SQLite's largest integer, 2^63 - 1. */
const MAX_INTEGER = 9223372036854775807n;
const COLLATIONS = new Set(['nocase', 'binary', 'rtrim']);
const TYPES = new Set(['integer', 'int', 'text', 'real', 'blob', 'numeric']);
const LITERAL_WORDS = new Set(['null', 'true', 'false', 'current_date', 'current_time', 'current_timestamp']);

class Parser {
  private at = 0;
  /** Whether an aggregate may be called here: a (SELECT …)'s columns, HAVING and ORDER BY. */
  private aggregates = false;
  /** Aggregates the (SELECT …) being read has accepted so far; a nested one puts it back as it was. */
  private ownAggregates = 0;
  /** The scope depth of each column read while an aggregate's arguments are parsed. */
  private reads: number[] | null = null;

  constructor(private readonly lexemes: Lexeme[], private readonly scopes: Scope[]) {}

  run(): void {
    this.expr();
    if (this.at < this.lexemes.length) this.fail();
  }

  // ------------------------------------------------------------------ tokens

  private peek(offset = 0): Lexeme | undefined {
    return this.lexemes[this.at + offset];
  }
  private is(text: string, offset = 0): boolean {
    const l = this.peek(offset);
    return l !== undefined && !l.quoted && (l.kind === 'op' || l.kind === 'name') && l.text === text;
  }
  private take(text: string): boolean {
    if (!this.is(text)) return false;
    this.at++;
    return true;
  }
  private expect(text: string): void {
    if (!this.take(text)) this.fail();
  }
  fail(): never {
    const l = this.peek();
    throw new Refused(l ? `The SQL fragment can’t be read near “${l.text}”.` : 'The SQL fragment ends too soon.');
  }

  // ------------------------------------------------------------------ expressions, lowest precedence first

  expr(): Node {
    let node = this.and();
    while (this.take('or')) {
      this.and();
      node = EXPR;
    }
    return node;
  }
  /** An AND with a whole number in it may be one (stricter than SQLite, which folds only a 0: ADR 094 allows). */
  private and(): Node {
    let node = this.not();
    while (this.take('and')) {
      const right = this.not();
      node = node.whole || right.whole ? WHOLE : EXPR;
    }
    return node;
  }
  private not(): Node {
    if (!this.take('not')) return this.equality();
    this.not();
    return EXPR;
  }
  /** `=`, `IS [NOT]`, `ISNULL`, `NOTNULL`, `NOT NULL`, and `[NOT] IN | LIKE | GLOB | BETWEEN`, chained. */
  private equality(): Node {
    let node = this.binary(0);
    for (let next = this.comparison(); next; next = this.comparison()) node = next;
    return node;
  }
  /** One comparison after an operand, if one follows: what it makes, else null. */
  private comparison(): Node | null {
    if (['=', '==', '!=', '<>'].some((op) => this.take(op))) this.binary(0);
    else if (this.take('is')) {
      this.take('not');
      this.binary(0);
    } else if (this.take('isnull') || this.take('notnull')) return EXPR;
    else if (this.is('not') && this.is('null', 1)) this.at += 2;
    else return this.negatable();
    return EXPR;
  }
  /** `[NOT] IN | LIKE | GLOB | BETWEEN`, if one follows; null otherwise. An empty `IN ()` is whole (`NOT IN ()` too: stricter). */
  private negatable(): Node | null {
    if (this.is('not') && ['in', 'like', 'glob', 'between'].some((w) => this.is(w, 1))) this.at++;
    if (this.take('in')) return this.inList() ? WHOLE : EXPR;
    if (this.take('like')) this.pattern(true);
    else if (this.take('glob')) this.pattern(false);
    else if (this.take('between')) {
      this.binary(0);
      this.expect('and');
      this.binary(0);
    } else return null;
    return EXPR;
  }
  /** LIKE and GLOB take their pattern as text, so it can't come from a column too long for SQLite. */
  private pattern(escape: boolean): void {
    const p = this.binary(0);
    if (p.kind !== 'str') throw new Refused('Write the pattern as text: title LIKE \'%word%\'.');
    if (escape && this.take('escape')) {
      const e = this.binary(0);
      if (e.kind !== 'str' || [...e.value].length !== 1) throw new Refused('ESCAPE takes one character, as text.');
    }
  }
  /** The list after IN; true when it is empty. */
  private inList(): boolean {
    this.expect('(');
    const empty = this.is(')');
    if (this.is('select')) this.select('one');
    else if (!empty) this.list();
    this.expect(')');
    return empty;
  }
  /** Expressions separated by commas. */
  private list(): Node[] {
    const nodes = [this.expr()];
    while (this.take(',')) nodes.push(this.expr());
    return nodes;
  }

  private static readonly LEVELS = [['<', '<=', '>', '>='], ['&', '|', '<<', '>>'], ['+', '-'], ['*', '/', '%'], ['||']];
  /** The binary operators above `=`, from `<` up to `||`. */
  private binary(level: number): Node {
    const ops = Parser.LEVELS[level];
    if (!ops) return this.unary();
    let node = this.binary(level + 1);
    while (ops.some((op) => this.take(op))) {
      this.binary(level + 1);
      node = EXPR;
    }
    return node;
  }
  private unary(): Node {
    if (['-', '+', '~'].some((op) => this.take(op))) return keepWhole(this.unary()); // ~ too: stricter
    let node = this.primary();
    while (this.take('collate')) {
      const name = this.peek();
      if (name?.kind !== 'name' || !COLLATIONS.has(name.text)) this.fail();
      this.at++;
      node = keepWhole(node);
    }
    return node;
  }

  private primary(): Node {
    const l = this.peek() ?? this.fail();
    if (l.kind !== 'op' && l.kind !== 'name') this.at++;
    if (l.kind === 'num') return { kind: 'num', whole: true }; // a real too: stricter than SQLite
    if (l.kind === 'str') return { kind: 'str', value: l.value as string };
    if (l.kind === 'param') return EXPR;
    if (this.take('(')) {
      let node = EXPR;
      if (this.is('select')) this.select('one');
      else node = keepWhole(this.expr());
      this.expect(')');
      return node;
    }
    if (l.kind !== 'name') this.fail();
    return this.word(l);
  }

  /** A name: a literal word, CASE, CAST, EXISTS, a call or a column. */
  private word(l: Lexeme): Node {
    if (!l.quoted && LITERAL_WORDS.has(l.text)) {
      this.at++;
      return EXPR;
    }
    if (this.take('case')) return this.caseExpr();
    if (this.take('cast')) return this.cast();
    if (this.take('exists')) {
      this.expect('(');
      this.select('any');
      this.expect(')');
      return EXPR;
    }
    if (!l.quoted && this.is('(', 1)) return this.call(l.text);
    if (!l.quoted && SQL_KEYWORDS.has(l.text)) this.fail();
    return this.column();
  }
  private caseExpr(): Node {
    if (!this.is('when')) this.expr();
    if (!this.is('when')) this.fail();
    while (this.take('when')) {
      this.expr();
      this.expect('then');
      this.expr();
    }
    if (this.take('else')) this.expr();
    this.expect('end');
    return EXPR;
  }
  private cast(): Node {
    this.expect('(');
    this.expr();
    this.expect('as');
    const type = this.peek();
    if (type?.kind !== 'name' || type.quoted || !TYPES.has(type.text)) this.fail();
    this.at++;
    this.expect(')');
    return EXPR;
  }

  /** A column, `name` or `qualifier.name`, found in the innermost scope that has it. */
  private column(): Node {
    const first = (this.peek() as Lexeme).text;
    this.at++;
    const qualifier = this.take('.') ? first : null;
    const name = qualifier === null ? first : this.columnName();
    for (let depth = this.scopes.length - 1; depth >= 0; depth--) {
      const scope = this.scopes[depth] as Scope;
      if (qualifier !== null && !scope.qualifiers.has(qualifier)) continue;
      if (!scope.columns.has(name)) {
        if (qualifier !== null) break;
        continue;
      }
      this.reads?.push(depth);
      return { kind: 'col', json: scope.json.has(name) };
    }
    const anywhere = qualifier === null && ((this.scopes[0] as Scope).columns.has(name) || JSON_EACH_COLUMNS.has(name));
    if (qualifier === null && !anywhere) throw new Refused(`Unknown column "${name}"; fragments can use the columns of tasks_v.`);
    throw new Refused(`There is no column “${qualifier === null ? name : `${qualifier}.${name}`}” here.`);
  }
  private columnName(): string {
    const l = this.peek();
    if (l?.kind !== 'name') this.fail();
    this.at++;
    return l.text;
  }

  // ------------------------------------------------------------------ calls

  private call(name: string): Node {
    if (REFUSED_SQL_FUNCTIONS[name]) throw new Refused(REFUSED_SQL_FUNCTIONS[name] as string);
    if (SQL_TABLE_FUNCTIONS.has(name)) throw new Refused(`${name}() can only follow FROM, as in EXISTS (SELECT 1 FROM ${name}(tags) WHERE …).`);
    const fn = SQL_FUNCTIONS[name];
    if (!fn) throw new Refused(`Unknown SQL function "${name}".`);
    this.at += 2; // the name and "("
    const { args, distinct } = this.arguments(name);
    if (args.length < fn.min || args.length > fn.max) {
      const takes = fn.min === fn.max ? `${fn.min}` : fn.max === Infinity ? `at least ${fn.min}` : `${fn.min} to ${fn.max}`;
      throw new Refused(`Wrong number of arguments for ${name}(): it takes ${takes}.`);
    }
    if (fn.json) jsonArguments(name, args);
    if (name === 'like') likeArguments(args);
    if (distinct && (!isAggregateCall(name, args.length) || args.length !== 1)) throw new Refused('DISTINCT goes only in an aggregate with one argument, as in count(DISTINCT x).');
    return EXPR;
  }

  /** The arguments up to ")", parsed as an aggregate's (no aggregate inside) when the call is one. */
  private arguments(name: string): { args: Node[]; distinct: boolean } {
    if (name === 'count' && this.take('*')) {
      this.expect(')');
      this.aggregate(name, 0, []);
      return { args: [], distinct: false };
    }
    const distinct = this.take('distinct');
    const saved = { aggregates: this.aggregates, reads: this.reads };
    const reads: number[] = [];
    this.aggregates = false;
    this.reads = reads;
    const args = this.is(')') ? [] : this.list();
    this.expect(')');
    Object.assign(this, saved);
    if (isAggregateCall(name, args.length)) this.aggregate(name, args.length, reads);
    else saved.reads?.push(...reads);
    return { args, distinct };
  }

  /** An aggregate belongs to the innermost (SELECT …) whose columns it reads, which must allow one here. */
  private aggregate(name: string, args: number, reads: number[]): void {
    const own = this.scopes.length - 1;
    if (!this.aggregates || own === 0) throw new Refused(`${name}() adds up rows: use it inside (SELECT …), as in (SELECT ${name}(${args ? 'value' : '*'}) FROM json_each(tags)).`);
    if (reads.length > 0 && !reads.includes(own)) throw new Refused(`${name}() must read a column of its own FROM.`);
    this.ownAggregates++;
  }

  // ------------------------------------------------------------------ (SELECT …)

  /**
   * A sub-select; `columns: 'one'` when it is used as a value. Its FROM and the clauses after it are
   * read first, since its columns use that table; WHERE never allows an aggregate. SQLite takes one
   * after ORDER BY only in a select that already adds up rows, by GROUP BY or in its columns.
   */
  select(columns: 'one' | 'any'): void {
    this.expect('select');
    if (!this.take('distinct')) this.take('all');
    const saved = { aggregates: this.aggregates, own: this.ownAggregates };
    this.aggregates = false;
    const start = this.at;
    const from = this.findFrom();
    let orderUngrouped: boolean, adds: boolean;
    if (from === null) {
      this.scopes.push({ columns: new Set(), qualifiers: new Set(), json: new Set() });
      adds = this.resultColumns(columns, false);
      orderUngrouped = this.clauses(false);
    } else {
      this.at = from + 1;
      this.scopes.push(this.source());
      orderUngrouped = this.clauses(true);
      const after = this.at;
      this.at = start;
      adds = this.resultColumns(columns, true);
      if (this.at !== from) this.fail();
      this.at = after;
    }
    if (orderUngrouped && !adds) throw new Refused('An aggregate after ORDER BY needs GROUP BY, or an aggregate in the columns.');
    this.scopes.pop();
    ({ aggregates: this.aggregates, own: this.ownAggregates } = saved);
  }

  /** The index of this SELECT's own FROM, or null; nested brackets are skipped. */
  private findFrom(): number | null {
    let depth = 0;
    for (let i = this.at; i < this.lexemes.length; i++) {
      const l = this.lexemes[i] as Lexeme;
      if (l.kind === 'op' && l.text === '(') depth++;
      else if (l.kind === 'op' && l.text === ')' && --depth < 0) return null;
      else if (depth === 0 && l.kind === 'name' && !l.quoted && l.text === 'from') return i;
    }
    return null;
  }

  /** The one table after FROM: tasks_v, json_each(…) or json_tree(…), with an optional alias. */
  private source(): Scope {
    const l = this.peek();
    if (l?.kind !== 'name' || l.quoted) this.fail();
    this.at++;
    const top = this.scopes[0] as Scope;
    let scope: Scope;
    if (l.text === 'tasks_v') scope = { columns: top.columns, json: top.json, qualifiers: new Set(['tasks_v']) };
    else if (SQL_TABLE_FUNCTIONS.has(l.text) && this.take('(')) {
      const args = this.list();
      this.expect(')');
      if (args.length > 2) throw new Refused(`${l.text}() takes a JSON column and, at most, a path.`);
      jsonArguments(l.text, args);
      scope = { columns: JSON_EACH_COLUMNS, json: new Set(), qualifiers: new Set([l.text]) };
    } else throw new Refused('After FROM, use tasks_v, json_each(…) or json_tree(…).');
    this.take('as');
    const alias = this.peek();
    if (alias?.kind === 'name' && !alias.quoted && !SQL_KEYWORDS.has(alias.text)) {
      this.at++;
      scope = { ...scope, qualifiers: new Set([alias.text]) };
    }
    if (this.is(',') || this.is('join')) throw new Refused('Use one table after FROM.');
    return scope;
  }

  /** WHERE, GROUP BY, HAVING, ORDER BY, LIMIT; GROUP BY only after a FROM. True when ORDER BY has an aggregate and no GROUP BY. */
  private clauses(hasFrom: boolean): boolean {
    const before = this.ownAggregates;
    if (this.take('where')) this.expr();
    const grouped = hasFrom && this.take('group');
    if (grouped) {
      this.expect('by');
      this.terms(false);
    }
    if (this.take('having')) {
      if (!grouped) throw new Refused('HAVING needs a GROUP BY before it.');
      this.withAggregates(() => this.expr());
    }
    if (this.take('order')) {
      this.expect('by');
      this.terms(true);
    }
    if (this.take('limit')) {
      this.count();
      if (this.take('offset') || this.take(',')) this.count();
    }
    return !grouped && this.ownAggregates > before;
  }

  /** LIMIT and OFFSET take a whole number SQLite can hold: it fails any other while the query runs ("datatype mismatch"). */
  private count(): void {
    const l = this.peek();
    if (l?.kind !== 'num' || !/^\d+$/.test(l.text) || BigInt(l.text) > MAX_INTEGER) throw new Refused('LIMIT and OFFSET take a whole number.');
    this.at++;
  }

  /** GROUP BY or ORDER BY terms; one SQLite may read as a whole number would mean a column by its position, so it is refused. */
  private terms(order: boolean): void {
    do {
      if (this.withAggregates(() => this.expr(), order).whole) throw new Refused('Write the column, not its number, after GROUP BY or ORDER BY.');
      if (order) this.direction();
    } while (this.take(','));
  }
  private direction(): void {
    if (!this.take('asc')) this.take('desc');
    if (this.take('nulls') && !this.take('first')) this.expect('last');
  }

  /** The columns between SELECT and FROM (or the end): `*` only for EXISTS, one value for a sub-select used as one. True when one adds up rows. */
  private resultColumns(columns: 'one' | 'any', hasFrom: boolean): boolean {
    const before = this.ownAggregates;
    if (this.take('*')) {
      if (columns === 'one' || !hasFrom) throw new Refused('Name the one column a (SELECT …) used as a value returns.');
      return false;
    }
    let count = 0;
    do {
      this.withAggregates(() => this.expr());
      count++;
      if (this.take('as')) this.columnAlias();
    } while (this.take(','));
    if (columns === 'one' && count !== 1) throw new Refused('A (SELECT …) used as a value returns one column.');
    return this.ownAggregates > before;
  }
  private columnAlias(): void {
    const l = this.peek();
    if (l?.kind !== 'name' || (!l.quoted && SQL_KEYWORDS.has(l.text))) this.fail();
    this.at++;
  }
  private withAggregates<T>(f: () => T, allowed = true): T {
    const saved = this.aggregates;
    this.aggregates = allowed;
    try {
      return f();
    } finally {
      this.aggregates = saved;
    }
  }
}

/** Why SQLite might refuse to run the fragment over tasks_v, or null when it will run (ADR 094). */
export function sqlGrammarProblem(tokens: readonly SqlToken[], columns: SqlColumns): string | null {
  try {
    const top: Scope = { columns: columns.columns, json: columns.json, qualifiers: new Set(['tasks_v']) };
    new Parser(lex(tokens), [top]).run();
    return null;
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
}

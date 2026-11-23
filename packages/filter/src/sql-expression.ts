// The expressions of a raw `sql` fragment, as SQLite reads them (ADR 094): tokens, operators, literals, columns and
// calls. A sub-select, `(SELECT …)`, is read by the subclass in `sql-grammar.ts`.
import { SQL_KEYWORDS } from './sql';
import { Refused, type Lexeme } from './sql-lex';
import {
  isAggregateCall,
  jsonArguments,
  JSON_EACH_COLUMNS,
  likeArguments,
  REFUSED_SQL_FUNCTIONS,
  SQL_FUNCTIONS,
  SQL_TABLE_FUNCTIONS,
  type SqlArg,
} from './sql-functions';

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
export interface Scope {
  columns: ReadonlySet<string>;
  qualifiers: ReadonlySet<string>;
  json: ReadonlySet<string>;
  /** [FILT-28] A second `tasks_v` in a subquery: in its WHERE, its columns are named by their table, as they shadow the task tested. */
  tasks?: true;
}

/**
 * [FILT-28] A column without its table in the WHERE of a subquery over `tasks_v` is the subquery's own task, never the one tested,
 * which silently compares a task with itself (`… FROM tasks_v c WHERE c.parent_id = id`): refused, with the names to use.
 */
function unqualifiedInSubquery(name: string, scope: Scope): string {
  const alias = [...scope.qualifiers][0];
  return alias === undefined || alias === 'tasks_v'
    ? `In a subquery over tasks_v, give its tasks_v a name, as in FROM tasks_v c, then name “${name}” by its table: c.${name} for the subquery's task, tasks_v.${name} for the task being tested.` // [FILT-28]'s words
    : `In a subquery over tasks_v, name “${name}” by its table: ${alias}.${name} for the subquery's task, tasks_v.${name} for the task being tested.`;
}

const COLLATIONS = new Set(['nocase', 'binary', 'rtrim']);
const TYPES = new Set(['integer', 'int', 'text', 'real', 'blob', 'numeric']);
const LITERAL_WORDS = new Set(['null', 'true', 'false', 'current_date', 'current_time', 'current_timestamp']);

export abstract class ExpressionParser {
  protected at = 0;
  /** Whether an aggregate may be called here: a (SELECT …)'s columns, HAVING and ORDER BY. */
  protected aggregates = false;
  /** Aggregates the (SELECT …) being read has accepted so far; a nested one puts it back as it was. */
  protected ownAggregates = 0;
  /** [FILT-28] The scopes (by depth) whose WHERE is being read. */
  protected readonly inWhere: number[] = [];
  /** The scope depth of each column read while an aggregate's arguments are parsed. */
  private reads: number[] | null = null;

  constructor(
    protected readonly lexemes: Lexeme[],
    protected readonly scopes: Scope[],
  ) {}

  /** A sub-select, which the subclass reads (`sql-grammar.ts`); `columns: 'one'` when it is used as a value. */
  abstract select(columns: 'one' | 'any'): void;

  run(): void {
    this.expr();
    if (this.at < this.lexemes.length) this.fail();
  }

  // ------------------------------------------------------------------ tokens

  protected peek(offset = 0): Lexeme | undefined {
    return this.lexemes[this.at + offset];
  }
  protected is(text: string, offset = 0): boolean {
    const l = this.peek(offset);
    return l !== undefined && !l.quoted && (l.kind === 'op' || l.kind === 'name') && l.text === text;
  }
  protected take(text: string): boolean {
    if (!this.is(text)) return false;
    this.at++;
    return true;
  }
  protected expect(text: string): void {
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
    if (p.kind !== 'str') throw new Refused("Write the pattern as text: title LIKE '%word%'.");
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
  protected list(): Node[] {
    const nodes = [this.expr()];
    while (this.take(',')) nodes.push(this.expr());
    return nodes;
  }

  private static readonly LEVELS = [
    ['<', '<=', '>', '>='],
    ['&', '|', '<<', '>>'],
    ['+', '-'],
    ['*', '/', '%'],
    ['||'],
  ];
  /** The binary operators above `=`, from `<` up to `||`. */
  private binary(level: number): Node {
    const ops = ExpressionParser.LEVELS[level];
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
      this.refuseShadowed(qualifier, name, depth);
      this.reads?.push(depth);
      return { kind: 'col', json: scope.json.has(name) };
    }
    const anywhere = qualifier === null && ((this.scopes[0] as Scope).columns.has(name) || JSON_EACH_COLUMNS.has(name));
    if (qualifier === null && !anywhere)
      throw new Refused(`Unknown column "${name}"; fragments can use the columns of tasks_v.`);
    throw new Refused(`There is no column “${qualifier === null ? name : `${qualifier}.${name}`}” here.`);
  }
  /**
   * [FILT-28] In the WHERE or HAVING of a subquery over tasks_v, a column is the task tested only through `tasks_v.` when the
   * subquery's own tasks_v has a name of its own: one without its table, or any column of a subquery whose tasks_v has none
   * (`tasks_v.id` is then its own, review F3 of 50b30a5), is refused, as it would silently be the subquery's task.
   */
  private refuseShadowed(qualifier: string | null, name: string, depth: number): void {
    const scope = this.scopes[depth] as Scope;
    if (!scope.tasks || !this.inWhere.includes(depth)) return;
    if (qualifier === null || scope.qualifiers.has('tasks_v')) throw new Refused(unqualifiedInSubquery(name, scope));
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
    if (SQL_TABLE_FUNCTIONS.has(name))
      throw new Refused(`${name}() can only follow FROM, as in EXISTS (SELECT 1 FROM ${name}(tags) WHERE …).`);
    const fn = SQL_FUNCTIONS[name];
    if (!fn) throw new Refused(`Unknown SQL function "${name}".`);
    this.at += 2; // the name and "("
    const { args, distinct } = this.arguments(name);
    if (args.length < fn.min || args.length > fn.max) {
      const takes =
        fn.min === fn.max ? `${fn.min}` : fn.max === Infinity ? `at least ${fn.min}` : `${fn.min} to ${fn.max}`;
      throw new Refused(`Wrong number of arguments for ${name}(): it takes ${takes}.`);
    }
    if (fn.json) jsonArguments(name, args);
    if (name === 'like') likeArguments(args);
    if (distinct && (!isAggregateCall(name, args.length) || args.length !== 1))
      throw new Refused('DISTINCT goes only in an aggregate with one argument, as in count(DISTINCT x).');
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
    if (!this.aggregates || own === 0)
      throw new Refused(
        `${name}() adds up rows: use it inside (SELECT …), as in (SELECT ${name}(${args ? 'value' : '*'}) FROM json_each(tags)).`,
      );
    if (reads.length > 0 && !reads.includes(own)) throw new Refused(`${name}() must read a column of its own FROM.`);
    this.ownAggregates++;
  }
}

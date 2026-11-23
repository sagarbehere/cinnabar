// [FILT-11] [FILT-18] Whether SQLite can run a raw `sql` fragment, decided without running it (ADR 094).
// A query that fails, while it is prepared or while it runs, fails its view (and before Evolu 8.22.1
// stopped every later write, evoluhq/evolu#734), so nothing SQLite may refuse is ever sent. This parser accepts a subset of
// SQLite's expression grammar and refuses everything else: refusing a fragment SQLite would run costs
// a rewrite; accepting one it refuses costs data. `tests/integration/sql-grammar.test.ts` holds it to
// SQLite: what it accepts, SQLite runs over real rows.
import { SQL_KEYWORDS, type SqlToken } from './sql';
import { ExpressionParser, type Scope } from './sql-expression';
import { lex, Refused, type Lexeme } from './sql-lex';
import { jsonArguments, JSON_EACH_COLUMNS, SQL_TABLE_FUNCTIONS } from './sql-functions';

/** The columns a fragment can use: tasks_v's, and which of them hold JSON. Names are lower case. */
export interface SqlColumns {
  columns: ReadonlySet<string>;
  json: ReadonlySet<string>;
}

/** SQLite's largest integer, 2^63 - 1. */
const MAX_INTEGER = 9223372036854775807n;

/** The grammar: `ExpressionParser`'s expressions, and the sub-selects inside them. */
class Parser extends ExpressionParser {
  /**
   * A sub-select; `columns: 'one'` when it is used as a value. Its FROM and the clauses after it are
   * read first, since its columns use that table; WHERE never allows an aggregate. SQLite takes one
   * after ORDER BY only in a select that already adds up rows, by GROUP BY or in its columns.
   */
  override select(columns: 'one' | 'any'): void {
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
    if (orderUngrouped && !adds)
      throw new Refused('An aggregate after ORDER BY needs GROUP BY, or an aggregate in the columns.');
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
    if (l.text === 'tasks_v')
      scope = { columns: top.columns, json: top.json, qualifiers: new Set(['tasks_v']), tasks: true }; // [FILT-28]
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

  /** [FILT-28] Reads a WHERE or HAVING: the conditions where a subquery's unqualified column is refused. */
  private testing(read: () => void): void {
    this.inWhere.push(this.scopes.length - 1);
    try {
      read();
    } finally {
      this.inWhere.pop();
    }
  }

  /** WHERE, GROUP BY, HAVING, ORDER BY, LIMIT; GROUP BY only after a FROM. True when ORDER BY has an aggregate and no GROUP BY. */
  private clauses(hasFrom: boolean): boolean {
    const before = this.ownAggregates;
    if (this.take('where')) this.testing(() => this.expr());
    const grouped = hasFrom && this.take('group');
    if (grouped) {
      this.expect('by');
      this.terms(false);
    }
    if (this.take('having')) {
      if (!grouped) throw new Refused('HAVING needs a GROUP BY before it.');
      this.testing(() => this.withAggregates(() => this.expr())); // review F6 of 50b30a5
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
    if (l?.kind !== 'num' || !/^\d+$/.test(l.text) || BigInt(l.text) > MAX_INTEGER)
      throw new Refused('LIMIT and OFFSET take a whole number.');
    this.at++;
  }

  /** GROUP BY or ORDER BY terms; one SQLite may read as a whole number would mean a column by its position, so it is refused. */
  private terms(order: boolean): void {
    do {
      if (this.withAggregates(() => this.expr(), order).whole)
        throw new Refused('Write the column, not its number, after GROUP BY or ORDER BY.');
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

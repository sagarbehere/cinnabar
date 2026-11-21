import Database from 'better-sqlite3';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  checkReadOnlySql,
  compileFilter,
  quoteIdent,
  quoteLiteral,
  tasksViewColumns,
} from '../../packages/filter/src/index';
import { SQL_FUNCTIONS } from '../../packages/filter/src/sql-functions';
import { loadSchema, withTasksView, type Schema } from '../../packages/core/src/query';
import { seedFixture } from '../../packages/core/src/seed/fixture';
import { createTestCore, PROPERTY_ON_STORAGE_MS, type TestCore } from '../../packages/core/src/testing';

// ADR 094: a query SQLite refuses, while preparing it or while running it, fails its view (and before
// Evolu 8.22.1 stopped every later write, evoluhq/evolu#734), so the fragment check must accept only what
// SQLite runs. These tests hold it to SQLite (better-sqlite3, the stand-in's engine): every
// fragment the check accepts runs over the fixture's rows through core's real tasks_v.

let t: TestCore;
let schema: Schema;
beforeAll(async () => {
  t = createTestCore();
  await seedFixture(t.storage);
  schema = await loadSchema(t.ctx);
});

/** Runs the fragment over every task: rejects if SQLite refuses it while preparing or running it. */
async function run(sql: string): Promise<void> {
  const c = compileFilter({ sql }, schema.compile);
  await t.storage.query({
    sql: `${withTasksView(t.ctx, schema)} SELECT count(*) AS n FROM tasks_v WHERE ${c.sql}`,
    params: c.params,
  });
}

// Pieces for near-valid fragments: columns in and out of scope, JSON and not, literals, paths.
const COLUMN = fc.constantFrom(
  'title',
  'notes',
  'estimate',
  'depth',
  'status',
  'do_date',
  'tags',
  'ancestor_ids',
  'context',
  'priority__rank',
  'value',
  'key',
  'j.value',
  'tasks_v.title',
  'p.depth',
);
const LITERAL = fc.constantFrom('1', '2.5', '0', "'a'", "'%a%'", "'$[0]'", "'$.x'", "'nope'", 'NULL', ':today', "'\\'");
const FUNCTION = fc.constantFrom(...Object.keys(SQL_FUNCTIONS), 'abs', 'sum', 'json', 'json_each', 'likelihood');
// A slot that takes a number gets every kind of operand: whole, real, negative, text, NULL, a column (review F2 of 76e85ec).
const COUNT = fc.constantFrom(
  '1',
  '0',
  '1.5',
  '-1',
  "'2'",
  'NULL',
  'depth',
  '9223372036854775807',
  '9223372036854775808',
);
const SOURCE = fc.constantFrom(
  'json_each(tags)',
  'json_each(tags) AS j',
  'json_each(ancestor_ids)',
  "json_each(tags, '$')",
  'json_each(notes)',
  'tasks_v AS p',
  'tasks_v',
  'json_tree(context)',
);

const { expr } = fc.letrec<{ expr: string; select: string }>((tie) => {
  const e = tie('expr');
  return {
    expr: fc.oneof(
      { depthSize: 'small', withCrossShrink: true },
      COLUMN,
      LITERAL,
      fc
        .tuple(e, fc.constantFrom('=', '<>', '<', '+', '*', '||', 'AND', 'OR', 'IS', 'IS NOT'), e)
        .map(([a, op, b]) => `${a} ${op} ${b}`),
      e.map((a) => `NOT ${a}`),
      e.map((a) => `(${a})`),
      fc
        .tuple(FUNCTION, fc.array(e, { maxLength: 3 }), fc.boolean())
        .map(([f, args, star]) => `${f}(${star && f === 'count' ? '*' : args.join(', ')})`),
      fc.tuple(e, fc.array(e, { maxLength: 3 })).map(([a, list]) => `${a} IN (${list.join(', ')})`),
      fc
        .tuple(e, fc.oneof(LITERAL, COLUMN), fc.option(LITERAL))
        .map(([a, p, esc]) => `${a} LIKE ${p}${esc ? ` ESCAPE ${esc}` : ''}`),
      fc.tuple(e, e, e).map(([a, b, c]) => `${a} BETWEEN ${b} AND ${c}`),
      fc.tuple(e, e, e).map(([a, b, c]) => `CASE WHEN ${a} THEN ${b} ELSE ${c} END`),
      e.map((a) => `CAST(${a} AS INTEGER)`),
      tie('select').map((s) => `EXISTS (${s})`),
      tie('select').map((s) => `(${s})`),
    ),
    select: fc
      .tuple(
        fc.oneof(
          fc.constant('*'),
          fc.constant('count(*)'),
          e,
          fc.tuple(e, e).map(([a, b]) => `${a}, ${b}`),
        ),
        fc.option(SOURCE),
        fc.option(e),
        fc.option(e),
        fc.option(fc.tuple(COUNT, fc.option(COUNT))),
      )
      .map(
        ([cols, from, where, order, limit]) =>
          `SELECT ${cols}${from ? ` FROM ${from}` : ''}${where ? ` WHERE ${where}` : ''}${order ? ` ORDER BY ${order}` : ''}${limit ? ` LIMIT ${limit[0]}${limit[1] ? ` OFFSET ${limit[1]}` : ''}` : ''}`,
      ),
  };
});

describe('the fragment check and SQLite agree (ADR 094)', () => {
  it(
    '[FILT-11] [FILT-18] every fragment the check accepts runs over real rows, and enough are accepted to mean it',
    async () => {
      let accepted = 0;
      await fc.assert(
        fc.asyncProperty(expr, async (sql) => {
          if (checkReadOnlySql(sql, tasksViewColumns(schema.filter)) !== null) return;
          accepted++;
          await run(sql);
        }),
        { numRuns: 4000 },
      );
      expect(accepted).toBeGreaterThan(400); // the property isn't vacuous
    },
    PROPERTY_ON_STORAGE_MS,
  ); // B-73: 4,000 cases through SQLite, 0.4 s alone, past 5 s in two full runs on a loaded Mac

  it('[FILT-18] each function runs with every number of arguments the table allows', () => {
    const db = new Database(':memory:');
    const args = (name: string, n: number) => {
      const special: Record<string, string[]> = {
        like: ["'%a%'", "'a'", "'\\'"],
        glob: ["'*a*'", "'a'"],
        replace: ["'a'", "'a'", "'b'"],
        strftime: ["'%Y'", "'2026-01-01'"],
        timediff: ["'2026-01-02'", "'2026-01-01'"],
        printf: ["'%s'", "'a'"],
        format: ["'%s'", "'a'"],
      };
      const json = SQL_FUNCTIONS[name]?.json ? ['\'["a",{"b":1}]\'', "'$[0]'", "'$[1].b'"] : [];
      const given = special[name] ?? json;
      return Array.from({ length: n }, (_, i) => given[i] ?? (SQL_FUNCTIONS[name]?.json ? "'$[0]'" : '1')).join(', ');
    };
    const prepares = (name: string, n: number) => {
      try {
        db.prepare(`SELECT ${name}(${args(name, n)}) FROM (SELECT 1 AS x)`).all();
        return true;
      } catch {
        return false;
      }
    };
    // The table may be stricter than this SQLite (3.53 takes iif() with 2 or 4, an older one may not; json_valid()'s
    // second argument can fail while running); never looser: every number of arguments it allows runs.
    const refused: string[] = [];
    for (const [name, fn] of Object.entries(SQL_FUNCTIONS)) {
      for (let n = fn.min; n <= Math.min(fn.max, fn.min + 3); n++)
        if (!prepares(name, n)) refused.push(`${name} with ${n}`);
    }
    expect(refused).toEqual([]);
  });

  it('[FILT-18] an aggregate after ORDER BY: what the check accepts SQLite runs, and what it refuses SQLite refuses too', async () => {
    const accepted = [
      '(SELECT value FROM json_each(tags) GROUP BY value ORDER BY count(*)) IS NOT NULL',
      '(SELECT max(key) + 0 FROM json_each(tags) ORDER BY count(*)) IS NOT NULL',
      '(SELECT value FROM json_each(tags) ORDER BY (SELECT count(*) FROM json_each(tags))) IS NOT NULL',
    ];
    for (const sql of accepted) {
      expect(checkReadOnlySql(sql, tasksViewColumns(schema.filter)), sql).toBeNull();
      await run(sql);
    }
    const refused = [
      '(SELECT CASE WHEN title THEN (title) ELSE title END FROM json_each(tags) ORDER BY string_agg(title, title = key))',
      '(SELECT value FROM json_each(tags) ORDER BY count(*)) IS NOT NULL',
      '(SELECT (SELECT count(*) FROM json_each(tags)) FROM json_each(tags) ORDER BY max(key)) IS NOT NULL',
    ];
    for (const sql of refused) {
      expect(checkReadOnlySql(sql, tasksViewColumns(schema.filter)), sql).not.toBeNull();
      // Straight to SQLite: compiling the filter would apply the check first.
      await expect(
        t.storage.query({
          sql: `${withTasksView(t.ctx, schema)} SELECT count(*) AS n FROM tasks_v WHERE ${sql}`,
          params: [],
        }),
        sql,
      ).rejects.toThrow(/misuse of aggregate/);
    }
  });

  it('[FILT-18] a number after GROUP BY or ORDER BY: what the check accepts SQLite runs, and what it refuses as a position SQLite refuses too', async () => {
    const select = (clause: string, term: string) => `EXISTS (SELECT title, title FROM tasks_v ${clause} ${term})`;
    for (const term of [
      '1 + 0',
      "'1'",
      'CAST(3 AS INT)',
      '(SELECT 3)',
      'NULL',
      'title OR 0',
      'NOT 0',
      'title AND title',
    ]) {
      const sql = select('ORDER BY', term);
      expect(checkReadOnlySql(sql, tasksViewColumns(schema.filter)), sql).toBeNull();
      await run(sql);
    }
    // The full run's counterexample (seed -1040488060), and each measured shape SQLite reads as a position out of range.
    // verify:fast's counterexample (seed -684584430) and each measured AND SQLite turns into 0 while reading the query.
    for (const term of [
      '(0)',
      '3',
      '0',
      '-1',
      '-(1)',
      '+(3)',
      '((3))',
      '(3) COLLATE NOCASE',
      'title IN () AND title',
      'title AND title IN ()',
      '0 AND title',
      'title AND (title AND 0)',
      '(title AND 0) AND title',
      '00 AND title',
      'title IN () AND title COLLATE NOCASE',
      '(0 AND title) COLLATE NOCASE',
      '-(0 AND title)',
      '+(title IN () AND title)',
      'title BETWEEN 0 AND 0 AND 0',
    ]) {
      for (const clause of ['ORDER BY', 'GROUP BY']) {
        const sql = select(clause, term);
        expect(checkReadOnlySql(sql, tasksViewColumns(schema.filter)), sql).toMatch(/not its number/);
        await expect(
          t.storage.query({
            sql: `${withTasksView(t.ctx, schema)} SELECT count(*) AS n FROM tasks_v WHERE ${sql}`,
            params: [],
          }),
          sql,
        ).rejects.toThrow(/term out of range/);
      }
    }
  });

  it('[FILT-18] the filter help’s and the tests’ examples run', async () => {
    for (const sql of [
      'length(title) > 40',
      "do_date <= date(:today, '+3 days')",
      'open_child_count >= 3',
      "EXISTS (SELECT 1 FROM json_each(tags) WHERE value LIKE 'call%')",
      '(SELECT count(*) FROM json_each(tags)) >= 2',
      '(SELECT total(length(value)) FROM json_each(tags) GROUP BY type HAVING count(*) > 1 ORDER BY count(*) DESC LIMIT 1) > 3',
      'id IN (SELECT parent_id FROM tasks_v AS p WHERE p.depth > 0)',
      "json_extract(tags, '$[0]') = 'work'",
    ]) {
      expect(checkReadOnlySql(sql, tasksViewColumns(schema.filter)), sql).toBeNull();
      await run(sql);
    }
  });
});

describe('quoting (R-08, R-71)', () => {
  it('[FILT-18] any text quoted as a literal reads back as itself, and as a name names itself', () => {
    const db = new Database(':memory:');
    fc.assert(
      fc.property(
        fc.string({ unit: 'binary' }).filter((s) => !s.includes('\0')),
        (text) => {
          expect(db.prepare(`SELECT ${quoteLiteral(text)} AS v`).get()).toEqual({ v: text });
          expect(db.prepare(`SELECT 1 AS ${quoteIdent(text || 'x')}`).columns()[0]?.name).toBe(text || 'x');
        },
      ),
    );
    db.close();
  });
});

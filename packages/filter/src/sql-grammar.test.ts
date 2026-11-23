import { describe, expect, it } from 'vitest';
import { tasksViewColumns } from './fields';
import { isJsonPath } from './sql-functions';
import { schema } from './testing';
import { checkReadOnlySql } from './validate';

const check = (sql: string) => checkReadOnlySql(sql, tasksViewColumns(schema));

describe('which raw SQL fragments SQLite will run (ADR 094)', () => {
  it('[FILT-11] [FILT-18] accepts the expressions of the filter help and common SQL', () => {
    for (const ok of [
      'length(title) > 40',
      "do_date <= date(:today, '+3 days')",
      'open_child_count >= 3',
      "EXISTS (SELECT 1 FROM json_each(tags) WHERE value LIKE 'call%')",
      "EXISTS (SELECT * FROM json_each(tags) AS t WHERE t.value = 'work')",
      '(SELECT count(*) FROM json_each(tags)) >= 2',
      "(SELECT group_concat(value, ', ') FROM json_each(tags)) LIKE '%a%'",
      'tasks_v.estimate IN (15, 30, 60) AND NOT (depth BETWEEN 1 AND 2)',
      "title NOT LIKE '%x\\%%' ESCAPE '\\' AND title COLLATE NOCASE = 'a'",
      "CASE WHEN status = 'open' THEN 1 WHEN status = 'done' THEN 2 ELSE 0 END = 1",
      "CASE status WHEN 'open' THEN 1 END IS NOT NULL",
      'CAST(estimate AS INTEGER) % 2 = 0 OR -estimate < ~1',
      "json_extract(tags, '$[0]') = 'work' AND json_type(ancestor_ids) = 'array'",
      'estimate ISNULL OR estimate NOTNULL OR estimate NOT NULL OR estimate IS NULL',
      "title || ' ' || coalesce(notes, '') <> ''",
      'id IN (SELECT parent_id FROM tasks_v AS p WHERE p.depth > 0)',
      'max(estimate, 1) > min(depth, 2)',
      '(SELECT total(length(value)) FROM json_each(tags) GROUP BY type HAVING count(*) > 1 ORDER BY count(*) DESC LIMIT 1) > 3',
    ]) {
      expect(check(ok), ok).toBeNull();
    }
  });

  it('[FILT-11] refuses what SQLite can’t read, with where', () => {
    const cases: [string, RegExp][] = [
      ['title = 1 +', /ends too soon/],
      ['title GLOB', /ends too soon/],
      ['estimate = = 1', /near “=”/],
      ['(estimate, depth) = (1, 2)', /near “,”/],
      ['1e5 < estimate', /Write numbers as 12 or 1\.5/], // before any name
      ['estimate < 0x10', /Write numbers as 12 or 1\.5/],
      ['estimate ! 1', /“!” can’t be read here/],
      ['estimate IS NOT DISTINCT FROM 1', /near “distinct”/],
      ["title MATCH 'x'", /near “match”/],
      ['CAST(estimate AS DECIMAL) > 1', /near “decimal”/],
      ['select', /near “select”/],
    ];
    for (const [sql, message] of cases) expect(check(sql), sql).toMatch(message);
  });

  it('[FILT-18] refuses a call SQLite would refuse: unknown, wrong arity, an aggregate in the wrong place, DISTINCT outside one', () => {
    const cases: [string, RegExp][] = [
      ['length() > 1', /Wrong number of arguments for length\(\): it takes 1\./],
      ["replace(title, 'a') = 'b'", /Wrong number of arguments for replace\(\): it takes 3\./],
      ['coalesce(title) = 1', /it takes at least 2\./],
      ['round(1, 2, 3) = 1', /it takes 1 to 2\./],
      ['count(*) > 1', /count\(\) adds up rows: use it inside \(SELECT …\)/],
      ['max(estimate) > 1', /max\(\) adds up rows/],
      ['(SELECT count(estimate) FROM json_each(tags)) > 1', /count\(\) must read a column of its own FROM/],
      ['(SELECT value FROM json_each(tags) WHERE count(*) > 1) = 1', /count\(\) adds up rows/],
      ['(SELECT count(count(*)) FROM json_each(tags)) > 1', /count\(\) adds up rows/],
      ["lower(DISTINCT title) = 'a'", /DISTINCT goes only in an aggregate/],
      ['json_each(tags) = 1', /json_each\(\) can only follow FROM/],
    ];
    for (const [sql, message] of cases) expect(check(sql), sql).toMatch(message);
  });

  it('[FILT-18] refuses what can fail while the query runs: a function that can, JSON from a column that may not hold it, a bad path, a pattern or escape that isn’t text', () => {
    const cases: [string, RegExp][] = [
      ['abs(estimate) > 1', /abs\(\) can fail on the largest numbers; use max\(x, -x\)/],
      [
        '(SELECT sum(length(value)) FROM json_each(tags)) > 1',
        /sum\(\) can fail on the largest numbers; use total\(\)/,
      ],
      ['json(notes) IS NULL', /json\(\) fails on text that isn’t JSON/],
      ["json_extract(title, '$.a') = 1", /json_extract\(\) needs a column that holds JSON, such as tags/],
      ["json_extract(tags, 'nope') = 1", /JSON paths written as text/],
      ['json_extract(tags, title) = 1', /JSON paths written as text/],
      ['EXISTS (SELECT 1 FROM json_each(notes))', /json_each\(\) needs a column that holds JSON/],
      ["EXISTS (SELECT 1 FROM json_each(tags) WHERE json_type(value) = 'x')", /needs a column that holds JSON/],
      ['title LIKE notes', /Write the pattern as text/],
      ["title LIKE '%a' ESCAPE 'ab'", /ESCAPE takes one character/],
      ["title GLOB 'a' ESCAPE 'b'", /near “escape”/],
      ["like(title, 'a') = 1", /Write the pattern as text/],
      ['likelihood(estimate > 1, 0.5)', /likelihood\(\) isn’t allowed/],
    ];
    for (const [sql, message] of cases) expect(check(sql), sql).toMatch(message);
  });

  it('[FILT-18] refuses a (SELECT …) SQLite would refuse: a column out of scope, several columns as a value, a column number, two tables', () => {
    const cases: [string, RegExp][] = [
      ['value = 1', /There is no column “value” here/],
      ['j.value = 1', /There is no column “j\.value” here/],
      ['estimate.title = 1', /There is no column “estimate\.title” here/],
      ['(SELECT value, key FROM json_each(tags)) = 1', /returns one column/],
      ['(SELECT * FROM json_each(tags)) = 1', /Name the one column/],
      ['EXISTS (SELECT *)', /Name the one column/],
      ['(SELECT value FROM json_each(tags) ORDER BY 1) = 1', /not its number/],
      ['(SELECT value FROM json_each(tags) LIMIT depth) = 1', /LIMIT and OFFSET take a whole number/],
      ['title IN (SELECT title LIMIT 1.5)', /LIMIT and OFFSET take a whole number/], // SQLite: "datatype mismatch" while running
      ['title IN (SELECT title FROM tasks_v LIMIT 1 OFFSET 1.5)', /LIMIT and OFFSET take a whole number/],
      ['title IN (SELECT title LIMIT 99999999999999999999)', /LIMIT and OFFSET take a whole number/], // beyond SQLite's integers: "datatype mismatch"
      ['title IN (SELECT title LIMIT 1 OFFSET 9223372036854775808)', /LIMIT and OFFSET take a whole number/],
      ['(SELECT value FROM json_each(tags), tasks_v) = 1', /Use one table after FROM/],
      ['(SELECT value FROM json_each(tags) JOIN tasks_v) = 1', /Use one table after FROM/],
      ['(SELECT 1 FROM task) = 1', /After FROM, use tasks_v/],
      ['(SELECT value FROM json_each(tags) HAVING count(*) > 1) = 1', /HAVING needs a GROUP BY/],
    ];
    for (const [sql, message] of cases) expect(check(sql), sql).toMatch(message);
  });

  it('[FILT-18] refuses a number SQLite would read as a column’s position after GROUP BY or ORDER BY, however it is written', () => {
    // Measured on SQLite (2026-10-13): a whole number in any parentheses, behind + or -, decimal or hex, with COLLATE or a
    // direction after it, is a position, refused outside 1…N. The check refuses every such term (stricter, ADR 094).
    // The full run's counterexample (seed -1040488060): "EXISTS (SELECT title, title ORDER BY (0))".
    for (const term of ['1', '(0)', '((2))', '-1', '-(1)', '+(3)', '(3) COLLATE NOCASE', '3 DESC', '1.0']) {
      for (const clause of ['ORDER BY', 'GROUP BY']) {
        if (clause === 'GROUP BY' && term.endsWith('DESC')) continue;
        const sql = `EXISTS (SELECT title, title FROM tasks_v ${clause} ${term})`;
        expect(check(sql), sql).toMatch(/not its number/);
      }
    }
    expect(check('EXISTS (SELECT title, title FROM tasks_v ORDER BY 0x3)')).toMatch(/Write numbers as/); // hex: never read
    // Measured too: SQLite turns an AND with a 0 or an empty `IN ()` in it into 0 while it reads the
    // query, through parentheses, nested ANDs, COLLATE and + or -; that 0 is then a position. The check refuses an AND
    // with any number or `IN ()` in it (stricter). verify:fast's counterexample (seed -684584430):
    // "(SELECT title ORDER BY title IN () AND title)".
    for (const term of [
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
        const sql = `EXISTS (SELECT title, title FROM tasks_v ${clause} ${term})`;
        expect(check(sql), sql).toMatch(/not its number/);
      }
    }
    // A value that isn't a position: an expression, a string, a sub-select, an OR, a NOT, an AND of columns. (`title IN ()`
    // alone SQLite takes, as false, not 0; the check refuses it with the AND it usually comes in: stricter.)
    for (const term of [
      '1 + 0',
      "'1'",
      'CAST(3 AS INT)',
      '(SELECT 3)',
      'NULL',
      'title',
      'title OR 0',
      'NOT 0',
      'title AND title',
    ]) {
      const sql = `EXISTS (SELECT title, title FROM tasks_v ORDER BY ${term})`;
      expect(check(sql), sql).toBeNull();
    }
  });

  it('[FILT-18] takes an aggregate after ORDER BY only in a select that already adds up rows, by GROUP BY or in its columns', () => {
    for (const ok of [
      '(SELECT value FROM json_each(tags) GROUP BY value ORDER BY count(*)) = 1',
      '(SELECT max(key) + 0 FROM json_each(tags) ORDER BY count(*)) = 1',
      '(SELECT value FROM json_each(tags) ORDER BY (SELECT count(*) FROM json_each(tags))) = 1',
    ])
      expect(check(ok), ok).toBeNull();
    for (const refused of [
      // The full run's counterexample (seed 191589068): SQLite says "misuse of aggregate: string_agg()".
      '(SELECT CASE WHEN title THEN (title) ELSE title END FROM json_each(tags) ORDER BY string_agg(title, title = key))',
      '(SELECT value FROM json_each(tags) ORDER BY count(*)) = 1',
      '(SELECT (SELECT count(*) FROM json_each(tags)) FROM json_each(tags) ORDER BY max(key)) = 1', // the columns' aggregate is the inner select's
    ])
      expect(check(refused), refused).toMatch(
        /An aggregate after ORDER BY needs GROUP BY, or an aggregate in the columns/,
      );
  });

  it('[FILT-18] reads a JSON path only in its written forms', () => {
    for (const p of ['$', '$.a', '$.a_1.b', '$[0]', '$[#]', '$[#-1]', '$."a b"', '$.a[2].b'])
      expect(isJsonPath(p), p).toBe(true);
    for (const p of ['', 'a', '$.', '$[a]', '$[-1]', '$..a', ' $']) expect(isJsonPath(p), p).toBe(false);
  });
});

describe('a subquery over tasks_v (the filter review, 2026-11-22)', () => {
  it('[FILT-28] a column without its table in the WHERE of a subquery over tasks_v is refused, with the names to use', () => {
    expect(check('EXISTS (SELECT 1 FROM tasks_v c WHERE c.parent_id = id)')).toBe(
      "In a subquery over tasks_v, name “id” by its table: c.id for the subquery's task, tasks_v.id for the task being tested.",
    );
    expect(check('EXISTS (SELECT 1 FROM tasks_v WHERE parent_id = 1)')).toBe(
      "In a subquery over tasks_v, give its tasks_v a name, as in FROM tasks_v c, then name “parent_id” by its table: c.parent_id for the subquery's task, tasks_v.parent_id for the task being tested.",
    );
    // review F3 of 50b30a5: without a name of its own, tasks_v.id is the subquery's own
    expect(check('EXISTS (SELECT 1 FROM tasks_v WHERE tasks_v.parent_id = tasks_v.id)')).toMatch(
      /give its tasks_v a name/,
    );
    // review F6 of 50b30a5: HAVING too
    expect(check('EXISTS (SELECT parent_id FROM tasks_v c GROUP BY c.parent_id HAVING count(*) > depth)')).toMatch(
      /name “depth”/,
    );
    expect(check("EXISTS (SELECT 1 FROM tasks_v c WHERE c.parent_id = tasks_v.id AND c.status = 'open')")).toBeNull();
    expect(check('id IN (SELECT parent_id FROM tasks_v AS p WHERE p.depth > 0)')).toBeNull(); // its columns: the subquery's own
    expect(check("EXISTS (SELECT 1 FROM json_each(tags) WHERE value LIKE 'call%')")).toBeNull();
  });
});

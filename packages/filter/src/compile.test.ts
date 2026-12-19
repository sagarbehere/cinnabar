import Database from 'better-sqlite3';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { evaluableFilterArb } from './arbitraries';
import type { Filter } from './ast';
import { compileFilter, quoteIdent } from './compile';
import { DEFAULT_WEEK_START } from './dates';
import { evaluateFilter, type TaskRow } from './evaluate';
import { BUILTIN_FIELDS, findField, instantColumnOf } from './fields';
import { ctx, PROPERTIES, FIXTURE_TODAY } from './testing';

// A stand-in `tasks_v` table with every column the test context knows about. The real projection
// lives in packages/storage; the fixture-based compiler check is in tests/integration.
const COLUMNS = [
  'id',
  'ancestor_ids',
  ...BUILTIN_FIELDS.map((f) => f.name),
  ...BUILTIN_FIELDS.flatMap((f) => instantColumnOf(f) ?? []),
  ...PROPERTIES.flatMap((p) =>
    p.type === 'select' ? [p.key, `${p.key}__rank`] : p.type === 'date' ? [p.key, `${p.key}__at`] : [p.key],
  ),
];
const JSON_COLUMNS = new Set(['tags', 'ancestor_ids', 'context']);

let db: Database.Database;
const insert = (row: TaskRow) => {
  const values = COLUMNS.map((c) => {
    const v = row[c];
    if (JSON_COLUMNS.has(c)) return v === undefined || v === null ? null : JSON.stringify(v);
    if (findField(ctx, c)?.type === 'boolean') return Number(v ?? false); // like tasks_v: a yes/no is never empty ([DATA-31])
    return v ?? null;
  });
  db.prepare(
    `INSERT INTO tasks_v (${COLUMNS.map(quoteIdent).join(', ')}) VALUES (${COLUMNS.map(() => '?').join(', ')})`,
  ).run(...values);
};
const query = (filter: Filter): string[] => {
  const { sql, params } = compileFilter(filter, ctx);
  return (db.prepare(`SELECT id FROM tasks_v WHERE ${sql} ORDER BY id`).all(...params) as { id: string }[]).map(
    (r) => r.id,
  );
};

const ROWS: TaskRow[] = [
  {
    id: 't1',
    title: 'Todo app',
    status: 'open',
    kind: 'task',
    ancestor_ids: [],
    parent_id: null,
    tags: ['work'],
    do_date: FIXTURE_TODAY,
    priority: 'o-p1',
    priority__rank: 0,
    depth: 0,
  },
  {
    id: 't5',
    title: 'Evolu spike',
    status: 'open',
    kind: 'task',
    ancestor_ids: ['t1'],
    parent_id: 't1',
    tags: [],
    do_date: '2026-09-21',
    deadline: '2026-10-03',
    priority: 'o-p2',
    priority__rank: 1,
    estimate: 120,
    depth: 1,
  },
  {
    id: 't6',
    title: 'Raw SQL WHERE',
    status: 'open',
    kind: 'task',
    ancestor_ids: ['t5', 't1'],
    parent_id: 't5',
    tags: ['sync', 'spike'],
    do_date: '2026-09-28',
    priority: 'o-p3',
    priority__rank: 2,
    estimate: 60,
    depth: 2,
  },
  {
    id: 't7',
    title: 'Call electrician',
    status: 'done',
    kind: 'task',
    ancestor_ids: [],
    parent_id: null,
    tags: ['calls'],
    do_date: null,
    energy: 'o-high',
    energy__rank: 0,
    estimate: 15,
    depth: 0,
  },
  {
    id: 't8',
    title: 'Straße',
    status: 'done',
    kind: 'task',
    ancestor_ids: [],
    parent_id: null,
    tags: null,
    energy: null,
    due_date: '2026-10-05',
    depth: 0,
  },
  // [DATA-48] Fixed times whose instants fall on the next day in Tokyo, the test context's zone: 08:00 in Los Angeles.
  {
    id: 't9',
    title: 'Timed',
    status: 'open',
    kind: 'task',
    ancestor_ids: [],
    parent_id: null,
    tags: [],
    due_date: '2026-09-28',
    due_at: '2026-09-28T15:00:00.000Z',
    deadline: FIXTURE_TODAY,
    deadline_at: '2026-09-27T15:00:00.000Z',
    depth: 0,
  },
];

beforeAll(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE tasks_v (${COLUMNS.map(quoteIdent).join(', ')})`);
  ROWS.forEach(insert);
});

describe('SQL compilation', () => {
  it('[FILT-29] text =, !=, in and not in ignore case, A to Z only, as the evaluator does; ß and other letters keep their case', () => {
    const title = (op: Filter) => [
      query(op),
      ROWS.filter((r) => evaluateFilter(op, r, ctx))
        .map((r) => r.id)
        .sort(),
    ];
    for (const [f, ids] of [
      [{ field: 'title', op: 'eq', value: 'todo APP' }, ['t1']],
      [{ field: 'title', op: 'in', value: ['TODO app', 'evolu SPIKE'] }, ['t1', 't5']],
      [{ field: 'title', op: 'eq', value: 'STRASSE' }, []], // folding isn't Unicode's (ADR 227 decision 4)
      [{ field: 'title', op: 'eq', value: 'straße' }, ['t8']],
    ] as [Filter, string[]][])
      expect(title(f), JSON.stringify(f)).toEqual([ids, ids]);
    const notTodo = title({ field: 'title', op: 'neq', value: 'TODO APP' });
    expect([notTodo[0]?.includes('t1'), notTodo[1]?.includes('t1')]).toEqual([false, false]);
    expect(title({ field: 'title', op: 'nin', value: ['todo app'] })[0]).not.toContain('t1');
  });

  it('[FILT-08] binds user values as parameters, never splicing them into SQL', () => {
    const evil = "x'); DROP TABLE tasks_v; --";
    const { sql, params } = compileFilter({ field: 'title', op: 'eq', value: evil }, ctx);
    expect(sql).not.toContain(evil);
    expect(sql).not.toContain('DROP');
    expect(params).toEqual([evil]);
    expect(query({ field: 'title', op: 'eq', value: evil })).toEqual([]);
    expect(db.prepare('SELECT count(*) AS n FROM tasks_v').get()).toEqual({ n: ROWS.length });
  });

  it('[FILT-09] resolves relative dates to bound parameters for the given local today', () => {
    const { params } = compileFilter({ field: 'do_date', op: 'lte', value: { rel: 'today' } }, ctx);
    expect(params).toEqual(['2026-09-28']); // do < tomorrow
    expect(query({ field: 'do_date', op: 'lte', value: { rel: 'today' } })).toEqual(['t1', 't5']);
    expect(query({ field: 'do_date', op: 'eq', value: { rel: 'tomorrow' } })).toEqual(['t6']);
    const later = compileFilter(
      { field: 'do_date', op: 'lte', value: { rel: 'today' } },
      { ...ctx, today: '2026-10-01' },
    );
    expect(later.params).toEqual(['2026-10-02']);
  });

  it('[FILT-02] [DATA-27] week-relative values follow the week-start setting (the default is Monday)', () => {
    const thisWeek: Filter = { field: 'do_date', op: 'within', value: { rel: 'this_week' } };
    expect(compileFilter(thisWeek, ctx).params).toEqual(['2026-09-21', '2026-09-28']); // Mon 21 – Sun 27
    expect(compileFilter(thisWeek, { ...ctx, weekStart: DEFAULT_WEEK_START }).params).toEqual([
      '2026-09-21',
      '2026-09-28',
    ]);
    expect(compileFilter(thisWeek, { ...ctx, weekStart: 7 }).params).toEqual([FIXTURE_TODAY, '2026-10-04']); // Sun 27 – Sat 3
    expect(query(thisWeek)).toEqual(['t1', 't5']);
    expect(compileFilter({ field: 'do_date', op: 'eq', value: { rel: 'end_of_week' } }, ctx).params).toEqual([
      FIXTURE_TODAY,
      '2026-09-28',
    ]);
  });

  it('[FILT-10] under matches descendants, and the task itself with includeSelf', () => {
    expect(query({ under: 't1' })).toEqual(['t5', 't6']);
    expect(query({ under: 't1', includeSelf: true })).toEqual(['t1', 't5', 't6']);
    expect(query({ under: 't6' })).toEqual([]);
    expect(compileFilter({ under: 't1' }, ctx).sql).toMatch(/instr\(ancestor_ids, json_quote\(/); // tasks_v's tree, not a walk of its own (R-09)
    expect(compileFilter({ under: 't1' }, ctx).sql).not.toMatch(/RECURSIVE/);
  });

  it('[FILT-03] select comparisons use option order, highest first', () => {
    expect(query({ field: 'priority', op: 'gte', value: 'o-p2' })).toEqual(['t1', 't5']);
    expect(query({ field: 'priority', op: 'gt', value: 'o-p2' })).toEqual(['t1']);
    expect(query({ field: 'priority', op: 'lte', value: 'o-p2' })).toEqual(['t5', 't6']);
    expect(query({ field: 'priority', op: 'lt', value: 'o-p2' })).toEqual(['t6']);
  });

  it('[FILT-16] empty values: comparisons never match them, neq/nin/has_none do', () => {
    expect(query({ field: 'energy', op: 'eq', value: 'o-high' })).toEqual(['t7']);
    expect(query({ field: 'energy', op: 'neq', value: 'o-high' })).toEqual(['t1', 't5', 't6', 't8', 't9']);
    expect(query({ field: 'priority', op: 'gte', value: 'o-p4' })).toEqual(['t1', 't5', 't6']);
    expect(query({ field: 'estimate', op: 'lt', value: 1000 })).toEqual(['t5', 't6', 't7']);
    expect(query({ field: 'energy', op: 'nin', value: ['o-high'] })).toEqual(['t1', 't5', 't6', 't8', 't9']);
    expect(query({ field: 'tags', op: 'has_none', value: ['work'] })).toEqual(['t5', 't6', 't7', 't8', 't9']);
    expect(query({ field: 'tags', op: 'is_empty' })).toEqual(['t5', 't8', 't9']);
    expect(query({ not: { field: 'energy', op: 'eq', value: 'o-high' } })).toEqual(['t1', 't5', 't6', 't8', 't9']);
    expect(query({ field: 'deadline', op: 'neq', value: '2026-10-03' })).toEqual(['t1', 't6', 't7', 't8', 't9']);
  });

  it('[DATA-48] a fixed time is on its instant’s day in the clock’s zone, by SQL and by the evaluator', () => {
    const on = (field: string, day: string) => ({ field, op: 'eq', value: day }) as const;
    for (const [filter, ids] of [
      [on('due_date', '2026-09-29'), ['t9']],
      [on('due_date', '2026-09-28'), []],
      [on('deadline', '2026-09-28'), ['t9']],
    ] as const) {
      expect(query(filter), JSON.stringify(filter)).toEqual(ids);
      expect(ROWS.filter((r) => evaluateFilter(filter, r, ctx)).map((r) => r.id)).toEqual(ids);
    }
  });

  it('[FILT-09] a timestamp’s day starts in the clock’s zone, never the host’s (ADR 073)', () => {
    const created = { field: 'created', op: 'eq', value: { rel: 'today' } } as const;
    expect(compileFilter(created, ctx).params).toEqual(['2026-09-26T15:00:00.000Z', '2026-09-27T15:00:00.000Z']);
    expect(compileFilter(created, { ...ctx, dayStart: (d) => `${d}T00:00:00.000Z` }).params).toEqual([
      '2026-09-27T00:00:00.000Z',
      '2026-09-28T00:00:00.000Z',
    ]);
  });

  it('[FILT-16] SQL and the reference evaluator agree on every generated filter', () => {
    const rowArb = fc.record(
      {
        id: fc.constant(''),
        title: fc.constantFrom('Todo app', 'straße', 'Call', '', null),
        notes: fc.constantFrom('a;b', null, ''),
        status: fc.constantFrom('open', 'done'),
        kind: fc.constantFrom('task', 'reminder'),
        do_date: fc.constantFrom(null, '2026-09-20', FIXTURE_TODAY, '2026-09-28', '2026-10-31'),
        deadline: fc.constantFrom(null, '2026-09-30'),
        // Either side of the day's start in the context's zone (Tokyo, 26 Sep 15:00 UTC) and of UTC's midnight.
        created_at: fc.constantFrom(
          '2026-09-27T09:30:00.000Z',
          '2026-09-26T23:59:59.999Z',
          '2026-09-26T14:59:59.999Z',
          '2026-09-26T15:00:00.000Z',
        ),
        tags: fc.constantFrom(null, [], ['work'], ['calls', 'work'], ['äö()']),
        priority: fc.constantFrom(null, 'o-p1', 'o-p3'),
        estimate: fc.constantFrom(null, 0, 45, 60),
        points: fc.constantFrom(null, -3, 0.5, 7),
        billable: fc.constantFrom(null, 0, 1),
        do_time: fc.constantFrom(null, '09:30'),
        context: fc.constantFrom(null, [], ['o-laptop'], ['o-phone', 'o-errand']),
        depth: fc.constantFrom(0, 1, 3),
        inbox: fc.constantFrom(0, 1),
        someday: fc.constantFrom(0, 1),
      },
      { requiredKeys: [] },
    );
    const rows = fc.sample(rowArb, { numRuns: 60, seed: 42 }).map((r, i) => {
      const priority = (r as TaskRow).priority as string | null | undefined;
      return {
        ...r,
        id: `r${String(i).padStart(2, '0')}`,
        inbox: (r as TaskRow).inbox ?? 0, // tasks_v coalesces these, so never null
        someday: (r as TaskRow).someday ?? 0,
        priority__rank: priority ? ['o-p1', 'o-p2', 'o-p3', 'o-p4'].indexOf(priority) : null,
        ancestor_ids: i % 3 === 0 ? ['t1'] : [],
        parent_id: i % 3 === 0 ? 't1' : null,
      } as TaskRow;
    });
    db.exec("DELETE FROM tasks_v WHERE id LIKE 'r%'");
    rows.forEach(insert);
    const decoded = rows.map((r) => ({ ...r, tags: r.tags ?? null, context: r.context ?? null }));
    fc.assert(
      fc.property(evaluableFilterArb, (filter) => {
        const expected = decoded
          .filter((r) => evaluateFilter(filter, r, ctx))
          .map((r) => r.id)
          .sort();
        const actual = query(filter).filter((id) => id.startsWith('r'));
        expect(actual).toEqual(expected);
      }),
      { numRuns: 2000 },
    );
  });
});

describe('raw SQL fragments against tasks_v', () => {
  const accepted = [
    'estimate < 60',
    'priority__rank <= 1 AND depth > 0',
    "EXISTS (SELECT 1 FROM json_each(tags) WHERE value = 'work')",
    "EXISTS (SELECT 1 FROM json_each(tags) AS j WHERE j.value LIKE 'w%')",
    'coalesce("deadline", do_date) <= \'2026-10-01\'',
    "lower(title) GLOB '*todo*' OR instr(title, '?') > 0",
    'CAST(estimate AS INTEGER) BETWEEN 10 AND 100',
    "CASE WHEN status = 'open' THEN 1 ELSE 0 END = 1",
    'json_array_length(tags) > 1 AND max(points, -points) IS NOT NULL',
  ];
  const rejected: [string, RegExp][] = [
    ['nonsense_column > 1', /Unknown column "nonsense_column"/],
    ["regexp(title, 'x')", /Unknown SQL function "regexp"/],
    ['"no such" = 1', /Unknown column "no such"/],
    ['EXISTS (SELECT 1 FROM task)', /After FROM, use tasks_v, json_each\(…\) or json_tree\(…\)/],
    ['WITH x AS (SELECT 1) SELECT 1', /WITH/],
    ['abs(points) > 1', /abs\(\) can fail on the largest numbers/], // ADR 094: it can fail while the query runs
  ];

  it('[FILT-19] :today and the other named dates become bound dates, resolved at compile time', () => {
    const c = compileFilter(
      { sql: "do_date >= :yesterday AND do_date < date(:tomorrow, '+1 day') AND title <> ':today'" },
      ctx,
    );
    expect(c.params).toEqual(['2026-09-26', '2026-09-28']); // ctx.today is FIXTURE_TODAY, Sunday 27 September; the quoted one stays text
    expect(c.sql).not.toContain(':yesterday');
    expect(query({ sql: 'do_date = :today' })).toEqual(query({ field: 'do_date', op: 'eq', value: { rel: 'today' } }));
    expect(query({ sql: 'do_date = :today' }).length).toBeGreaterThan(0);
    expect(() => compileFilter({ sql: 'do_date = :someday' }, ctx)).toThrow('Unknown date ":someday"');
  });

  it('[FILT-18] every accepted fragment runs, and unknown names are rejected before reaching storage', () => {
    for (const sql of accepted) {
      expect(() => query({ sql }), sql).not.toThrow();
    }
    for (const [sql, message] of rejected) {
      expect(() => compileFilter({ sql }, ctx), sql).toThrow(message);
    }
  });
});

import Database from 'better-sqlite3';
import fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Filter } from './ast';
import { compileFilter, quoteIdent, type CompileContext } from './compile';
import { addDays } from './dates';
import { evaluateFilter, type TaskRow } from './evaluate';
import { formatConditionValue, formatFilter } from './format';
import { invertFilter } from './invert';
import { namesNow, nowInstant } from './now';
import { parseFilter, readConditionValue } from './parse';
import { validateFilter } from './validate';
import { ctx, invertCtx, schema, FIXTURE_TODAY } from './testing';

// ADR 200 decision 11. The test context's clock is in Tokyo (UTC+9), at 10:30 on the fixture's today, Sunday 27 September.
const day = (n: number) => addDays(FIXTURE_TODAY, n); // n days from the fixture's today
/** The instant of a time of day in Tokyo, `n` days from the fixture's today. */
const at = (n: number, hhmm: string) => new Date(Date.parse(`${day(n)}T${hhmm}:00.000+09:00`)).toISOString();
/** The context at another time of day in Tokyo, `n` days from the fixture's today. */
const atTokyo = (n: number, hhmm: string): CompileContext => ({ ...ctx, now: Date.parse(at(n, hhmm)) });

/** A clock in New York, whose clocks change ([DATA-49]): its day starts and local times by Intl, as core's clock reads them. */
const nyParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});
const nyLocal = (instant: string) => {
  const p = Object.fromEntries(nyParts.formatToParts(Date.parse(instant)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
const NEW_YORK: CompileContext = {
  ...ctx,
  localDateTime: nyLocal,
  dayStart: (d) =>
    [4, 5]
      .map((h) => new Date(Date.parse(`${d}T0${h}:00:00.000Z`)).toISOString())
      .find((i) => nyLocal(i) === `${d} 00:00`) as string,
};

const COLUMNS = [
  'id',
  'status',
  'due_date',
  'due_at',
  'do_date',
  'do_time',
  'deadline',
  'deadline_at',
  'completed_at',
  'created_at',
  'started',
  'started__at',
];
const ROWS: TaskRow[] = [
  { id: 'a', status: 'open', kind: 'task', due_date: day(0), due_at: at(0, '10:29') }, // a fixed time: 10:29
  { id: 'b', status: 'open', kind: 'task', due_date: day(0), due_at: at(0, '10:30') },
  { id: 'c', status: 'open', kind: 'task', due_date: day(0), due_at: at(0, '10:31') },
  { id: 'd', status: 'open', kind: 'task', due_date: day(0) }, // untimed: today, yesterday, tomorrow
  { id: 'e', status: 'open', kind: 'task', due_date: day(-1) },
  { id: 'f', status: 'open', kind: 'task', due_date: day(1) },
  { id: 'g', status: 'open', kind: 'task', do_date: day(0), do_time: '10:29' }, // a floating do time
  { id: 'h', status: 'open', kind: 'task', do_date: day(0), do_time: '10:30' },
  { id: 'i', status: 'open', kind: 'task', do_date: day(0) },
  { id: 'j', status: 'done', kind: 'task', completed_at: at(0, '09:00') },
  { id: 'm', status: 'done', kind: 'task', completed_at: at(0, '10:30').replace(':00.000Z', ':10.000Z') }, // 10 seconds into now's minute
  { id: 'k', status: 'open', kind: 'task', do_date: day(1), do_time: '00:30' }, // after midnight
  { id: 'z', status: 'open', kind: 'task' }, // no dates at all
  { id: 'p', status: 'open', kind: 'task', started: day(0), started__at: at(0, '10:29') }, // [PROP-27] a date property with a time: fixed, like a due time
  { id: 'q', status: 'open', kind: 'task', started: day(0) }, // and one without
];

/** A stand-in `tasks_v` holding `rows`. */
function tableOf(rows: readonly TaskRow[]): Database.Database {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE tasks_v (${COLUMNS.map(quoteIdent).join(', ')})`);
  for (const r of rows)
    db.prepare(`INSERT INTO tasks_v VALUES (${COLUMNS.map(() => '?').join(', ')})`).run(
      ...COLUMNS.map((c) => r[c] ?? null),
    );
  return db;
}
let db: Database.Database;
beforeAll(() => void (db = tableOf(ROWS)));

/** The ids a filter matches among `rows` (in `table`) at the context's moment: the compiled SQL's, checked against the reference evaluator's ([FILT-13]). */
function agreed(table: Database.Database, rows: readonly TaskRow[], f: Filter, time: CompileContext): string[] {
  const { sql, params } = compileFilter(f, time);
  const compiled = (
    table.prepare(`SELECT id FROM tasks_v WHERE ${sql} ORDER BY id`).all(...params) as { id: string }[]
  ).map((r) => r.id);
  expect(compiled, JSON.stringify(f)).toEqual(
    rows
      .filter((r) => evaluateFilter(f, r, time))
      .map((r) => r.id)
      .sort(),
  );
  return compiled;
}

const filter = (text: string): Filter => {
  const r = parseFilter(text, schema);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};
/** The tasks a filter matches at the context's moment: the compiled SQL's, checked against the reference evaluator's ([FILT-13]). */
const matches = (text: string, time: CompileContext = ctx): string[] => agreed(db, ROWS, filter(text), time);

describe('now in a filter (ADR 200 decision 11)', () => {
  it('[FILT-22] [FILT-09] a fixed time compares by its instant, now truncated to the minute: due < now from the minute after its time', () => {
    expect(matches('due < now')).toEqual(['a', 'e']); // 10:29, and yesterday's untimed
    expect(matches('due = now')).toEqual(['b', 'd']); // 10:30's minute; today's untimed lasts all day ([FILT-23])
    expect(matches('due > now')).toEqual(['c', 'f']);
    expect(matches('due < now', { ...ctx, now: Date.parse(at(0, '10:30')) + 59_999 })).toEqual(['a', 'e']); // 10:30:59.999 is still 10:30
    expect(nowInstant({ now: Date.parse(at(0, '10:30')) + 42_123 })).toBe(at(0, '10:30'));
  });

  it('[FILT-22] [PROP-27] a date property with a time compares by its instant, as a due time does; without one, by its whole day', () => {
    expect(matches('started < now')).toEqual(['p']);
    expect(matches('started <= now')).toEqual(['p', 'q']);
    expect(matches('started within next 3h')).toEqual(['q']);
    expect(matches('started = today')).toEqual(['p', 'q']);
  });

  it('[FILT-22] now moved by hours or minutes: now+3h is 13:30, now-1m is 10:29', () => {
    expect(matches('due < now+3h')).toEqual(['a', 'b', 'c', 'e']); // today's untimed day hasn't ended at 13:30
    expect(matches('due <= now-1m')).toEqual(['a', 'd', 'e']); // today's untimed day has begun
  });

  it('[FILT-22] a floating do time compares its date and time of day with the clock’s, as text', () => {
    expect(matches('do < now')).toEqual(['g']);
    expect(matches('do = now')).toEqual(['h', 'i']); // 10:30, and today untimed
    expect(compileFilter(filter('do < now'), ctx).params).toContain(`${day(0)} 10:30`); // no instant worked out in SQL
  });

  it('[FILT-22] a timestamp compares by its instant, cut to its minute as now is; an empty value matches only !=', () => {
    expect(matches('completed < now')).toEqual(['j']); // not 10:30:10, in now's minute
    expect(matches('completed = now')).toEqual(['m']);
    expect(matches('completed within past 3h')).toEqual(['j']); // 07:30 to 10:30
    expect(matches('completed within next 3h')).toEqual(['m']);
    expect(matches('due != now')).toEqual(['a', 'c', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'm', 'p', 'q', 'z']);
  });

  it('[FILT-23] an untimed date is its whole day: <= and >= now all day, < now once it has ended, > now before it begins', () => {
    expect(matches('due <= now')).toEqual(['a', 'b', 'd', 'e']);
    expect(matches('due >= now')).toEqual(['b', 'c', 'd', 'f']);
    expect(matches('due < now', atTokyo(1, '00:00'))).toEqual(['a', 'b', 'c', 'd', 'e']); // today's has ended
    expect(matches('due > now', atTokyo(0, '23:59'))).toEqual(['f']);
  });

  it('[FILT-22] [FILT-23] next 3h is from now up to now plus 3 hours, past 3h the 3 hours before now: they share no minute', () => {
    expect(matches('due within next 3h')).toEqual(['b', 'c', 'd']); // 10:30 to 13:30; today's untimed overlaps
    expect(matches('due within past 3h')).toEqual(['a', 'd']); // 07:30 to 10:30, not 10:30 itself
  });

  it('[FILT-23] an untimed date is within a span when its day overlaps it: next 3h at 21:00 doesn’t reach tomorrow, at 23:00 it does', () => {
    expect(matches('due within next 3h', atTokyo(0, '21:00'))).toEqual(['d']);
    expect(matches('due within next 3h', atTokyo(0, '23:00'))).toEqual(['d', 'f']);
  });

  it('[FILT-23] a floating do time is compared with a span’s ends as dates and times of day: across midnight too', () => {
    expect(matches('do within next 3h', atTokyo(0, '23:00'))).toEqual(['i', 'k']); // 23:00 to 02:00: 00:30 tomorrow
    expect(matches('do within next 3h', atTokyo(0, '21:00'))).toEqual(['i']);
  });

  it('[FILT-23] D120: at a change of the clocks, a span on a floating do time is never shorter on the clock than its hours', () => {
    // New York: the clocks go back at 02:00 EDT on 1 November 2026 (01:30 happens twice) and forward at 02:00 EST on 8 March.
    const rows: TaskRow[] = [
      '2026-11-01 01:30',
      '2026-11-01 01:45',
      '2026-11-01 02:15',
      '2026-11-01 02:45',
      '2026-03-08 03:00',
      '2026-03-08 03:45',
      '2026-11-01 00:45',
    ].map((local, i) => ({
      id: `n${i}`,
      status: 'open',
      kind: 'task',
      do_date: local.slice(0, 10),
      do_time: local.slice(11),
    }));
    const table = tableOf(rows);
    expect(
      agreed(table, rows, filter('do within next 1h'), { ...NEW_YORK, now: Date.parse('2026-11-01T05:30:00.000Z') }),
    ).toEqual(['n0', 'n1', 'n2']); // 01:30 EDT: to 02:30
    expect(
      agreed(table, rows, filter('do within past 1h'), { ...NEW_YORK, now: Date.parse('2026-11-01T06:30:00.000Z') }),
    ).toEqual(['n6']); // 01:30 EST: from 00:30 to now's 01:30, not after it
    expect(
      agreed(table, rows, filter('do within next 1h'), { ...NEW_YORK, now: Date.parse('2026-03-08T06:30:00.000Z') }),
    ).toEqual(['n4']); // 01:30 EST: to 03:30 EDT
    expect(
      agreed(table, rows, filter('do within past 1h'), { ...NEW_YORK, now: Date.parse('2026-03-08T07:30:00.000Z') }),
    ).toEqual(['n4']); // 03:30 EDT: from 01:30 EST, the real start
  });

  it('[FILT-13] [FILT-22] [FILT-23] at any moment, SQL and the reference evaluator agree on every condition on now', () => {
    const NOW_OPS = ['eq', 'neq', 'lt', 'lte', 'gt', 'gte'] as const;
    const field = fc.constantFrom('due_date', 'do_date', 'deadline', 'completed_at', 'started');
    const onNow = fc.oneof(
      fc
        .tuple(field, fc.constantFrom(...NOW_OPS), fc.integer({ min: -3000, max: 3000 }))
        .map(([f, op, nowMinutes]): Filter => ({ field: f, op, value: { rel: nowMinutes ? { nowMinutes } : 'now' } })),
      fc.tuple(field, fc.boolean(), fc.integer({ min: 1, max: 48 })).map(([f, next, h]): Filter => ({
        field: f,
        op: 'within',
        value: { rel: next ? { nextHours: h } : { pastHours: h } },
      })),
    );
    const dst: TaskRow[] = [
      '2026-11-01 00:59',
      '2026-11-01 01:30',
      '2026-11-01 02:00',
      '2026-03-08 01:59',
      '2026-03-08 03:00',
    ].map((local, i) => ({
      id: `n${i}`,
      status: 'open',
      kind: 'task',
      do_date: local.slice(0, 10),
      do_time: local.slice(11),
      due_date: local.slice(0, 10),
    }));
    const dstTable = tableOf(dst);
    const minutes = (from: string, span: number) =>
      fc.integer({ min: 0, max: span }).map((m) => Date.parse(from) + m * 60_000 + (m % 7) * 1_000);
    fc.assert(
      fc.property(onNow, minutes(at(-2, '00:00'), 5 * 1440), (f, now) => void agreed(db, ROWS, f, { ...ctx, now })),
      { numRuns: 400 },
    );
    for (const from of ['2026-11-01T03:00:00.000Z', '2026-03-08T05:00:00.000Z']) {
      fc.assert(
        fc.property(onNow, minutes(from, 300), (f, now) => void agreed(dstTable, dst, f, { ...NEW_YORK, now })),
        { numRuns: 200 },
      );
    }
  });

  it('[FILT-22] the text: now, now+3h, now-90m and the spans read back as written; a text "now" is quoted', () => {
    for (const text of [
      'due < now',
      'due >= now+3h',
      'do <= now-90m',
      'due within next 3h',
      'completed within past 24h',
    ]) {
      expect(formatFilter(filter(text), schema)).toBe(text);
    }
    expect(formatFilter(filter('due < now+120m'), schema)).toBe('due < now+2h');
    expect(filter('due < now-30m')).toEqual({ field: 'due_date', op: 'lt', value: { rel: { nowMinutes: -30 } } });
    expect(formatFilter({ field: 'title', op: 'eq', value: 'now' }, schema)).toBe('title = "now"');
    expect(formatFilter({ field: 'title', op: 'eq', value: 'now+3h' }, schema)).toBe('title = "now+3h"');
  });

  it('[FILT-22] [UI-20] the view editor’s value box reads now and spans of hours, and shows them as typed (ADR 119)', () => {
    for (const [op, text] of [
      ['lt', 'now+2h'],
      ['gte', 'now'],
      ['within', 'next 3h'],
    ] as const) {
      const r = readConditionValue(schema, 'due_date', op, text);
      if (!r.ok) throw new Error(r.error);
      expect(formatConditionValue(r.condition, schema)).toBe(text);
    }
  });

  it('[FILT-22] [FILT-17] now goes with dates and timestamps, by = != < <= > >=; a span needs an hour at least, and ten years at most', () => {
    const error = (text: string) => {
      const r = parseFilter(text, schema);
      return r.ok ? null : r.error.message;
    };
    expect(error('estimate < now')).toMatch(/doesn't take relative dates/);
    expect(error('due within next 0h')).toMatch(/A span needs a whole number/);
    expect(error('due <= next 0h')).toMatch(/A span needs a whole number/); // whatever operator takes it (review F2 of 05ad27a)
    expect(error('due < now+99999999h')).toMatch(/at most ten years/);
    expect(error('due within next 87841h')).toMatch(/at most ten years/);
    expect(error('due within next 87840h')).toBeNull();
  });

  it('[FILT-22] [PROP-12] R-403: a stored span or shift with two keys is no span: the view needs repair, not each reader taking another key', () => {
    for (const rel of [
      { nextHours: 3, pastDays: 2 },
      { pastDays: 2, nextHours: 0.5 },
    ]) {
      expect(
        validateFilter({ field: 'due_date', op: 'within', value: { rel } } as Filter, schema),
        JSON.stringify(rel),
      ).toEqual([{ message: expect.stringMatching(/needs a range/) }]);
    }
    for (const rel of [
      { offsetDays: 1, nowMinutes: 5 },
      { nowMinutes: 5, offsetDays: 1 },
    ]) {
      expect(
        validateFilter({ field: 'due_date', op: 'lt', value: { rel } } as Filter, schema),
        JSON.stringify(rel),
      ).toEqual([{ message: expect.stringMatching(/needs a date/) }]);
    }
  });

  it('[FILT-19] raw SQL may use :now, the instant now in the stored form; another name is refused', () => {
    expect(compileFilter({ sql: 'due_at < :now' }, ctx).params).toEqual([at(0, '10:30')]);
    expect(validateFilter({ sql: 'due_at < :now' }, schema)).toEqual([]);
    expect(validateFilter({ sql: 'due_at < :later' }, schema)).toEqual([{ message: expect.stringMatching(/:now/) }]);
  });

  it('[INV-27] D119: a condition on now the task doesn’t meet is uninvertible; one it meets changes nothing', () => {
    const task = (over: Partial<TaskRow>): TaskRow => ({
      id: 'tx',
      status: 'open',
      kind: 'task',
      parent_id: null,
      ancestor_ids: [],
      depth: 0,
      tags: [],
      ...over,
    });
    for (const text of ['due < now', 'due > now', 'due within next 3h'])
      expect(invertFilter(filter(text), task({}), invertCtx), text).toMatchObject({ ok: false });
    expect(invertFilter(filter('due <= now'), task({}), invertCtx)).toEqual({
      ok: false,
      reason: expect.stringMatching(/Now moves/),
    });
    const overdue = task({ due_date: day(-7) });
    expect(invertFilter(filter('due < now & #work'), overdue, invertCtx)).toEqual({
      ok: true,
      changes: [{ field: 'tags', action: 'add', value: 'work' }],
    });
  });

  it('[UI-100] [FILT-22] namesNow: a condition on now or a span of hours, or raw SQL’s :now outside quotes', () => {
    expect(namesNow(filter('open & due < now'))).toBe(true);
    expect(namesNow(filter('open & !(do within next 3h)'))).toBe(true);
    expect(namesNow(filter('do <= today & deadline within next 7d'))).toBe(false);
    expect(namesNow({ sql: 'due_at < :now' })).toBe(true);
    expect(namesNow({ sql: "title = ':now'" })).toBe(false);
  });
});

describe('a span against a comparison (ADR 221 decision 5)', () => {
  it('[FILT-27] a span of days is the days it covers: < before its first, <= by its last, > after its last, >= from its first', () => {
    // this week, from Monday, is 21–27 Sep: today (d, a–c) and yesterday (e) are in it, tomorrow (f) after it
    expect(matches('due < this week')).toEqual([]);
    expect(matches('due <= this week')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(matches('due > this week')).toEqual(['f']);
    expect(matches('due >= this week')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
    expect(matches('due = this week')).toEqual(matches('due in this week'));
    expect(matches('due != this week & has due')).toEqual(['f']);
    expect(matches('due != this week')).toContain('z'); // [FILT-16] an empty date matches only !=
    expect(matches('due <= next 1d & due > past 0d')).toEqual(['f']);
  });

  it('[FILT-27] [FILT-26] a range A..B is every day from A to B, compared the same way', () => {
    expect(matches(`due in ${day(-1)}..${day(0)}`)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(matches('due in yesterday..today')).toEqual(matches(`due in ${day(-1)}..${day(0)}`));
    expect(matches('due < today..tomorrow')).toEqual(['e']);
    expect(matches('due > yesterday..today')).toEqual(['f']);
    expect(matches('due in tomorrow..today')).toEqual([]); // a relative end before its start that day: nothing
  });

  it('[FILT-27] [FILT-22] a span of hours compares by its instants: < before now, <= before its end, > from its end, >= from now', () => {
    expect(matches('due < next 3h')).toEqual(matches('due < now'));
    expect(matches('due <= next 3h')).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(matches('due > next 3h')).toEqual(['f']);
    expect(matches('due >= next 3h')).toEqual(['b', 'c', 'd', 'f']);
    expect(matches('due != next 3h & has due')).toEqual(['a', 'e', 'f']);
  });
});

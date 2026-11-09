import Database from 'better-sqlite3';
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

const COLUMNS = ['id', 'status', 'due_date', 'due_at', 'do_date', 'do_time', 'deadline', 'deadline_at', 'completed_at', 'created_at'];
const ROWS: TaskRow[] = [
  { id: 'a', status: 'open', due_date: day(0), due_at: at(0, '10:29') }, // a fixed time: 10:29
  { id: 'b', status: 'open', due_date: day(0), due_at: at(0, '10:30') },
  { id: 'c', status: 'open', due_date: day(0), due_at: at(0, '10:31') },
  { id: 'd', status: 'open', due_date: day(0) }, // untimed: today, yesterday, tomorrow
  { id: 'e', status: 'open', due_date: day(-1) },
  { id: 'f', status: 'open', due_date: day(1) },
  { id: 'g', status: 'open', do_date: day(0), do_time: '10:29' }, // a floating do time
  { id: 'h', status: 'open', do_date: day(0), do_time: '10:30' },
  { id: 'i', status: 'open', do_date: day(0) },
  { id: 'j', status: 'done', completed_at: at(0, '09:00') },
  { id: 'k', status: 'open', do_date: day(1), do_time: '00:30' }, // after midnight
  { id: 'z', status: 'open' }, // no dates at all
];

let db: Database.Database;
beforeAll(() => {
  db = new Database(':memory:');
  db.exec(`CREATE TABLE tasks_v (${COLUMNS.map(quoteIdent).join(', ')})`);
  for (const r of ROWS) db.prepare(`INSERT INTO tasks_v VALUES (${COLUMNS.map(() => '?').join(', ')})`).run(...COLUMNS.map((c) => r[c] ?? null));
});

const filter = (text: string): Filter => {
  const r = parseFilter(text, schema);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};
/** The tasks a filter matches at the context's moment: the compiled SQL's, checked against the reference evaluator's ([FILT-13]). */
function matches(text: string, time: CompileContext = ctx): string[] {
  const f = filter(text);
  const { sql, params } = compileFilter(f, time);
  const compiled = (db.prepare(`SELECT id FROM tasks_v WHERE ${sql} ORDER BY id`).all(...params) as { id: string }[]).map((r) => r.id);
  expect(compiled, text).toEqual(ROWS.filter((r) => evaluateFilter(f, r, time)).map((r) => r.id));
  return compiled;
}

describe('now in a filter (ADR 200 decision 11)', () => {
  it('[FILT-22] [FILT-09] a fixed time compares by its instant, now truncated to the minute: due < now from the minute after its time', () => {
    expect(matches('due < now')).toEqual(['a', 'e']); // 10:29, and yesterday's untimed
    expect(matches('due = now')).toEqual(['b', 'd']); // 10:30's minute; today's untimed lasts all day ([FILT-23])
    expect(matches('due > now')).toEqual(['c', 'f']);
    expect(matches('due < now', { ...ctx, now: Date.parse(at(0, '10:30')) + 59_999 })).toEqual(['a', 'e']); // 10:30:59.999 is still 10:30
    expect(nowInstant({ now: Date.parse(at(0, '10:30')) + 42_123 })).toBe(at(0, '10:30'));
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

  it('[FILT-22] a timestamp compares by its instant; an empty value matches only !=', () => {
    expect(matches('completed < now')).toEqual(['j']);
    expect(matches('completed within past 3h')).toEqual(['j']); // 07:30 to 10:30
    expect(matches('due != now')).toEqual(['a', 'c', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'z']);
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

  it('[FILT-22] the text: now, now+3h, now-90m and the spans read back as written; a text "now" is quoted', () => {
    for (const text of ['due < now', 'due >= now+3h', 'do <= now-90m', 'due within next 3h', 'completed within past 24h']) {
      expect(formatFilter(filter(text), schema)).toBe(text);
    }
    expect(formatFilter(filter('due < now+120m'), schema)).toBe('due < now+2h');
    expect(filter('due < now-30m')).toEqual({ field: 'due_date', op: 'lt', value: { rel: { nowMinutes: -30 } } });
    expect(formatFilter({ field: 'title', op: 'eq', value: 'now' }, schema)).toBe('title = "now"');
    expect(formatFilter({ field: 'title', op: 'eq', value: 'now+3h' }, schema)).toBe('title = "now+3h"');
  });

  it('[FILT-22] [UI-20] the view editor’s value box reads now and spans of hours, and shows them as typed (ADR 119)', () => {
    for (const [op, text] of [['lt', 'now+2h'], ['gte', 'now'], ['within', 'next 3h']] as const) {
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
    expect(error('due within next 0h')).toMatch(/needs a range/);
    expect(error('due < now+99999999h')).toMatch(/at most ten years/);
    expect(error('due within next 87841h')).toMatch(/needs a range/);
    expect(error('due within next 87840h')).toBeNull();
  });

  it('[FILT-19] raw SQL may use :now, the instant now in the stored form; another name is refused', () => {
    expect(compileFilter({ sql: 'due_at < :now' }, ctx).params).toEqual([at(0, '10:30')]);
    expect(validateFilter({ sql: 'due_at < :now' }, schema)).toEqual([]);
    expect(validateFilter({ sql: 'due_at < :later' }, schema)).toEqual([{ message: expect.stringMatching(/:now/) }]);
  });

  it('[INV-27] D119: a condition on now the task doesn’t meet is uninvertible; one it meets changes nothing', () => {
    const task = (over: Partial<TaskRow>): TaskRow => ({ id: 'tx', status: 'open', parent_id: null, ancestor_ids: [], depth: 0, tags: [], ...over });
    for (const text of ['due < now', 'due > now', 'due within next 3h']) expect(invertFilter(filter(text), task({}), invertCtx), text).toMatchObject({ ok: false });
    expect(invertFilter(filter('due <= now'), task({}), invertCtx)).toEqual({ ok: false, reason: expect.stringMatching(/Now moves/) });
    const overdue = task({ due_date: day(-7) });
    expect(invertFilter(filter('due < now & #work'), overdue, invertCtx)).toEqual({ ok: true, changes: [{ field: 'tags', action: 'add', value: 'work' }] });
  });

  it('[UI-100] [FILT-22] namesNow: a condition on now or a span of hours, or raw SQL’s :now outside quotes', () => {
    expect(namesNow(filter('open & due < now'))).toBe(true);
    expect(namesNow(filter('open & !(do within next 3h)'))).toBe(true);
    expect(namesNow(filter('do <= today & deadline within next 7d'))).toBe(false);
    expect(namesNow({ sql: 'due_at < :now' })).toBe(true);
    expect(namesNow({ sql: "title = ':now'" })).toBe(false);
  });
});

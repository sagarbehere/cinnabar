import { applyChanges, evaluateFilter, invertFilter, parseFilter, type Filter } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { displayOutline } from './display';
import { queryOutlineMarked, type Schema } from './query';
import { BUILTIN_VIEWS } from './views';
import { fixedClock, liveTasks, testCore, writtenElsewhere, type ElsewhereWrite, type TestCore } from './testing';

// [DATA-48] ADR 200 decision 4: a fixed time is on its instant's local day for the viewer, here in Los Angeles, and the
// compiled SQL, the reference evaluator, a view's sort and groups, and the planner of drops all agree.

const VIEWER = 'America/Los_Angeles';
let t: TestCore;
let schema: Schema;
beforeEach(async () => {
  t = await testCore({ clock: fixedClock('2026-11-09', VIEWER) });
});

const id = (name: string) => t.storage.idFromString(`viewed-day ${name}`);
const task = (name: string, values: Row = {}): ElsewhereWrite => ({
  table: 'task', id: id(name), values: { title: name, status: 'open', order_key: name === 'later' ? 'a1' : 'a0', parent_id: null, ...values },
});
const KOLKATA = 'Asia/Kolkata';
const fixed = (date: string, time: string, at = zonedInstant(date, time, KOLKATA)): Row => ({ due_date: date, due_time: time, due_zone: KOLKATA, due_at: at });

/** 08:00 in Kolkata on the 10th is 18:30 on the 9th in Los Angeles; an untimed 9th; a time whose instant doesn't fit (the 10th). */
async function seed(): Promise<void> {
  await writtenElsewhere(t, [
    task('kolkata', fixed('2026-11-10', '08:00')),
    task('plain', { due_date: '2026-11-09' }),
    task('unfit', fixed('2026-11-10', '08:00', '2026-11-01T02:30:00.000Z')),
    task('later', { deadline: '2026-11-10', deadline_time: '20:00', deadline_zone: VIEWER, deadline_at: zonedInstant('2026-11-10', '20:00', VIEWER) }),
  ]);
  schema = await t.schema();
}

const filterOf = (text: string): Filter => {
  const r = parseFilter(text, schema.filter);
  if (!r.ok) throw new Error(r.error.message);
  return r.filter;
};

/** The titles a filter matches, by the compiled SQL and by the reference evaluator, which must agree. */
async function matching(text: string): Promise<string[]> {
  const filter = filterOf(text);
  const rows = await queryOutlineMarked(t.ctx, schema, filter);
  const bySql = (await liveTasks(t)).filter((r) => rows.some((x) => x.id === r.id && x.matched)).map((r) => r.title).sort();
  const byEvaluator = (await liveTasks(t)).filter((r) => evaluateFilter(filter, r, schema.compile)).map((r) => r.title).sort();
  expect(byEvaluator, text).toEqual(bySql);
  return bySql;
}

describe('the day of a fixed time (ADR 200 decision 4)', () => {
  it('[DATA-48] filters read a fixed time’s local day, by SQL and by the evaluator alike; an instant that doesn’t fit, its stored date', async () => {
    await seed();
    expect(await matching('due = today')).toEqual(['kolkata', 'plain']);
    expect(await matching('due = tomorrow')).toEqual(['unfit']);
    expect(await matching('due < tomorrow')).toEqual(['kolkata', 'plain']);
    expect(await matching('due <= today')).toEqual(['kolkata', 'plain']);
    expect(await matching('due > today')).toEqual(['unfit']);
    expect(await matching('due >= tomorrow')).toEqual(['unfit']);
    expect(await matching('due != today')).toEqual(['later', 'unfit']);
    expect(await matching('due within next 1d')).toEqual(['kolkata', 'plain', 'unfit']);
    expect(await matching('deadline = tomorrow')).toEqual(['later']); // a fixed time in the viewer's own zone keeps its date
  });

  it('[DATA-48] R-395: a stored date that isn’t one, with a time that reads, has no group and sorts last: the group, the sort and the chip read it alike', async () => {
    await writtenElsewhere(t, [task('not a date', { ...fixed('2026-11-10', '08:00'), due_date: 'soon' }), task('a date', { due_date: '2026-11-09' })]);
    schema = await t.schema();
    const rows = await queryOutlineMarked(t.ctx, schema, filterOf(''), { groupField: 'due_date', sortFields: ['due_date'] });
    const byTitle = new Map((await liveTasks(t)).map((r) => [r.id, r.title]));
    const of = new Map(rows.map((r) => [byTitle.get(r.id), r]));
    expect([of.get('not a date')?.group_value, of.get('not a date')?.sort_values]).toEqual([null, [null]]);
    expect(of.get('a date')?.group_value).toBe('2026-11-09');
  });

  it('[DATA-48] Today shows a fixed time due on the viewer’s today, though its date is tomorrow', async () => {
    await seed();
    const today = BUILTIN_VIEWS.find((v) => v.key === 'today');
    expect(await matching(String(today?.filter))).toEqual(['kolkata', 'plain']);
  });

  it('[DATA-48] a view grouped or sorted by the date uses the local day', async () => {
    await seed();
    const rows = await queryOutlineMarked(t.ctx, schema, filterOf('has due'), { groupField: 'due_date', sortFields: ['due_date'] });
    const byTitle = Object.fromEntries((await liveTasks(t)).map((r) => [r.id, r.title]));
    expect(Object.fromEntries(rows.map((r) => [byTitle[r.id], [r.group_value, r.sort_values[0]]]))).toEqual({
      kolkata: ['2026-11-09', { day: '2026-11-09', time: '18:30' }], plain: ['2026-11-09', { day: '2026-11-09', time: null }], unfit: ['2026-11-10', { day: '2026-11-10', time: null }],
    });
  });

  it('[UI-101] [DATA-48] on the same day, timed before untimed, by the time shown; descending reverses the days only (D113)', async () => {
    const local = (date: string, time: string): Row => ({ due_date: date, due_time: time, due_zone: VIEWER, due_at: zonedInstant(date, time, VIEWER) });
    await writtenElsewhere(t, [
      task('untimed 9th', { due_date: '2026-11-09', order_key: 'a0' }),
      task('kolkata 18:30', { ...fixed('2026-11-10', '08:00'), order_key: 'a1' }), // the 9th here
      task('9th 09:00', { ...local('2026-11-09', '09:00'), order_key: 'a2' }),
      task('10th 07:00', { ...local('2026-11-10', '07:00'), order_key: 'a3' }),
      task('untimed 10th', { due_date: '2026-11-10', order_key: 'a4' }),
      task('do 08:00', { do_date: '2026-11-09', do_time: '08:00', order_key: 'a5' }),
      task('do untimed', { do_date: '2026-11-09', order_key: 'a6' }),
      task('do 07:30', { do_date: '2026-11-09', do_time: '07:30', order_key: 'a7' }),
    ]);
    schema = await t.schema();
    const byTitle = Object.fromEntries((await liveTasks(t)).map((r) => [r.id, r.title]));
    const order = async (field: string, dir: 'asc' | 'desc') =>
      (await displayOutline(t.ctx, schema, filterOf(field === 'do_date' ? 'has do' : 'has due'), 'flat', { sort: { kind: 'fields', fields: [{ field, dir }] } })).items.map((i) => byTitle[i.id]);
    expect(await order('due_date', 'asc')).toEqual(['9th 09:00', 'kolkata 18:30', 'untimed 9th', '10th 07:00', 'untimed 10th']);
    expect(await order('due_date', 'desc')).toEqual(['10th 07:00', 'untimed 10th', '9th 09:00', 'kolkata 18:30', 'untimed 9th']);
    expect(await order('do_date', 'asc')).toEqual(['do 07:30', 'do 08:00', 'do untimed']); // a do time floats: as stored
  });

  it('[DATA-48] the planner of drops puts a date it sets on the day the write will, and passes an inherited date down with its instant', async () => {
    const local = (date: string, time: string): Row => ({ due_date: date, due_time: time, due_zone: VIEWER, due_at: zonedInstant(date, time, VIEWER) });
    await writtenElsewhere(t, [
      task('kolkata', fixed('2026-11-10', '08:00')), task('child', { parent_id: id('kolkata') }), task('loose'), task('here', local('2026-11-08', '20:00')),
    ]);
    schema = await t.schema();
    const rows = Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
    // What a child of the parent inherits carries the instant, so a task under it, or moved under it, is on the 9th here.
    expect(schema.invert.inheritedUnder(id('kolkata'))).toMatchObject({ due_date: '2026-11-10', due_at: zonedInstant('2026-11-10', '08:00', KOLKATA) });
    expect(evaluateFilter(filterOf('due = today'), rows.child as never, schema.compile)).toBe(true);
    const moved = applyChanges(rows.loose as never, [{ field: 'parent_id', action: 'set', value: id('kolkata') }], schema.invert);
    expect(evaluateFilter(filterOf('due = today'), moved, schema.compile)).toBe(true);
    // A date set keeps the task's own time and zone ([DATA-46]): 20:00 here on the 10th is the 10th, so the drop lands; 08:00 in
    // Kolkata on the 10th stays the 9th here, so the plan can't put it in a view of the 10th, and says so rather than misplacing it.
    expect(invertFilter(filterOf('due = tomorrow'), rows.here as never, schema.invert)).toEqual({ ok: true, changes: [{ field: 'due_date', action: 'set', value: '2026-11-10' }] });
    expect(invertFilter(filterOf('due = tomorrow'), rows.kolkata as never, schema.invert)).toMatchObject({ ok: false });
    // A date cleared shows the parent's again, with its instant (ADR 158).
    const cleared = applyChanges(rows.child as never, [{ field: 'due_date', action: 'clear' }], schema.invert);
    expect(cleared).toMatchObject({ due_date: '2026-11-10', due_at: zonedInstant('2026-11-10', '08:00', KOLKATA), due_at__own: null });
  });
});

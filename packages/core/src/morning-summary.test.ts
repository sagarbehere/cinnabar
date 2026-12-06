import { parseFilter } from '@cinnabar/filter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { builtinViewId } from './ids';
import { readLocal, writeLocal } from './local-value';
import { MORNING_SUMMARY, morningSummaryOn, todayMornings } from './morning-summary';
import { deleteView } from './operations/views';
import { completeTasks } from './operations/tasks';
import { queryTasks } from './query';
import { clickOutcome, upcomingReminders } from './reminders';
import { createTestCore, fixedClock, writtenElsewhere, type TestCore } from './testing';
import { inTx } from './tx';
import { seedNewAccount } from './views';

const DAY = '2026-11-16'; // a Monday; the clock's now is 09:00 there
const ZONE = 'Europe/Stockholm';
const NEXT = '2026-11-17';
const clock = fixedClock(DAY, ZONE);

/** A seeded account at DAY's 09:00, and each listed day's Today as titles, read at the morning time `morning`. */
async function seeded(): Promise<TestCore> {
  const t = createTestCore({ clock });
  await seedNewAccount(t.ctx);
  return t;
}
async function titlesByDay(t: TestCore, days: readonly string[], morning = '09:00') {
  const mornings = days.map((day) => ({ day, at: zonedInstant(day, morning, ZONE) }));
  const m = await todayMornings(t.ctx, await t.schema(), mornings);
  if (m.kind !== 'today') return m;
  return Object.fromEntries(m.mornings.map((x) => [x.morning.day, x.tasks.map((task) => task.title).sort()]));
}
/** Today's stored filter replaced by `text`, as the view editor would save it (or another device). */
async function todayFilter(t: TestCore, text: string): Promise<void> {
  const parsed = parseFilter(text, (await t.schema()).filter);
  if (!parsed.ok) throw new Error(parsed.error.message);
  await writtenElsewhere(t, 'view', builtinViewId(t.ctx, 'today'), { filter: JSON.stringify(parsed.filter) });
}

describe('[UI-105] each morning’s Today, read from the Today view’s own filter (ADR 225)', () => {
  it('[UI-105] as seeded: do dates, due dates and deadlines on or before that day, overdue ones included; not done ones', async () => {
    const t = await seeded();
    const s = await t.schema();
    await t.task({ title: 'Plants', do_date: DAY });
    await t.task({ title: 'Invoice', due_date: NEXT });
    await t.task({ title: 'Taxes', deadline: '2026-11-10' });
    await t.task({ title: 'Undated' });
    const done = await t.task({ title: 'Done', do_date: DAY });
    await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [done] })));
    expect(await titlesByDay(t, [DAY, NEXT])).toEqual({
      [DAY]: ['Plants', 'Taxes'],
      [NEXT]: ['Invoice', 'Plants', 'Taxes'],
    });
  });

  it('[UI-105] a Today narrowed to a tag gives a summary of that tag; one in raw SQL reads the same, in the same one query; raw SQL’s value counts as WHERE reads it, any number but 0', async () => {
    const t = await seeded();
    await t.task({ title: 'Report', do_date: NEXT, tags: ['work'] });
    await t.task({ title: 'Plants', do_date: DAY });
    await todayFilter(t, 'open & #work & (do <= today | due <= today | deadline <= today)');
    expect(await titlesByDay(t, [DAY, NEXT])).toEqual({ [DAY]: [], [NEXT]: ['Report'] });
    await writtenElsewhere(t, 'view', builtinViewId(t.ctx, 'today'), {
      filter: JSON.stringify({ sql: "status = 'open' AND do_date <= :today" }),
    });
    expect(await titlesByDay(t, [DAY, NEXT])).toEqual({ [DAY]: ['Plants'], [NEXT]: ['Plants', 'Report'] });
    await t.task({ title: 'Taxes' });
    const counted = { sql: 'length(title) - 6' }; // review F1 of ea1e4c4: not a yes or no, as the list's WHERE reads it
    await writtenElsewhere(t, 'view', builtinViewId(t.ctx, 'today'), { filter: JSON.stringify(counted) });
    const listed = (await queryTasks(t.ctx, await t.schema(), { filter: counted })).map((x) => x.title);
    expect([listed, await titlesByDay(t, [DAY])]).toEqual([['Taxes'], { [DAY]: ['Taxes'] }]);
  });

  it('[UI-105] a filter naming now reads the morning time of that day as now', async () => {
    const t = await seeded();
    await t.task({ title: 'Early', do_date: NEXT, do_time: '08:00' });
    await t.task({ title: 'Late', do_date: NEXT, do_time: '10:00' });
    await todayFilter(t, 'open & do <= now');
    expect(await titlesByDay(t, [NEXT], '09:00')).toEqual({ [NEXT]: ['Early'] });
  });

  it('[UI-105] [DATA-48] a fixed time counts on the viewer’s day of its instant, and the summary names its kind that day', async () => {
    const t = await seeded();
    // Due 23:30 on the 16th in New York is 05:30 on the 17th in Stockholm.
    const late = await t.task({ title: 'Late call', due_date: DAY });
    await writtenElsewhere(t, 'task', late, {
      due_time: '23:30',
      due_zone: 'America/New_York',
      due_at: '2026-11-17T04:30:00.000Z',
    });
    const plan = await upcomingReminders(t.ctx, await t.schema(), { morning: true });
    expect(plan.reminders.filter((r) => r.opens.kind === 'today').map((r) => [r.at, r.body])[0]).toEqual([
      zonedInstant(NEXT, '09:00', ZONE),
      'Late call (due)',
    ]);
  });

  it('[UI-105] [UI-110] [VIEW-18] a Today whose grouping alone is gone lists its tasks ungrouped: its summary is sent, its notice opens Today', async () => {
    const t = await seeded();
    const today = builtinViewId(t.ctx, 'today');
    await writtenElsewhere(t, 'view', today, { group_by: JSON.stringify({ by: 'field', field: 'gone_property' }) });
    const s = await t.schema();
    const read = await todayMornings(t.ctx, s, [{ day: DAY, at: zonedInstant(DAY, '09:00', ZONE) }]);
    expect(read.kind).not.toBe('problem');
    expect((await clickOutcome(t.ctx, s, { kind: 'todayProblem' })).kind).toBe('today');
  });

  it('[UI-105] a Today needing repair, or deleted, is a problem, read before any query; [UI-110] its notice opens Today’s editor, Today, or nothing', async () => {
    const t = await seeded();
    const today = builtinViewId(t.ctx, 'today');
    await writtenElsewhere(t, 'view', today, { filter: JSON.stringify({ field: 'estimate', op: 'gt', value: 3 }) });
    const s = await t.schema();
    expect(await todayMornings(t.ctx, s, [{ day: DAY, at: zonedInstant(DAY, '09:00', ZONE) }])).toEqual({
      kind: 'problem',
      problem: 'needsRepair',
    });
    const notice = { kind: 'todayProblem' } as const;
    expect(await clickOutcome(t.ctx, s, notice)).toEqual({
      today: true,
      edit: true,
      select: null,
      say: null,
      kind: 'today-editor',
    });
    await todayFilter(t, 'open');
    expect(await clickOutcome(t.ctx, s, notice)).toEqual({
      today: true,
      edit: false,
      select: null,
      say: null,
      kind: 'today',
    });
    await inTx(t.ctx, (tx) => deleteView(tx, t.ctx, { id: today }));
    expect(await todayMornings(t.ctx, s, [{ day: DAY, at: zonedInstant(DAY, '09:00', ZONE) }])).toEqual({
      kind: 'problem',
      problem: 'missing',
    });
    expect(await clickOutcome(t.ctx, s, notice)).toEqual({
      today: false,
      edit: false,
      select: null,
      say: null,
      kind: 'no-today',
    });
  });
});

describe('[UI-106] the Morning summary switch (ADR 225 decision 4)', () => {
  it('[UI-106] is on until turned off on this device; off, the plan has no morning and says so', async () => {
    const t = await seeded();
    await t.task({ title: 'Rent', due_date: NEXT });
    await t.task({ title: 'Call', do_date: NEXT, do_time: '12:00' });
    const local = createMemoryLocalState({});
    expect(morningSummaryOn(await readLocal(local, MORNING_SUMMARY))).toBe(true);
    await writeLocal(local, MORNING_SUMMARY, false);
    expect(morningSummaryOn(await readLocal(local, MORNING_SUMMARY))).toBe(false);
    const off = await upcomingReminders(t.ctx, await t.schema(), { morning: false });
    expect([off.reminders.map((r) => r.title), off.morningOff]).toEqual([['Call'], true]);
    const on = await upcomingReminders(t.ctx, await t.schema(), { morning: true });
    expect([on.reminders.filter((r) => r.title === 'Today').length, on.morningOff]).toEqual([7, false]);
  });
});

/**
 * ADR 230: the storage as Evolu answers it: the queries started in one microtask go as one request, answered together a
 * moment later; counted, so a plan's round trips show.
 */
function countRequests(storage: TestCore['ctx']['storage']): () => number {
  // arch-exception(test-storage): the test is of the requests the plan sends to storage, so it stands between them
  const query = storage.query.bind(storage);
  let requests = 0;
  let open: (() => void)[] | null = null;
  // arch-exception(test-storage): as above: each query is held into the request Evolu would send it in
  storage.query = (q) =>
    new Promise((resolve, reject) => {
      if (!open) {
        const batch: (() => void)[] = [];
        open = batch;
        requests++;
        queueMicrotask(() => {
          open = null; // the request is sent; a later query starts another
          setTimeout(() => batch.forEach((answer) => answer()), 0); // answered together, a moment later
        });
      }
      open.push(() => void query(q).then(resolve as never, reject));
    });
  return () => requests;
}

describe('[UI-108] the plan’s round trips to the database (ADR 230)', () => {
  it('[UI-108] [UI-105] the tasks and the mornings read together: three requests, not four, the reminders and the summary planned as before', async () => {
    const t = await seeded();
    await t.task({ title: 'Call', do_date: NEXT, do_time: '08:00' });
    const schema = await t.schema();
    const before = await upcomingReminders(t.ctx, schema, { morning: true });
    const requests = countRequests(t.ctx.storage);
    const plan = await upcomingReminders(t.ctx, schema, { morning: true });
    expect(requests()).toBe(3); // the first reads of both together; Today's second goes alone, after its view's dates
    expect(plan).toEqual(before);
    expect(plan.reminders.length).toBeGreaterThan(0);
  });
});

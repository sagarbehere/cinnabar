// [DATA-51] [DATA-53] [DATA-54] A task's repeat as it stands (ADR 204 decision 1): read from what the app holds (a `tasks_v`
// row) and from what a step writes from (a stored row), the two readings agree, inherited dates and a missing instant included.
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { completionPlan } from './completions';
import { decodedTasksOf } from './query';
import { seriesState, skippable, subjectOfStored, subjectOfView } from './series-state';
import { createTestCore, repeatStored, storedRows, writtenElsewhere, type TestCore } from './testing';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
});

/** The two readings of task `id`: from its `tasks_v` row and from its stored row. */
async function both(id: string) {
  const [view] = await decodedTasksOf(t.ctx, await t.schema(), [id]);
  const [row] = await storedRows(t, 'task', { id });
  return {
    view: subjectOfView(view as NonNullable<typeof view>),
    stored: subjectOfStored(row as NonNullable<typeof row>),
    row: row as NonNullable<typeof row>,
  };
}

describe('a series as it stands', () => {
  it('[DATA-53] [DATA-54] the readings agree: none, inert under an inherited date, moving on, the last, and a missing instant', async () => {
    const plain = await t.task({ title: 'Plain', do_date: FIXTURE_TODAY });
    const parent = await t.task({ title: 'Trip', due_date: FIXTURE_TODAY });
    const inherits = await t.task({ title: 'Pack', parentId: parent }); // its due date only inherited
    await repeatStored(t, inherits, 'FREQ=DAILY', { anchor: 'due' });
    const late = await t.task({ title: 'Water plants', do_date: addDays(FIXTURE_TODAY, -3) });
    await repeatStored(t, late, 'FREQ=DAILY');
    const last = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=3', { done: 2 });
    const timed = await t.task({ title: 'Standup', due_date: FIXTURE_TODAY });
    await writtenElsewhere(t, 'task', timed, { due_time: '09:30', due_zone: 'Europe/Stockholm', due_at: null }); // the repair's case
    await repeatStored(t, timed, 'FREQ=DAILY', { anchor: 'due' });
    const kinds: string[] = [];
    for (const id of [plain, inherits, late, last, timed]) {
      const { view, stored, row } = await both(id);
      const state = seriesState(view, t.ctx.clock);
      expect(state).toEqual(seriesState(stored, t.ctx.clock));
      expect(skippable(view)).toBe(skippable(stored));
      expect(skippable(view)).toBe(!view.done && (state.kind === 'moves' || state.kind === 'last')); // one rule, two ways (review F2 of 61c89dc)
      const plan = completionPlan(row, t.ctx.clock);
      expect(plan.outcome).toBe(
        { none: 'done', unreadable: 'done', inert: 'inert', last: 'ended', moves: 'advanced' }[state.kind],
      );
      kinds.push(state.kind);
    }
    expect(kinds).toEqual(['none', 'inert', 'moves', 'last', 'moves']);
  });

  it('[DATA-61] skippable: an open task whose repeat reads and has its anchor’s own date', async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(skippable((await both(id)).view)).toBe(false); // no repeat
    await repeatStored(t, id, 'FREQ=DAILY');
    expect(skippable((await both(id)).view)).toBe(true);
    await repeatStored(t, id, 'FREQ=HOURLY'); // can't be read
    expect(skippable((await both(id)).view)).toBe(false);
  });
});

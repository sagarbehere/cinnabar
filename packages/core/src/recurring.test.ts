// [DATA-17] [DATA-51] [DATA-53]–[DATA-55] A recurring task moves forward when completed (ADR 200 decisions 18–23, 26).
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { zonedInstant } from './clock';
import { setRepeat } from './operations/repeats';
import { completeTasks } from './operations/tasks';
import { readRecurrence, recurrenceText, repeatDoneOf } from './recurrence';
import { createTestCore, readTask, repeatStored, storedRows, writtenElsewhere, type TestCore } from './testing';
import { inTx } from './tx';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026, 09:00 UTC
  await seedNewAccount(t.ctx);
});

/** A task with its own dates, given a repeat as one arrives from another device (nothing in core sets one before unit 8). */
async function recurring(
  rule: string,
  dates: Parameters<TestCore['task']>[0],
  o: { from?: string; anchor?: string; done?: number } = {},
) {
  const id = await t.task(dates);
  await repeatStored(t, id, rule, o);
  return id;
}
async function complete(id: string) {
  const set = await inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids: [id] })));
  return { set, task: await readTask(t, id) };
}

describe('a stored repeat, read', () => {
  it.each<[unknown, string]>([
    [null, 'none'],
    ['{"v":1,"rule":"FREQ=DAILY","from":"schedule","anchor":"do"}', 'reads'],
    [{ v: 1, rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=MO', from: 'completion', anchor: 'deadline' }, 'reads'],
    ['{"v":2,"rule":"FREQ=DAILY","from":"schedule","anchor":"do"}', 'unreadable'],
    ['{"v":1,"rule":"FREQ=DAILY;INTERVAL=1","from":"schedule","anchor":"do"}', 'unreadable'],
    ['{"v":1,"rule":"FREQ=DAILY","from":"later","anchor":"do"}', 'unreadable'],
    ['{"v":1,"rule":"FREQ=DAILY","from":"schedule","anchor":"start"}', 'unreadable'],
    ['{"v":1,"rule":"FREQ=DAILY","from":"schedule","anchor":"toString"}', 'unreadable'],
    ['not json', 'unreadable'],
    ['[1]', 'unreadable'],
    [7, 'unreadable'],
  ])('[DATA-51] %j: %s', (stored, kind) => {
    const read = readRecurrence(stored);
    expect(read === null ? 'none' : read === 'unreadable' ? 'unreadable' : 'reads').toBe(kind);
  });

  it('[DATA-51] repeat_done reads as 0 unless it is an integer of 0 or more', () => {
    expect([3, 0, -1, 2.5, '3', null, Number.NaN].map(repeatDoneOf)).toEqual([3, 0, 0, 0, 0, 0, 0]);
  });
});

describe('completing a recurring task', () => {
  it('[DATA-17] [DATA-54] it moves to the next occurrence and stays open, its count counted, in one update', async () => {
    const id = await recurring('FREQ=DAILY', { title: 'Water plants', do_date: FIXTURE_TODAY });
    const { set, task } = await complete(id);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
    ]);
    expect(task).toMatchObject({ status: 'open', completed_at: null, do_date: '2026-09-28', repeat_done: 1 });
    expect(set.forward.filter((op) => op.id === id)).toHaveLength(1);
  });

  it('[DATA-54] completed late, it jumps to the first occurrence on or after today, the ones passed over skipped', async () => {
    const id = await recurring(
      'FREQ=WEEKLY;WKST=MO;BYDAY=MO',
      { title: 'Team notes', do_date: '2026-09-07' },
      { done: 4 },
    );
    const { set, task } = await complete(id);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: '2026-09-28', skipped: 2 }),
    ]);
    expect(task).toMatchObject({ do_date: '2026-09-28', repeat_done: 7 }); // 4, this one, and the 14th and 21st
  });

  it('[DATA-17] [DATA-46] its other own dates move as many days, each keeping its time and zone, the instant written again', async () => {
    const id = await recurring('FREQ=WEEKLY;WKST=MO;BYDAY=SU', {
      title: 'Pay rent',
      do_date: FIXTURE_TODAY,
      due_date: '2026-09-29',
      due_time: '17:00',
    });
    const { task } = await complete(id);
    expect(task).toMatchObject({
      do_date: '2026-10-04',
      due_date: '2026-10-06',
      due_time: '17:00',
      due_zone: 'UTC',
      due_at: '2026-10-06T17:00:00.000Z',
    });
  });

  it('[DATA-55] after done, the next counts from the day of completing, and nothing is skipped', async () => {
    const id = await recurring(
      'FREQ=DAILY;INTERVAL=3',
      { title: 'Stretch', do_date: '2026-09-20' },
      { from: 'completion' },
    );
    const { set, task } = await complete(id);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: '2026-09-30', skipped: 0 }),
    ]);
    expect(task).toMatchObject({ do_date: '2026-09-30', repeat_done: 1 });
  });

  it('[DATA-53] it repeats from the date its repeat names, the due date here', async () => {
    const id = await recurring(
      'FREQ=MONTHLY;BYMONTHDAY=1',
      { title: 'Invoice', due_date: '2026-09-01' },
      { anchor: 'due' },
    );
    const { task } = await complete(id);
    expect(task).toMatchObject({ due_date: '2026-10-01', do_date: null, status: 'open' });
  });

  it('[DATA-54] today is the anchor’s zone’s when it is a time set in one: a day behind here, it is still that day there', async () => {
    const zone = 'Pacific/Pago_Pago'; // UTC−11: at 09:00 UTC on the 27th it is 22:00 on the 26th
    const id = await recurring('FREQ=DAILY', { title: 'Call home' }, { anchor: 'due' });
    await writtenElsewhere(t, 'task', id, {
      due_date: '2026-09-25',
      due_time: '20:00',
      due_zone: zone,
      due_at: zonedInstant('2026-09-25', '20:00', zone),
    });
    const { set, task } = await complete(id);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: '2026-09-26', skipped: 0 }),
    ]); // here it would be the 27th, one skipped
    expect(task).toMatchObject({ due_date: '2026-09-26', due_time: '20:00', due_zone: zone });
  });

  it('[DATA-54] COUNT: an occurrence left advances; skipped ones count toward it; none in ten years ends it', async () => {
    const left = await recurring('FREQ=DAILY;COUNT=3', { title: 'Course', do_date: FIXTURE_TODAY }, { done: 1 }); // the 2nd of 3
    expect((await complete(left)).set.completions).toEqual([
      expect.objectContaining({ id: left, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
    ]);
    const late = await recurring('FREQ=DAILY;COUNT=3', { title: 'Course', do_date: '2026-09-25' }, { done: 1 }); // the 2nd done, the 3rd (26th) skipped: none left
    expect((await complete(late)).set.completions).toEqual([{ id: late, outcome: 'ended' }]);
    const lateLeft = await recurring('FREQ=DAILY;COUNT=4', { title: 'Course', do_date: '2026-09-25' }, { done: 1 }); // the 26th skipped, the 4th (27th) left
    expect((await complete(lateLeft)).set.completions).toEqual([
      expect.objectContaining({ id: lateLeft, outcome: 'advanced', next: FIXTURE_TODAY, skipped: 1 }),
    ]);
    const far = await recurring('FREQ=YEARLY;INTERVAL=20;BYMONTH=9;BYMONTHDAY=27', {
      title: 'Reunion',
      do_date: FIXTURE_TODAY,
    });
    expect((await complete(far)).set.completions).toEqual([{ id: far, outcome: 'ended' }]);
  });

  it('[DATA-53] [DATA-17] a deadline repeats too, and a date before the anchor keeps its distance behind it', async () => {
    const id = await recurring(
      'FREQ=WEEKLY;WKST=MO;BYDAY=FR',
      { title: 'Report', do_date: '2026-09-23', deadline: '2026-09-25' },
      { anchor: 'deadline' },
    );
    const { set, task } = await complete(id);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: '2026-10-02', skipped: 0 }),
    ]);
    expect(task).toMatchObject({ deadline: '2026-10-02', do_date: '2026-09-30' });
  });

  it.each<[string, string, Parameters<TestCore['task']>[0], { done?: number; anchor?: string; recurrence?: string }]>([
    ['its count reached', 'FREQ=DAILY;COUNT=3', { title: 'Course', do_date: FIXTURE_TODAY }, { done: 2 }],
    ['past its end date', 'FREQ=DAILY;UNTIL=20260927', { title: 'Course', do_date: FIXTURE_TODAY }, {}],
  ])(
    '[DATA-54] a series that has ended, %s, is completed as a plain task, its repeat kept',
    async (_, rule, dates, o) => {
      const id = await recurring(rule, dates, o);
      const { set, task } = await complete(id);
      expect(set.completions).toEqual([{ id, outcome: 'ended' }]);
      expect(task).toMatchObject({ status: 'done', do_date: FIXTURE_TODAY });
      expect(readRecurrence(task.recurrence)).toMatchObject({ anchor: 'do' }); // the repeat kept
    },
  );

  it('[DATA-53] [DATA-51] without its anchor’s own date, or with a repeat that can’t be read, it is completed as a plain task', async () => {
    const inert = await recurring('FREQ=DAILY', { title: 'No do date', due_date: FIXTURE_TODAY }); // repeats from do, which it hasn't
    expect((await complete(inert)).set.completions).toEqual([{ id: inert, outcome: 'inert', anchor: 'do' }]); // done, saying why (B-132)
    const odd = await t.task({ title: 'Odd', do_date: FIXTURE_TODAY });
    await writtenElsewhere(t, 'task', odd, {
      recurrence: recurrenceText('FREQ=HOURLY', 'schedule', 'do'),
      repeat_done: 0,
    });
    const { set, task } = await complete(odd);
    expect(set.completions).toEqual([{ id: odd, outcome: 'done' }]);
    expect(task).toMatchObject({ status: 'done', do_date: FIXTURE_TODAY });
  });
});

describe('[DATA-19] a series is one live task', () => {
  it('[DATA-19] setting a repeat writes no future occurrence, and each completion moves the one task forward: the only other rows are the done copies of dates passed', async () => {
    const id = await t.task({ title: 'Water the plants', do_date: FIXTURE_TODAY });
    await inTx(
      t.ctx,
      async (tx) => void (await setRepeat(tx, t.ctx, await t.schema(), { ids: [id], phrase: 'every day' })),
    );
    const rows = async () => (await storedRows(t, 'task')).filter((r) => !r.isDeleted);
    const open = async () => (await rows()).filter((r) => r.status !== 'done').map((r) => r.id);
    expect(await open()).toEqual([id]); // no other open task, linked to the series or not (review F1 of 40d39f8)
    for (let i = 0; i < 3; i++) {
      await complete(id);
      expect(await open()).toEqual([id]);
    }
    const all = await rows();
    const live = all.filter((r) => r.status !== 'done');
    expect(all.filter((r) => r.id !== id).every((r) => r.repeat_of === id && r.status === 'done')).toBe(true); // the rest: done copies
    const copies = all
      .filter((r) => r.repeat_of === id)
      .map((r) => r.repeat_date as string)
      .sort();
    expect(copies).toHaveLength(3);
    expect(copies.every((date) => date < (live[0]!.do_date as string))).toBe(true); // none holds a later occurrence
  });
});

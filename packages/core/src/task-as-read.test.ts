// [AGENT-22] A task as the person reads it (ADR 250 decision 13): the data under the detail pane, for the agent's get_task.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { taskOptionId, taskPropId } from './ids';
import { completeTasks, deleteTasks, reopenTasks } from './operations/tasks';
import { purgeTask } from './operations/trash';
import { getTask } from './query';
import { removeRepeat } from './operations/repeats';
import { notesDigest, readTaskAsRead, RECENT_OCCURRENCES, taskAsRead, type TaskAsRead } from './task-as-read';
import { createProperty } from './operations/properties';
import { dateValue } from './date-group';
import {
  doneCopyStored,
  fixedClock,
  inheritingCore,
  optionId,
  repeatStored,
  runOp,
  writtenElsewhere,
  type TestCore,
} from './testing';
import { inTx } from './tx';
import { addDays } from '@cinnabar/filter';

const GONE = 'removed-on-the-phone00';

/** The task as read, failing when it isn't live. */
async function read(t: TestCore, id: string) {
  const r = await readTaskAsRead(t.ctx, await t.schema(), id);
  if (r.kind !== 'task') throw new Error(`not live: ${r.kind}`);
  return r;
}
/** The task's decoded `tasks_v` row, for reading it with another clock. */
async function getRow(t: TestCore, id: string) {
  const row = await getTask(t.ctx, await t.schema(), id);
  if (!row) throw new Error('not live');
  return row;
}
const asRead = async (t: TestCore, id: string): Promise<TaskAsRead> => (await read(t, id)).task;
const complete = async (t: TestCore, ...ids: string[]) =>
  inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids })));

describe('[AGENT-22] a task as the person reads it', () => {
  it('[AGENT-22] its own fields, and the task it shows under', async () => {
    const t = await inheritingCore();
    const parent = await t.task({ title: 'Plan trip', notes: 'Book early' });
    const child = await t.task({ title: 'Book flights', parentId: parent });
    const top = await asRead(t, parent);
    expect(top).toMatchObject({ id: parent, title: 'Plan trip', notes: 'Book early', status: 'open', parent: null });
    expect(top.completed).toBeNull();
    expect(top.updated.by).toBe(top.created.by);
    expect(top.created.by).toBe(t.ctx.device);
    expect((await asRead(t, child)).parent).toEqual({ id: parent, title: 'Plan trip' });
  });

  it('[AGENT-49] [UI-124] its address in the apps, which opens it', async () => {
    const t = await inheritingCore();
    const id = await t.task({ title: 'Plan trip' });
    expect((await asRead(t, id)).address).toEqual({ app: `cinnabar://task/${id}` });
  });

  it('[AGENT-22] [TREE-08] no parent for a task whose parent is in the Trash, nor for one in a cycle', async () => {
    const t = await inheritingCore();
    const trashed = await t.task({ title: 'Old plan' });
    await runOp(t, deleteTasks, { ids: [trashed] });
    const orphan = await t.task({ title: 'Book flights' });
    await writtenElsewhere(t, 'task', orphan, { parent_id: trashed }); // synced in while its parent was deleted here
    expect((await asRead(t, orphan)).parent).toBeNull();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // a cycle, not yet repaired
    expect((await asRead(t, a)).parent).toBeNull();
  });

  it('[AGENT-22] [DATA-48] dates shown in the clock’s zone, a fixed time set elsewhere naming its zone; a floating do time as stored', async () => {
    const t = await inheritingCore(); // the test clock's zone is UTC
    const id = await t.task({
      title: 'Call',
      do_date: '2026-09-28',
      do_time: '09:00',
      due_date: '2026-09-28',
      due_time: '09:00',
    });
    const kolkata = fixedClock(FIXTURE_TODAY, 'Asia/Kolkata');
    const r = taskAsRead(await getRow(t, id), await t.schema(), kolkata);
    expect(r.dates.do_date).toEqual({ date: '2026-09-28', time: '09:00' });
    expect(r.dates.due_date).toEqual({
      date: '2026-09-28',
      time: '14:30',
      setIn: { zone: 'UTC', date: '2026-09-28', time: '09:00' },
    });
    expect(r.dates.deadline).toBeNull();
    expect((await asRead(t, id)).dates.due_date).toEqual({ date: '2026-09-28', time: '09:00' }); // in its own zone: no line
  });

  it('[AGENT-22] [UI-44] an inherited date names where it comes from', async () => {
    const t = await inheritingCore();
    const parent = await t.task({ title: 'Plan trip', deadline: '2026-10-01' });
    const child = await t.task({ title: 'Book flights', parentId: parent });
    expect((await asRead(t, child)).dates.deadline).toEqual({
      date: '2026-10-01',
      time: null,
      from: { id: parent, title: 'Plan trip' },
    });
  });

  it('[AGENT-22] [UI-44] ADR 151: each flag’s value, own setting, what following the parent gives, and its source', async () => {
    const t = await inheritingCore();
    const parent = await t.task({ title: 'Plan trip', inbox: true });
    const child = await t.task({ title: 'Book flights', parentId: parent });
    const from = { id: parent, title: 'Plan trip' };
    expect((await asRead(t, child)).flags.inbox).toEqual({
      value: true,
      own: null,
      parent: { value: true, from },
      from,
    });
    const someday = await t.task({ title: 'Learn Italian', parentId: parent, someday: true }); // [DATA-63] processed too
    const { flags } = await asRead(t, someday);
    expect(flags.someday).toEqual({ value: true, own: true, parent: { value: false } });
    expect(flags.inbox).toEqual({ value: false, own: false, parent: { value: true, from } });
  });

  it('[AGENT-22] [DATA-12] properties it has a value for, a select’s options by id and label, an unknown one unlabelled', async () => {
    const t = await inheritingCore();
    const s = await t.schema();
    const [p1, phone] = [optionId(s, 'priority', 'P1'), optionId(s, 'context', 'Phone')];
    const id = await t.task({ title: 'Call', props: { priority: p1, estimate: 90, blocked: false } });
    const context = s.properties.find((p) => p.key === 'context')!;
    await writtenElsewhere(
      t,
      [phone, GONE].map((o) => ({
        table: 'task_option' as const,
        id: taskOptionId(t.ctx, id, context.id, o),
        values: { task_id: id, property_id: context.id, option_id: o, isDeleted: 0 },
      })),
    );
    const { properties } = await asRead(t, id);
    expect(properties.map((p) => p.key)).toEqual(['priority', 'estimate', 'context']); // a yes/no at no has none
    expect(properties[0]).toMatchObject({
      name: 'Priority',
      type: 'select',
      value: { id: p1, label: 'P1' },
      text: 'P1',
    });
    expect(properties[1]).toMatchObject({ value: 90, text: '1h 30m' });
    expect(properties[2]).toMatchObject({
      value: [
        { id: phone, label: 'Phone' },
        { id: GONE, label: null },
      ],
      text: 'Phone, Unknown option',
    });
    const priority = s.properties.find((p) => p.key === 'priority')!;
    await writtenElsewhere(t, 'task_prop', taskPropId(t.ctx, id, priority.id), {
      task_id: id,
      property_id: priority.id,
      value: JSON.stringify(GONE),
      isDeleted: 0,
    });
    expect((await asRead(t, id)).properties[0]).toMatchObject({ value: { id: GONE, label: null } });
  });

  it('[AGENT-22] [DATA-31] an inherited property value names its source', async () => {
    const t = await inheritingCore(); // Context and Blocked are passed down
    const parent = await t.task({ title: 'Plan trip', props: { blocked: true } });
    const child = await t.task({ title: 'Book flights', parentId: parent });
    expect((await asRead(t, child)).properties).toEqual([
      expect.objectContaining({
        key: 'blocked',
        value: true,
        text: 'Blocked',
        from: { id: parent, title: 'Plan trip' },
      }),
    ]);
  });

  it('[AGENT-22] [PROP-27] a date property’s value is its date and time, shown in the clock’s zone', async () => {
    const t = await inheritingCore();
    await runOp(t, createProperty, { key: 'call_at', name: 'Call at', type: 'date' });
    const id = await t.task({ title: 'Call', props: { call_at: dateValue('2026-09-28', '09:00', 'UTC') } });
    const kolkata = fixedClock(FIXTURE_TODAY, 'Asia/Kolkata');
    expect(taskAsRead(await getRow(t, id), await t.schema(), kolkata).properties).toEqual([
      expect.objectContaining({
        key: 'call_at',
        value: { date: '2026-09-28', time: '14:30' },
        setIn: { zone: 'UTC', date: '2026-09-28', time: '09:00' },
      }),
    ]);
  });

  it('[AGENT-22] [AGENT-23] a digest of its notes, the same for none and empty, another for other text', async () => {
    const t = await inheritingCore();
    const a = await asRead(t, await t.task({ title: 'A', notes: 'Book early' }));
    const b = await asRead(t, await t.task({ title: 'B' }));
    expect(a.notesDigest).toBe(notesDigest('Book early'));
    expect(a.notesDigest).toMatch(/^[0-9a-f]{16}$/);
    expect(b.notesDigest).toBe(notesDigest(''));
    expect(notesDigest(null)).toBe(notesDigest(''));
    expect(notesDigest('Book early.')).not.toBe(a.notesDigest);
  });

  it('[AGENT-22] [AGENT-38] [UI-103] a repeat: its canonical phrase, and while open the date completing it moves to and the occurrence it is for', async () => {
    const t = await inheritingCore();
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    expect((await asRead(t, id)).repeat).toEqual({
      phrase: 'every day',
      state: 'moves',
      done: false,
      next: addDays(FIXTURE_TODAY, 1),
      occurrence: FIXTURE_TODAY,
    });
    const last = await t.task({ title: 'Last one', do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=1');
    expect((await asRead(t, last)).repeat).toMatchObject({ state: 'last', done: false, occurrence: FIXTURE_TODAY });
    const inert = await t.task({ title: 'No date' });
    await repeatStored(t, inert, 'FREQ=DAILY');
    expect((await asRead(t, inert)).repeat).toEqual({ phrase: 'every day', state: 'inert', done: false });
    const unreadable = await t.task({ title: 'Garbled' });
    await writtenElsewhere(t, 'task', unreadable, { recurrence: '{not a repeat' });
    expect((await asRead(t, unreadable)).repeat).toEqual({ phrase: null, state: 'unreadable', done: false });
    expect((await asRead(t, inert)).occurrenceOf).toBeNull();
  });

  it('[AGENT-22] [UI-103] a done task with a repeat says nothing of what completing it would do', async () => {
    const t = await inheritingCore();
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    await writtenElsewhere(t, 'task', id, { status: 'done', completed_at: t.ctx.clock.now() }); // completed by an older version
    expect((await asRead(t, id)).repeat).toEqual({ phrase: 'every day', state: 'moves', done: true });
    const last = await t.task({ title: 'Last one', do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=1');
    await complete(t, last); // its last occurrence: the series ends, done
    expect((await asRead(t, last)).repeat).toMatchObject({ state: 'last', done: true });
    expect((await asRead(t, last)).repeat).not.toHaveProperty('next');
    expect((await asRead(t, last)).repeat).not.toHaveProperty('occurrence'); // [AGENT-38] none to complete or skip
  });

  it('[AGENT-22] [DATA-57] a done occurrence names its series; a series lists its last done occurrences, newest first', async () => {
    const t = await inheritingCore();
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, series, 'FREQ=DAILY');
    await complete(t, series);
    const r = await read(t, series);
    expect(r.recentOccurrences).toEqual([
      expect.objectContaining({ date: FIXTURE_TODAY, completed: expect.stringMatching(/^2026-09-27T/) }),
    ]);
    const copy = r.recentOccurrences[0]!.id;
    expect((await asRead(t, copy)).occurrenceOf).toEqual({ id: series, title: 'Water plants' });
    expect((await asRead(t, copy)).repeat).toBeNull();
  });

  it('[AGENT-22] [DATA-57] the occurrences: capped, a subtask’s copy, a reopened copy and one in the Trash left out; kept after the repeat is removed', async () => {
    const t = await inheritingCore();
    const series = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    const sub = await t.task({ title: 'Fill can', parentId: series });
    await repeatStored(t, series, 'FREQ=DAILY');
    const dates = Array.from({ length: RECENT_OCCURRENCES + 3 }, (_, i) => addDays('2026-08-01', i));
    const copies = [];
    for (const d of dates) copies.push(await doneCopyStored(t, series, d));
    await doneCopyStored(t, series, '2026-09-26', { sub }); // a subtask's copy
    const reopened = copies.at(-1)!;
    await inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [reopened] })));
    const trashed = copies.at(-2)!;
    await runOp(t, deleteTasks, { ids: [trashed] });
    await inTx(t.ctx, async (tx) => void (await removeRepeat(tx, t.ctx, { ids: [series] })));
    const listed = (await read(t, series)).recentOccurrences.map((o) => o.date);
    expect(listed).toEqual(dates.slice(0, -2).reverse().slice(0, RECENT_OCCURRENCES));
  });

  it('[AGENT-22] [UI-10] its open subtasks, in order, each with how many are open below it', async () => {
    const t = await inheritingCore();
    const parent = await t.task({ title: 'Plan trip' });
    const b = await t.task({ title: 'Book flights', parentId: parent });
    await t.task({ title: 'Compare fares', parentId: b });
    const done = await t.task({ title: 'Renew passport', parentId: parent });
    await complete(t, done);
    const c = await t.task({ title: 'Pack', parentId: parent });
    expect((await read(t, parent)).openSubtasks).toEqual([
      { id: b, title: 'Book flights', openBelow: 1, progress: { done: 0, total: 1 } },
      { id: c, title: 'Pack', openBelow: 0, progress: { done: 0, total: 0 } },
    ]);
  });

  it('[AGENT-48] [UI-10] its progress and each open subtask’s: done of all the tasks below, at every level, a done copy never counting', async () => {
    const t = await inheritingCore();
    const goal = await t.task({ title: 'Run a half marathon' });
    const plan = await t.task({ title: 'Training plan', parentId: goal });
    await complete(t, await t.task({ title: 'Week 1', parentId: plan }));
    await t.task({ title: 'Week 2', parentId: plan });
    const habit = await t.task({ title: 'Stretch', parentId: goal, do_date: FIXTURE_TODAY });
    await repeatStored(t, habit, 'FREQ=DAILY');
    await complete(t, habit); // moves on, leaving a done copy beside it
    const { task, openSubtasks } = await read(t, goal);
    expect(task.progress).toEqual({ done: 1, total: 4 }); // the plan, its two weeks, the habit
    expect(openSubtasks.map((s) => [s.title, s.progress])).toEqual([
      ['Training plan', { done: 1, total: 2 }],
      ['Stretch', { done: 0, total: 0 }],
    ]);
  });

  it('[AGENT-22] a task in the Trash, deleted forever, or never there answers where it is', async () => {
    const t = await inheritingCore();
    const s = await t.schema();
    const trashed = await t.task({ title: 'Old plan' });
    await runOp(t, deleteTasks, { ids: [trashed] });
    expect(await readTaskAsRead(t.ctx, s, trashed)).toEqual({ kind: 'trash' }); // the schema read before still lists it live
    await inTx(t.ctx, async (tx) => void (await purgeTask(tx, t.ctx, { id: trashed })));
    expect(await readTaskAsRead(t.ctx, await t.schema(), trashed)).toEqual({ kind: 'gone' });
    expect(await readTaskAsRead(t.ctx, s, 'no-such-task0000000000')).toEqual({ kind: 'gone' });
  });
});

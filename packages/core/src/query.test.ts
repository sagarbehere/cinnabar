import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { doneCopyId } from './ids';
import { completeTasks, deleteTasks, reopenTasks } from './operations/tasks';
import { decodeTaskRow, getTask, loadSchema, queryTasks, type DecodedTask, type Schema } from './query';
import { repeatStored, runOp, storedRows, testCore, type TestCore } from './testing';
import type { Tx } from './tx';

describe('a decoded task (R-162)', () => {
  it('carries its built-in columns typed: text, or none; tags a list of text', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'Plan trip', tags: ['travel'] });
    const task = (await getTask(t.ctx, await loadSchema(t.ctx), id))!;
    expect([task.title, task.notes, task.parent_id, task.do_date, task.tags]).toEqual([
      'Plan trip',
      null,
      null,
      null,
      ['travel'],
    ]);
    expect(typeof task.created_at).toBe('string');
    expectTypeOf(task.title).toEqualTypeOf<string>();
    expectTypeOf(task.created_at).toEqualTypeOf<string>();
    expectTypeOf(task.notes).toEqualTypeOf<string | null>();
    expectTypeOf(task.parent_id).toEqualTypeOf<string | null>();
    expectTypeOf(task.tags).toEqualTypeOf<readonly string[]>();
    expectTypeOf<DecodedTask['inbox']>().toEqualTypeOf<boolean>();
  });

  it('reads a stored value that isn’t text as none, a title as empty, and keeps only the tags that are text (lesson 6)', async () => {
    const t = await testCore();
    const row = {
      id: 'a',
      status: 'open',
      title: 5,
      notes: 42,
      parent_id: 7,
      created_at: null,
      tags: '[1, "travel", null]',
      ancestor_ids: null,
    };
    const task = decodeTaskRow(row, await loadSchema(t.ctx));
    expect([task.title, task.notes, task.parent_id, task.created_at, task.tags]).toEqual([
      '',
      null,
      null,
      '',
      ['travel'],
    ]);
  });
});

describe('[UI-10] the tasks below a parent, open and done (ADR 262)', () => {
  /** Each task's open and done counts below it, by title, as `queryTasks` reads them (restricted to `ids`, when given). */
  async function belowOf(t: TestCore, ids?: readonly string[]): Promise<Record<string, [number, number]>> {
    const rows = await queryTasks(t.ctx, await t.schema(), ids ? { ids } : {});
    return Object.fromEntries(
      rows.map((r) => [r.title, [r.open_descendant_count ?? -1, r.done_descendant_count ?? -1] as [number, number]]),
    );
  }
  const run = <I>(t: TestCore, op: (tx: Tx, ctx: TestCore['ctx'], s: Schema, input: I) => Promise<unknown>, input: I) =>
    runOp(t, op, input);
  const complete = (t: TestCore, ...ids: string[]) => run(t, completeTasks, { ids, subtasks: 'only-this' as const });
  const reopen = (t: TestCore, ...ids: string[]) =>
    run(t, (tx, ctx, _s, input: { ids: string[] }) => reopenTasks(tx, ctx, input), { ids });

  /** Health → Run a half marathon → Training plan → its tasks, as the render's tree. */
  async function tree(t: TestCore) {
    const health = await t.task({ title: 'Health' });
    const goal = await t.task({ title: 'Run a half marathon', parentId: health });
    await t.task({ title: 'Buy shoes', parentId: goal, status: 'done' });
    const plan = await t.task({ title: 'Training plan', parentId: goal });
    await t.task({ title: 'Week 1', parentId: plan, status: 'done' });
    const week2 = await t.task({ title: 'Week 2', parentId: plan, status: 'done' });
    await t.task({ title: 'Stretch', parentId: week2 }); // open, under a done parent
    await t.task({ title: 'Week 3', parentId: plan, someday: true }); // in Someday: open
    const gone = await t.task({ title: 'Old plan', parentId: plan, status: 'done' });
    await run(t, deleteTasks, { ids: [gone] }); // the Trash never counts
    return { health, goal, plan };
  }

  it('[UI-10] counts every task below at every level: the open ones as the open count, the done ones beside them; the Trash none, Someday open', async () => {
    const t = await testCore();
    const { goal, plan } = await tree(t);
    const all = await belowOf(t);
    expect(all).toMatchObject({
      Health: [4, 3], // the goal, the plan, Stretch and Week 3 open; Buy shoes, Week 1 and Week 2 done
      'Run a half marathon': [3, 3],
      'Training plan': [2, 2],
      'Week 2': [1, 0],
      Stretch: [0, 0],
    });
    expect(all['Old plan']).toBeUndefined();
    // restricted to some ids, the same numbers
    expect(await belowOf(t, [goal, plan])).toEqual({
      'Run a half marathon': all['Run a half marathon'],
      'Training plan': all['Training plan'],
    });
  });

  it('[UI-10] [DATA-57] [DATA-56] a repeating task counts as one open task; its done copies and its subtasks’ copies never count, and its own subtasks start over each cycle', async () => {
    const t = await testCore(); // today is FIXTURE_TODAY
    const project = await t.task({ title: 'Project' });
    const habit = await t.task({ title: 'Water plants', parentId: project, do_date: FIXTURE_TODAY });
    await repeatStored(t, habit, 'FREQ=DAILY');
    const step = await t.task({ title: 'Fill the can', parentId: habit });
    await complete(t, step);
    expect((await belowOf(t)).Project).toEqual([1, 1]); // the habit open, its subtask done this occurrence
    await complete(t, habit); // moves on: a copy of it and of its done subtask, the subtask reset
    expect((await storedRows(t, 'task')).filter((r) => r.repeat_of === habit)).toHaveLength(2);
    expect((await belowOf(t)).Project).toEqual([2, 0]);
  });

  it('[UI-10] [DATA-60] a reopened done copy counts as open; completed again it leaves the total (a rare form, accepted)', async () => {
    const t = await testCore();
    const project = await t.task({ title: 'Project' });
    const habit = await t.task({ title: 'Water plants', parentId: project, do_date: FIXTURE_TODAY });
    await repeatStored(t, habit, 'FREQ=DAILY');
    await complete(t, habit);
    const copy = doneCopyId(t.ctx, habit, FIXTURE_TODAY);
    expect((await belowOf(t)).Project).toEqual([1, 0]);
    await reopen(t, copy);
    expect((await belowOf(t)).Project).toEqual([2, 0]);
    await complete(t, copy);
    expect((await belowOf(t)).Project).toEqual([1, 0]);
  });

  it('[UI-10] a series whose repeat has ended is done; a reopened copy that took a repeat of its own and ended isn’t counted done (a rare form, accepted)', async () => {
    const t = await testCore();
    const project = await t.task({ title: 'Project' });
    const last = await t.task({ title: 'Course', parentId: project, do_date: FIXTURE_TODAY });
    await repeatStored(t, last, 'FREQ=DAILY;COUNT=2', { done: 1 });
    await complete(t, last); // its last occurrence: the series ends, done, no copy
    expect((await storedRows(t, 'task', { id: last }))[0]).toMatchObject({ status: 'done', repeat_of: null });
    expect((await belowOf(t)).Project).toEqual([0, 1]);

    const habit = await t.task({ title: 'Water plants', parentId: project, do_date: FIXTURE_TODAY });
    await repeatStored(t, habit, 'FREQ=DAILY');
    await complete(t, habit);
    const copy = doneCopyId(t.ctx, habit, FIXTURE_TODAY);
    await reopen(t, copy);
    await repeatStored(t, copy, 'FREQ=DAILY;COUNT=2', { done: 1 });
    await complete(t, copy); // its own repeat ends: done, still a copy
    expect((await storedRows(t, 'task', { id: copy }))[0]).toMatchObject({ status: 'done', repeat_of: habit });
    expect((await belowOf(t)).Project).toEqual([1, 1]);
  });

  it('[UI-10] [DATA-69] a reminder counts as a task, a dismissed one as done', async () => {
    const t = await testCore();
    const trip = await t.task({ title: 'Trip' });
    await t.task({ title: 'Book hotel', parentId: trip, kind: 'reminder' });
    const call = await t.task({ title: 'Call Sam', parentId: trip, kind: 'reminder' });
    await complete(t, call);
    expect((await belowOf(t)).Trip).toEqual([1, 1]);
  });
});

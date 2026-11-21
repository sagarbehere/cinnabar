// [DATA-61] [DATA-60] Skipping an occurrence, removing a repeat, deleting a series, and reopening a copy (ADR 200 decisions 30, 31; D134).
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { doneCopyId } from '../ids';
import { readRecurrence } from '../recurrence';
import { createTestCore, repeatStored, runOp, storedRows, type TestCore } from '../testing';
import { inTx } from '../tx';
import { seedNewAccount } from '../views';
import { removeRepeat, skipOccurrence } from './repeats';
import { completeTasks, deleteTasks, reopenTasks } from './tasks';
import { restoreTask } from './trash';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
});

async function series(
  rule = 'FREQ=DAILY',
  o: { do_date?: string; from?: string; done?: number; parentId?: string } = {},
): Promise<string> {
  const id = await t.task({
    title: 'Water plants',
    do_date: o.do_date ?? FIXTURE_TODAY,
    ...(o.parentId ? { parentId: o.parentId } : {}),
  });
  await repeatStored(t, id, rule, o);
  return id;
}
const stored = async (id: string): Promise<Row | undefined> => (await storedRows(t, 'task', { id }))[0];
const copies = async () => (await storedRows(t, 'task')).filter((r) => r.repeat_of !== null);
const skip = (...ids: string[]) =>
  runOp(t, (tx, ctx, _s, input: { ids: string[] }) => skipOccurrence(tx, ctx, input), { ids });
const complete = (...ids: string[]) => runOp(t, completeTasks, { ids, subtasks: 'only-this' });

describe('skipping an occurrence', () => {
  it('[DATA-61] moves the task to its next occurrence, counted as skipped, with no copy', async () => {
    const id = await series('FREQ=DAILY', { do_date: '2026-09-25', done: 2 });
    expect(await skip(id)).toEqual([
      { id, title: 'Water plants', outcome: 'skipped', next: FIXTURE_TODAY, skipped: 1 },
    ]); // the 26th passed over too
    expect(await stored(id)).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY, repeat_done: 4 });
    expect(await copies()).toEqual([]);
  });

  it('[DATA-61] [DATA-55] after done, the next counts from today', async () => {
    const id = await series('FREQ=DAILY;INTERVAL=3', { do_date: '2026-09-20', from: 'completion' });
    expect(await skip(id)).toEqual([{ id, title: 'Water plants', outcome: 'skipped', next: '2026-09-30', skipped: 0 }]);
  });

  it('[DATA-61] on the last occurrence it ends the series: the repeat removed, the task left as it is', async () => {
    const id = await series('FREQ=DAILY;COUNT=2', { done: 1 });
    expect(await skip(id)).toEqual([{ id, title: 'Water plants', outcome: 'ended' }]);
    expect(await stored(id)).toMatchObject({
      status: 'open',
      do_date: FIXTURE_TODAY,
      recurrence: null,
      repeat_done: null,
    });
  });

  it('[DATA-61] its subtasks are left as they are', async () => {
    const id = await series();
    const step = await t.task({ title: 'Check the soil', parentId: id });
    await complete(step);
    await skip(id);
    expect(await stored(step)).toMatchObject({ status: 'done' });
    expect(await copies()).toEqual([]);
  });

  it('[DATA-61] a task that is done or has no repeat refuses the step, naming it, and nothing is written', async () => {
    const id = await series();
    const plain = await t.task({ title: 'Plain', do_date: FIXTURE_TODAY });
    await expect(skip(id, plain)).rejects.toThrow('“Plain” has no repeat to skip.');
    const inert = await t.task({ title: 'No do date' });
    await repeatStored(t, inert, 'FREQ=DAILY');
    await expect(skip(inert)).rejects.toThrow('“No do date” has no repeat to skip.');
    const ended = await series('FREQ=DAILY;COUNT=1');
    await complete(ended); // its last: done, the repeat kept
    await expect(skip(ended)).rejects.toThrow('“Water plants” has no repeat to skip.');
    expect(await stored(id)).toMatchObject({ do_date: FIXTURE_TODAY, repeat_done: 0 });
  });
});

describe('removing a repeat', () => {
  it('[DATA-61] clears the rule and the count together; a task without one is left unwritten', async () => {
    const id = await series('FREQ=DAILY', { done: 3 });
    const plain = await t.task({ title: 'Plain' });
    let removed: Awaited<ReturnType<typeof removeRepeat>> = [];
    const set = await inTx(t.ctx, async (tx) => void (removed = await removeRepeat(tx, t.ctx, { ids: [id, plain] })));
    expect(await stored(id)).toMatchObject({ recurrence: null, repeat_done: null, do_date: FIXTURE_TODAY });
    expect(set.forward.map((op) => op.id)).toEqual([id]);
    expect(removed).toEqual([{ id, title: 'Water plants' }]); // those it removed, named for the toast ([UI-104])
  });

  it('[DATA-61] none of the tasks has a repeat: refused, naming the first, nothing written', async () => {
    const plain = await t.task({ title: 'Plain' });
    await expect(inTx(t.ctx, async (tx) => void (await removeRepeat(tx, t.ctx, { ids: [plain] })))).rejects.toThrow(
      '“Plain” has no repeat to remove.',
    );
  });
});

describe('deleting a series, reopening a copy', () => {
  it('[DATA-61] deleting the live task ends the series; Restore brings it back with its repeat', async () => {
    const id = await series('FREQ=DAILY', { done: 2 });
    await runOp(t, deleteTasks, { ids: [id] });
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id }));
    const row = (await stored(id))!;
    expect(readRecurrence(row.recurrence)).toMatchObject({ anchor: 'do' });
    expect(row.repeat_done).toBe(2);
  });

  it('[DATA-60] reopening a copy makes it an ordinary open task, keeping repeat_of; the series is left as it is', async () => {
    const id = await series();
    await complete(id);
    const copy = doneCopyId(t.ctx, id, FIXTURE_TODAY);
    const before = await stored(id);
    await inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [copy] })));
    expect(await stored(copy)).toMatchObject({ status: 'open', completed_at: null, repeat_of: id, recurrence: null });
    expect(await stored(id)).toEqual(before);
  });
});

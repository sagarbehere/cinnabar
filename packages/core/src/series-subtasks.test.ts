// [DATA-56] A series' subtasks when it moves forward (ADR 200 decision 24, D133): reset for the next occurrence and copied.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { UndoStack } from './commands/undo';
import { doneCopyId } from './ids';
import { lifecycleOf } from './lifecycle';
import { completeTasks, deleteTasks, reopenTasks, updateTask, type TaskUpdate } from './operations/tasks';
import {
  childTitles,
  createTestCore,
  repeatStored,
  runOp,
  storedRows,
  updateTaskTx,
  writtenElsewhere,
  type TestCore,
} from './testing';
import { inTx } from './tx';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
});

/** A series from its do date today: daily unless a rule is given. */
async function series(title: string, o: { rule?: string; parentId?: string } = {}): Promise<string> {
  const id = await t.task({ title, do_date: FIXTURE_TODAY, ...(o.parentId ? { parentId: o.parentId } : {}) });
  await repeatStored(t, id, o.rule ?? 'FREQ=DAILY');
  return id;
}
const sub = (title: string, parentId: string, more: Omit<Parameters<TestCore['task']>[0], 'title'> = {}) =>
  t.task({ title, parentId, ...more });
const complete = (ids: string[], subtasks: 'all' | 'only-this' = 'only-this') =>
  inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids, subtasks })));
const edit = (id: string, patch: TaskUpdate) => runOp(t, updateTask, { id, patch });
const stored = async (id: string): Promise<Row | undefined> => (await storedRows(t, 'task', { id }))[0];
const copy = (seriesId: string, of: string | null = null) => doneCopyId(t.ctx, seriesId, FIXTURE_TODAY, of);

describe('a series’ subtasks when it moves forward', () => {
  it('[DATA-56] [TREE-08] a series in a parent loop sync stored moves forward alone, with its copy; the task in the loop is left', async () => {
    const s = await series('Weekly review');
    const a = await sub('Inbox zero', s);
    await complete([a]);
    await writtenElsewhere(t, 'task', s, { parent_id: a }); // a loop the repair hasn't fixed yet
    const set = await complete([s]);
    expect(set.completions).toEqual([
      expect.objectContaining({ id: s, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
    ]);
    expect(await stored(copy(s))).toMatchObject({ status: 'done', parent_id: a });
    expect(await stored(a)).toMatchObject({ status: 'done' });
    expect(await stored(copy(s, a))).toBeUndefined();
  });

  it('[DATA-58] [DATA-56] E-13: a step that already changed a subtask the series would reset is refused, naming it, and writes nothing', async () => {
    const s = await series('Weekly review');
    const a = await sub('Inbox zero', s, { due_date: '2026-09-30' });
    await complete([a]);
    const step = inTx(t.ctx, async (tx) => {
      await updateTaskTx(tx, t.ctx, a, { due_date: '2026-10-05' });
      await completeTasks(tx, t.ctx, await t.schema(), { ids: [s], subtasks: 'only-this' });
    });
    await expect(step).rejects.toThrow('Couldn’t complete “Inbox zero”: this step already changed whether it’s done.');
    expect(await stored(s)).toMatchObject({ do_date: FIXTURE_TODAY, repeat_done: 0 });
  });

  it('[DATA-56] a done subtask is reopened, its own dates moved with the series, and copied under the series’ copy with its own completion time; an open one is left', async () => {
    const s = await series('Weekly review');
    const done = await sub('Inbox zero', s, { due_date: '2026-09-30' });
    const open = await sub('Plan next week', s, { do_date: '2026-09-29' });
    await complete([done]);
    const doneAt = (await stored(done))!.completed_at;
    const set = await complete([s]);

    expect(set.completions).toEqual([
      expect.objectContaining({ id: s, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
    ]);
    expect(await stored(done)).toMatchObject({ status: 'open', completed_at: null, due_date: '2026-10-01' });
    expect(await stored(copy(s, done))).toMatchObject({
      title: 'Inbox zero',
      status: 'done',
      completed_at: doneAt,
      due_date: '2026-09-30',
      parent_id: copy(s),
      repeat_of: s,
      repeat_date: FIXTURE_TODAY,
      copy_of: done,
      recurrence: null,
    });
    expect(await stored(open)).toMatchObject({ status: 'open', do_date: '2026-09-29' });
    expect(await stored(copy(s, open))).toBeUndefined();
    expect(await childTitles(t, copy(s))).toEqual(['Inbox zero']);
  });

  it('[DATA-56] [DATA-43] R-479: a done subtask whose completion time isn’t an instant is copied with the step’s time, not that text', async () => {
    const s = await series('Weekly review');
    const done = await sub('Inbox zero', s);
    await complete([done]);
    await writtenElsewhere(t, 'task', done, { completed_at: FIXTURE_TODAY }); // text, a date, not an instant
    await complete([s]);
    expect((await stored(copy(s, done)))?.completed_at).toEqual(expect.stringMatching(/^\d{4}-\d\d-\d\dT/));
  });

  it('[DATA-56] [DATA-58] with all its subtasks: each is copied (outcome `copied`), in the outline’s order, with the step’s time, and stays open without a status write', async () => {
    const s = await series('Weekly review');
    const a = await sub('Inbox zero', s);
    const b = await sub('Plan next week', s);
    const set = await complete([s], 'all');
    expect(set.completions).toEqual([
      expect.objectContaining({ id: s, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
      { id: a, outcome: 'copied' },
      { id: b, outcome: 'copied' },
    ]);
    expect(
      set.forward.filter((op) => op.table === 'task' && (op.id === a || op.id === b) && 'status' in op.values),
    ).toEqual([]);
    expect(await childTitles(t, copy(s))).toEqual(['Inbox zero', 'Plan next week']);
    const seriesCopy = (await stored(copy(s)))!;
    expect(await stored(copy(s, a))).toMatchObject({ status: 'done', completed_at: seriesCopy.completed_at });
    expect(await stored(a)).toMatchObject({ status: 'open' });
  });

  it('[DATA-56] a done subtask under an open one is copied under its nearest copied ancestor’s copy; under a done one, under that one’s copy', async () => {
    const s = await series('Weekly review');
    const open = await sub('Errands', s);
    const below = await sub('Post office', open);
    const done = await sub('Finances', s);
    const inner = await sub('Pay rent', done);
    await complete([below, inner]);
    await complete([done]);
    await complete([s]);
    expect(await stored(copy(s, below))).toMatchObject({ parent_id: copy(s), status: 'done' });
    expect(await stored(copy(s, inner))).toMatchObject({ parent_id: copy(s, done), status: 'done' });
    expect(await stored(copy(s, open))).toBeUndefined();
    expect((await stored(open))!.status).toBe('open');
  });

  it('[DATA-56] D133: a done copy, and a task below it, is never reset or copied', async () => {
    const s = await series('Weekly review');
    const r = await series('Water plants', { parentId: s });
    await complete([r]); // moves forward on its own, its copy beside it
    const rCopy = doneCopyId(t.ctx, r, FIXTURE_TODAY);
    const note = await sub('Note on that day', rCopy);
    await complete([note]);
    const set = await complete([s]);
    expect(await stored(rCopy)).toMatchObject({ status: 'done', parent_id: s });
    expect((await stored(note))!.status).toBe('done');
    expect(set.forward.filter((op) => op.id === rCopy || op.id === note)).toEqual([]);
    expect(await stored(copy(s, rCopy))).toBeUndefined();
  });

  it('[DATA-56] [DATA-60] a reopened copy under a series, and a done task below it, stay history when the series moves forward', async () => {
    const s = await series('Weekly review');
    const r = await series('Water plants', { parentId: s });
    await complete([r]);
    const rCopy = doneCopyId(t.ctx, r, FIXTURE_TODAY);
    await inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [rCopy] }))); // an ordinary open task now, but for its repeat_of
    const below = await sub('Note on that day', rCopy);
    await complete([below]);
    const set = await complete([s]);
    expect(set.forward.filter((op) => op.id === rCopy || op.id === below)).toEqual([]);
    expect(await stored(below)).toMatchObject({ status: 'done' });
    expect(await stored(copy(s, below))).toBeUndefined();
  });

  it('[DATA-56] a recurring subtask completed with its series moves by the series’ days, not its own rule, and isn’t counted', async () => {
    const s = await series('Weekly review', { rule: 'FREQ=WEEKLY;WKST=MO;BYDAY=SU' });
    const r = await series('Water plants', { parentId: s });
    const set = await complete([s], 'all');
    expect(set.completions).toEqual([
      expect.objectContaining({ id: s, outcome: 'advanced', next: '2026-10-04', skipped: 0 }),
      { id: r, outcome: 'copied' },
    ]);
    expect(await stored(r)).toMatchObject({ status: 'open', do_date: '2026-10-04', repeat_done: 0 });
    expect(await stored(copy(s, r))).toMatchObject({ status: 'done', do_date: FIXTURE_TODAY, recurrence: null });
  });

  it('[DATA-56] a recurring subtask under a task that doesn’t move forward moves forward on its own', async () => {
    const parent = await t.task({ title: 'Garden' });
    const r = await series('Water plants', { parentId: parent });
    const set = await complete([parent], 'all');
    expect(set.completions).toEqual([
      { id: parent, outcome: 'done' },
      expect.objectContaining({ id: r, outcome: 'advanced', next: '2026-09-28', skipped: 0 }),
    ]);
  });

  it('[DATA-56] [DATA-60] [CMD-15] undo puts the subtasks back, done with their times and dates, and removes every copy', async () => {
    const s = await series('Weekly review');
    const done = await sub('Inbox zero', s, { due_date: '2026-09-30' });
    await complete([done]);
    const before = (await stored(done))!;
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete([s]) });
    await undo.undo(t.ctx);
    expect(await stored(done)).toMatchObject({
      status: 'done',
      completed_at: before.completed_at,
      due_date: '2026-09-30',
    });
    for (const id of [copy(s), copy(s, done)]) expect(lifecycleOf((await stored(id))!)).toBe('gone');
  });

  it('[DATA-60] [CMD-15] a series kept whole keeps its subtasks as the completion left them, a subtask done before it included', async () => {
    const s = await series('Weekly review');
    const done = await sub('Inbox zero', s);
    await complete([done]); // done before the series' completion: reset with it, with no completion of its own
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete([s]) });
    const reset = (await stored(done))!;
    await writtenElsewhere(t, 'task', s, { do_date: '2026-10-09' }); // the series moved on elsewhere
    await undo.undo(t.ctx);
    expect(await stored(done)).toMatchObject({ status: reset.status, completed_at: reset.completed_at });
    for (const id of [copy(s), copy(s, done)]) expect(lifecycleOf((await stored(id))!)).toBe('live');
  });

  it('[DATA-60] [CMD-15] a done subtask under an open one is in its series’ completion: kept with it, both ways', async () => {
    for (const elsewhere of ['series', 'subtask'] as const) {
      const s = await series('Weekly review');
      const plan = await sub('Plan', s); // open: the completion doesn't write it
      const done = await sub('Inbox zero', plan);
      await complete([done]);
      const undo = new UndoStack();
      undo.push({ label: 'Complete', set: await complete([s]) });
      const reset = (await stored(done))!;
      if (elsewhere === 'series') await writtenElsewhere(t, 'task', s, { do_date: '2026-10-09' });
      else await writtenElsewhere(t, 'task', done, { status: 'done', completed_at: '2026-09-27T10:00:00Z' }); // done again on the phone
      await undo.undo(t.ctx);
      expect((await stored(done))!.status, elsewhere).toBe(elsewhere === 'series' ? reset.status : 'done');
      expect((await stored(s))!.do_date, elsewhere).not.toBe(FIXTURE_TODAY); // the series stays moved forward
      for (const id of [copy(s), copy(s, done)]) expect(lifecycleOf((await stored(id))!), elsewhere).toBe('live');
    }
  });

  it('[DATA-60] [CMD-17] a redo’s completion is undone whole or not at all too', async () => {
    const s = await series('Weekly review');
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete([s]) });
    await undo.undo(t.ctx);
    await undo.redo(t.ctx);
    await writtenElsewhere(t, 'task', s, { do_date: '2026-10-09' });
    await undo.undo(t.ctx);
    expect(lifecycleOf((await stored(copy(s)))!)).toBe('live');
  });

  it('[DATA-60] [CMD-15] each series is its own unit: one changed elsewhere keeps only its own completion', async () => {
    const [a, b] = [await series('Weekly review'), await series('Water plants')];
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete([a, b]) });
    await writtenElsewhere(t, 'task', a, { do_date: '2026-10-09' });
    await undo.undo(t.ctx);
    expect([lifecycleOf((await stored(copy(a)))!), lifecycleOf((await stored(copy(b)))!)]).toEqual(['live', 'gone']);
    expect((await stored(b))!.do_date).toBe(FIXTURE_TODAY);
  });

  it('[DATA-56] D133: a subtask’s copy under a series’ copy in the Trash is left alone with it', async () => {
    const s = await series('Weekly review');
    const done = await sub('Inbox zero', s);
    await complete([done]);
    await complete([s]);
    await runOp(t, deleteTasks, { ids: [copy(s)] }); // its subtask's copy goes with it
    const fresh = await sub('Clear the desk', s); // done after the copy went to the Trash: its copy would have no live parent
    await complete([done, fresh]);
    await edit(s, { do_date: FIXTURE_TODAY }); // the same occurrence again
    const set = await complete([s]);
    expect(set.forward.filter((op) => op.id === copy(s) || op.id === copy(s, done))).toEqual([]);
    expect(lifecycleOf((await stored(copy(s, done)))!)).toBe('trash');
    expect(await stored(copy(s, fresh))).toBeUndefined();
    expect((await stored(done))!.status).toBe('open'); // the subtask is still reset
  });
});

// [DATA-57] [DATA-18] A recurring task's done copy (ADR 200 decision 25, D132): the occurrence completed, kept beside the series.
import { asPropId } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { SCHEMA, type Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { UndoStack } from './commands/undo';
import { doneCopyId, taskOptionId, taskPropId, taskTagId } from './ids';
import { lifecycleOf } from './lifecycle';
import { completeTasks, deleteTasks, updateTask, type TaskUpdate } from './operations/tasks';
import { purgeTask } from './operations/trash';
import {
  addMockProperties,
  childTitles,
  createTestCore,
  liveTasks,
  optionId,
  propertyIdOf,
  repeatStored,
  runOp,
  storedRows,
  writtenElsewhere,
  type TestCore,
} from './testing';
import { inTx } from './tx';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
});

/** A daily series from its do date, today unless given. */
async function daily(input: Parameters<TestCore['task']>[0]): Promise<string> {
  const id = await t.task({ do_date: FIXTURE_TODAY, ...input });
  await repeatStored(t, id, 'FREQ=DAILY');
  return id;
}
const complete = (...ids: string[]) =>
  inTx(t.ctx, async (tx) => void (await completeTasks(tx, t.ctx, await t.schema(), { ids })));
const edit = (id: string, patch: TaskUpdate) => runOp(t, updateTask, { id, patch });
const stored = async (id: string): Promise<Row | undefined> => (await storedRows(t, 'task', { id }))[0];
const copyOf = (id: string, date = FIXTURE_TODAY) => doneCopyId(t.ctx, id, date);
/** [CMD-61] The outcome of completing today's occurrence of a daily series: it moves on to tomorrow, naming the occurrence and its copy. */
const todayCompleted = (id: string) => ({
  id,
  outcome: 'advanced',
  next: '2026-09-28',
  skipped: 0,
  occurrence: FIXTURE_TODAY,
  copy: copyOf(id),
});
const tagsOf = async (taskId: string) =>
  (await storedRows(t, 'task_tag', { task_id: taskId }))
    .filter((r) => r.isDeleted !== 1)
    .map((r) => r.tag)
    .sort();

/** [DATA-57] The columns a copy sets itself (D132); every other column of the task is the occurrence's, as stored. */
const SET_BY_THE_COPY = [
  'status',
  'completed_at',
  'created_at',
  'created_by',
  'updated_by',
  'recurrence',
  'repeat_done',
  'repeat_of',
  'repeat_date',
  'copy_of',
  'order_key',
  'isDeleted',
  'deleted_at',
  'purged_at',
  'creation_undone',
];

describe('the done copy', () => {
  it('[DATA-57] [DATA-18] [CMD-61] completing a recurring task leaves a done copy of the occurrence, appended under its parent; the outcome stays advanced, naming the occurrence and its copy', async () => {
    const home = await t.task({ title: 'Home' });
    await t.task({ title: 'Earlier', parentId: home });
    const schema = await t.schema();
    const [p1, phone] = [optionId(schema, 'priority', 'P1'), optionId(schema, 'context', 'Phone')];
    const id = await daily({
      title: 'Water plants',
      parentId: home,
      notes: 'The ferns too',
      tags: ['home'],
      props: { priority: p1, context: [phone] },
      someday: true,
      due_date: '2026-09-29',
      due_time: '17:00',
    });
    const orphan = asPropId('a-property-gone'); // a value whose property no other device has any more, and an option the property lost
    const context = await propertyIdOf(t, 'context');
    await writtenElsewhere(t, [
      {
        table: 'task_prop',
        id: taskPropId(t.ctx, id, orphan),
        values: { task_id: id, property_id: orphan, value: '"kept"' },
      },
      {
        table: 'task_option',
        id: taskOptionId(t.ctx, id, context, 'o-gone'),
        values: { task_id: id, property_id: context, option_id: 'o-gone' },
      },
    ]);
    const before = (await stored(id))!;
    const set = await complete(id);

    expect(set.completions).toEqual([todayCompleted(id)]); // [CMD-61] the occurrence and its copy, which the hold asks
    const copy = (await stored(copyOf(id)))!;
    expect(copy).toMatchObject({
      title: 'Water plants',
      notes: 'The ferns too',
      status: 'done',
      someday: 1,
      parent_id: home,
      do_date: FIXTURE_TODAY,
      due_date: '2026-09-29',
      due_time: '17:00',
      due_zone: 'UTC',
      due_at: '2026-09-29T17:00:00.000Z',
      recurrence: null,
      repeat_done: null,
      repeat_of: id,
      repeat_date: FIXTURE_TODAY,
      copy_of: null,
      isDeleted: 0,
      deleted_at: null,
      purged_at: null,
      creation_undone: null,
      created_by: t.ctx.device,
    });
    expect(copy.created_at).toBe(copy.completed_at);
    expect(copy.completed_at).toMatch(/^2026-09-27T/);
    for (const c of Object.keys(SCHEMA.task).filter((c) => !SET_BY_THE_COPY.includes(c)))
      expect(copy[c], c).toEqual(before[c]); // D132: a column added later is copied too
    expect(await childTitles(t, home)).toEqual(['Earlier', 'Water plants', 'Water plants']); // the live task, then its copy last
    expect(await tagsOf(copyOf(id))).toEqual(['home']);
    const values = (await storedRows(t, 'task_prop', { task_id: copyOf(id) })).map((r) => [r.property_id, r.value]);
    expect(values).toEqual(
      expect.arrayContaining([
        [await propertyIdOf(t, 'priority'), JSON.stringify(p1)],
        [orphan, '"kept"'],
      ]),
    );
    const options = (await storedRows(t, 'task_option', { task_id: copyOf(id) })).map((r) => r.option_id).sort();
    expect(options).toEqual([phone, 'o-gone'].sort());
  });

  it('[DATA-57] two series completed in one step: each copy appended, in the order completed', async () => {
    const a = await daily({ title: 'Water plants' });
    const b = await daily({ title: 'Feed the cat' });
    await complete(a, b);
    const top = (await liveTasks(t)).filter((r) => r.parent_id === null).map((r) => [r.title, r.status]);
    expect(top.slice(-4)).toEqual([
      ['Water plants', 'open'],
      ['Feed the cat', 'open'],
      ['Water plants', 'done'],
      ['Feed the cat', 'done'],
    ]);
  });

  it('[DATA-57] a task completed as a plain one, or a series that has ended, leaves no copy', async () => {
    const plain = await t.task({ title: 'Plain', do_date: FIXTURE_TODAY });
    const ended = await t.task({ title: 'Course', do_date: FIXTURE_TODAY });
    await repeatStored(t, ended, 'FREQ=DAILY;COUNT=2', { done: 1 });
    await complete(plain, ended);
    expect((await storedRows(t, 'task')).filter((r) => r.repeat_of !== null)).toEqual([]);
  });

  it('[DATA-57] [DATA-60] [CMD-15] undo removes the copy with its rows, and redo brings it back whole', async () => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete(id) });
    await undo.undo(t.ctx);
    expect(lifecycleOf((await stored(copyOf(id)))!)).toBe('gone');
    expect(await tagsOf(copyOf(id))).toEqual([]);
    expect((await stored(id))!.do_date).toBe(FIXTURE_TODAY);
    await undo.redo(t.ctx);
    expect(await stored(copyOf(id))).toMatchObject({
      status: 'done',
      isDeleted: 0,
      purged_at: null,
      creation_undone: null,
    });
    expect(await tagsOf(copyOf(id))).toEqual(['home']);
  });

  it('[DATA-60] [CMD-15] a completion is undone whole or not at all: with the series changed since on another device, its copy stays too', async () => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete(id) });
    await writtenElsewhere(t, 'task', id, { do_date: '2026-10-09' }); // the series moved on elsewhere, after the step
    await undo.undo(t.ctx);
    expect(lifecycleOf((await stored(copyOf(id)))!)).toBe('live'); // the occurrence stays in the Logbook
    expect(await tagsOf(copyOf(id))).toEqual(['home']);
    expect((await stored(id))!.do_date).toBe('2026-10-09');
  });

  it('[DATA-60] [CMD-15] a copy the step rewrote is in its completion too: completed again after an undo, then the series moved on, the undo keeps it all', async () => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete(id) });
    await undo.undo(t.ctx);
    undo.push({ label: 'Complete', set: await complete(id) }); // the same occurrence: its copy brought back, not made
    await writtenElsewhere(t, 'task', id, { do_date: '2026-10-09' });
    await undo.undo(t.ctx);
    expect(lifecycleOf((await stored(copyOf(id)))!)).toBe('live');
  });

  it('[DATA-60] [CMD-17] a redo takes a completion back whole or not at all: with the series changed since the undo, its copy stays away', async () => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete(id) });
    await undo.undo(t.ctx);
    await writtenElsewhere(t, 'task', id, { do_date: '2026-10-09' }); // edited elsewhere after the undo
    await undo.redo(t.ctx);
    expect(lifecycleOf((await stored(copyOf(id)))!)).toBe('gone');
    expect((await stored(id))!.do_date).toBe('2026-10-09');
  });

  it('[DATA-57] D-03: completing an occurrence whose copy an undo removed brings the copy back whole, with its rows and none other', async () => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    const undo = new UndoStack();
    undo.push({ label: 'Complete', set: await complete(id) });
    await undo.undo(t.ctx);
    await writtenElsewhere(t, 'task_tag', taskTagId(t.ctx, copyOf(id), 'stray'), { task_id: copyOf(id), tag: 'stray' }); // tagged on another device meanwhile (review F1)
    await complete(id); // the same occurrence again: the task went back with the undo
    const copy = (await stored(copyOf(id)))!;
    expect(copy).toMatchObject({
      status: 'done',
      isDeleted: 0,
      deleted_at: null,
      purged_at: null,
      creation_undone: null,
    });
    expect(copy.created_at).toBe(copy.completed_at); // created again, by this step
    expect(await tagsOf(copyOf(id))).toEqual(['home']);
  });

  it('[DATA-57] E-18, D132: completing that date again rewrites a live copy: its contents and completion the new ones, its place and creation kept', async () => {
    const home = await t.task({ title: 'Home' });
    const id = await daily({ title: 'Water plants', parentId: home, tags: ['home'] });
    await complete(id);
    const first = (await stored(copyOf(id)))!;
    await t.task({ title: 'Later', parentId: home });
    await edit(id, { do_date: FIXTURE_TODAY, title: 'Water the plants', tags: { add: ['garden'], remove: ['home'] } }); // the anchor moved back by hand
    const set = await complete(id);
    expect(set.completions).toEqual([todayCompleted(id)]); // [CMD-61] the occurrence and its copy, which the hold asks
    const copy = (await stored(copyOf(id)))!;
    expect(copy).toMatchObject({
      title: 'Water the plants',
      status: 'done',
      parent_id: home,
      order_key: first.order_key,
      created_at: first.created_at,
    });
    expect(String(copy.completed_at) > String(first.completed_at)).toBe(true);
    expect(await childTitles(t, home)).toEqual(['Water the plants', 'Water the plants', 'Later']);
    expect(await tagsOf(copyOf(id))).toEqual(['garden']); // the tag the occurrence lost is gone from the copy
  });

  it.each([
    ['in the Trash', 'trash'],
    ['deleted forever', 'gone'],
  ] as const)('[DATA-57] a copy %s is left alone, and the series still moves on', async (_, state) => {
    const id = await daily({ title: 'Water plants', tags: ['home'] });
    await complete(id);
    await runOp(t, deleteTasks, { ids: [copyOf(id)] });
    if (state === 'gone') await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: copyOf(id) }));
    const left = await stored(copyOf(id));
    await edit(id, { do_date: FIXTURE_TODAY, title: 'Water the plants' });
    const set = await complete(id);
    expect(set.completions).toEqual([todayCompleted(id)]); // [CMD-61] the occurrence and its copy, which the hold asks
    expect(await stored(copyOf(id))).toEqual(left);
    expect(set.forward.filter((op) => op.table !== 'task' || op.id !== id)).toEqual([]);
  });

  it('[DATA-57] [DATA-15] of two live values of one property (an old import’s), the copy takes the one every reader shows', async () => {
    const schema = await t.schema();
    const id = await daily({ title: 'Water plants', props: { priority: optionId(schema, 'priority', 'P1') } });
    const priority = await propertyIdOf(t, 'priority');
    const p2 = JSON.stringify(optionId(schema, 'priority', 'P2'));
    const lowest = '-'.repeat(22); // below any id the app makes: `-` is base64url's lowest character (a made id can start with one, below '0')
    await writtenElsewhere(t, 'task_prop', lowest, { task_id: id, property_id: priority, value: p2 });
    await complete(id);
    expect((await storedRows(t, 'task_prop', { task_id: copyOf(id) })).map((r) => r.value)).toEqual([p2]);
  });
});

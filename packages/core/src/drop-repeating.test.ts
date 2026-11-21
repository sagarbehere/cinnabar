// [DROP-13] A drop whose rules complete a task that moves forward as a series: its changes go to the done copy (ADR 200 decision 27, D135).
import { parseFilter, type Filter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { UndoStack } from './commands/undo';
import { doneCopyId } from './ids';
import { deleteTasks, moveToView, updateTask } from './operations/tasks';
import { createView } from './operations/views';
import { liveRowsAheadTx } from './live-tasks';
import {
  addMockProperties,
  createTestCore,
  optionId,
  propertyIdOf,
  repeatStored,
  runOp,
  storedRows,
  type TestCore,
} from './testing';
import { inTx, type CompletionHint } from './tx';
import { fixedFilter, seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore(); // today is FIXTURE_TODAY, Sun 27 Sep 2026
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
});

async function series(
  title: string,
  o: { do_date?: string; parentId?: string; tags?: string[] } = {},
): Promise<string> {
  const id = await t.task({
    title,
    do_date: o.do_date ?? '2026-09-20',
    ...(o.parentId ? { parentId: o.parentId } : {}),
    ...(o.tags ? { tags: o.tags } : {}),
  });
  await repeatStored(t, id, 'FREQ=DAILY');
  return id;
}
async function view(name: string, filter: Filter | string): Promise<string> {
  let parsed = filter;
  if (typeof parsed === 'string') {
    const r = parseFilter(parsed, (await t.schema()).filter);
    if (!r.ok) throw new Error(r.error.message);
    parsed = r.filter;
  }
  let id = '';
  await inTx(
    t.ctx,
    async (tx) => void (id = await createView(tx, t.ctx, await t.schema(), { pinned: true, name, filter: parsed })),
  );
  return id;
}
const drop = (ids: string[], viewId: string, subtasks?: 'all' | 'only-this') =>
  inTx(
    t.ctx,
    async (tx) =>
      void (await moveToView(tx, t.ctx, await t.schema(), { ids, viewId, ...(subtasks ? { subtasks } : {}) })),
  );
const stored = async (id: string): Promise<Row | undefined> => (await storedRows(t, 'task', { id }))[0];
const tagsOf = async (taskId: string) =>
  (await storedRows(t, 'task_tag', { task_id: taskId }))
    .filter((r) => r.isDeleted !== 1)
    .map((r) => r.tag)
    .sort();
const copyOf = (id: string, of: string | null = null) => doneCopyId(t.ctx, id, '2026-09-20', of);

describe('a drop that completes a recurring task', () => {
  it('[DROP-13] the series only moves forward; the dates, tags, values and yes/no values its rules set go to the copy', async () => {
    const id = await series('Water plants', { tags: ['garden'] });
    const target = await view('Done at home', `done & do = today & #home & !#garden & priority = P1 & someday`);
    const before = (await stored(id))!;
    const set = await drop([id], target);
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: FIXTURE_TODAY, skipped: 6 }),
    ]);
    const live = (await stored(id))!;
    expect(live).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY, someday: before.someday, repeat_done: 7 });
    expect(await tagsOf(id)).toEqual(['garden']);
    expect(await storedRows(t, 'task_prop', { task_id: id })).toEqual([]);
    expect(await stored(copyOf(id))).toMatchObject({
      status: 'done',
      do_date: FIXTURE_TODAY,
      someday: 1,
      repeat_date: '2026-09-20',
    });
    expect(await tagsOf(copyOf(id))).toEqual(['home']);
    const priority = await propertyIdOf(t, 'priority');
    expect((await storedRows(t, 'task_prop', { task_id: copyOf(id) })).map((r) => [r.property_id, r.value])).toEqual([
      [priority, JSON.stringify(optionId(await t.schema(), 'priority', 'P1'))],
    ]);
  });

  it('[DROP-13] a rule’s move puts the copy under the rule’s parent, last; the series stays where it is', async () => {
    const home = await t.task({ title: 'Home' });
    await t.task({ title: 'Earlier', parentId: home });
    const id = await series('Water plants');
    const target = await view('Done at Home', { all: [fixedFilter('done'), { under: home }] });
    await drop([id], target);
    expect(await stored(id)).toMatchObject({ parent_id: null, status: 'open' });
    expect(await stored(copyOf(id))).toMatchObject({ parent_id: home, status: 'done' });
    const children = (await storedRows(t, 'task'))
      .filter((r) => r.parent_id === home)
      .sort((a, b) => String(a.order_key).localeCompare(String(b.order_key)));
    expect(children.map((r) => r.title)).toEqual(['Earlier', 'Water plants']);
  });

  it('[DROP-13] [DATA-56] a subtask dropped with its recurring parent: copied, its rules’ changes on its copy, the subtask itself only reset', async () => {
    const parent = await series('Weekly review');
    const step = await t.task({ title: 'Inbox zero', parentId: parent });
    const target = await view('Done at home', 'done & #home');
    const set = await drop([step, parent], target);
    expect(set.completions).toEqual([
      { id: step, outcome: 'copied' },
      expect.objectContaining({ id: parent, outcome: 'advanced', next: FIXTURE_TODAY, skipped: 6 }),
    ]);
    expect(await tagsOf(step)).toEqual([]);
    expect(await tagsOf(copyOf(parent, step))).toEqual(['home']);
    expect(await tagsOf(copyOf(parent))).toEqual(['home']);
    expect(await stored(copyOf(parent, step))).toMatchObject({ parent_id: copyOf(parent), status: 'done' });
  });

  it('[DROP-13] a plain task in the same drop is changed as before', async () => {
    const id = await series('Water plants');
    const plain = await t.task({ title: 'Plain' });
    const target = await view('Done at home', 'done & #home');
    await drop([id, plain], target);
    expect(await stored(plain)).toMatchObject({ status: 'done' });
    expect(await tagsOf(plain)).toEqual(['home']);
  });

  it('[DROP-13] [DROP-10] undo puts the series back and removes the copy with what the rules gave it, in one step', async () => {
    const id = await series('Water plants');
    const target = await view('Done at home', 'done & #home');
    const undo = new UndoStack();
    undo.push({ label: 'Drop', set: await drop([id], target) });
    await undo.undo(t.ctx);
    expect(await stored(id)).toMatchObject({ status: 'open', do_date: '2026-09-20', repeat_done: 0 });
    expect(await tagsOf(copyOf(id))).toEqual([]);
    expect((await stored(copyOf(id)))!.creation_undone).toBe(1);
  });

  it('[DROP-13] [TREE-11] with all its subtasks: a plain task dropped, its recurring open child moving forward, and a dropped task under that one copied', async () => {
    const plainParent = await t.task({ title: 'Garden' });
    const r = await series('Water plants', { parentId: plainParent });
    const x = await t.task({ title: 'Check the soil', parentId: r });
    const target = await view('Done at home', 'done & #home');
    const set = await drop([plainParent, x], target, 'all');
    expect(set.completions).toEqual(
      expect.arrayContaining([
        { id: plainParent, outcome: 'done' },
        { id: x, outcome: 'copied' },
        expect.objectContaining({ id: r, outcome: 'advanced', next: FIXTURE_TODAY, skipped: 6 }),
      ]),
    );
    expect(await tagsOf(plainParent)).toEqual(['home']);
    expect(await tagsOf(x)).toEqual([]);
    expect(await tagsOf(copyOf(r, x))).toEqual(['home']);
    expect(await stored(r)).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY });
  });

  it('[DROP-13] [DATA-57] over a copy in the Trash: the series moves forward, the copy is left alone', async () => {
    const id = await series('Water plants');
    await drop([id], await view('Logbook too', 'done'));
    await runOp(t, deleteTasks, { ids: [copyOf(id)] });
    const left = await stored(copyOf(id));
    await runOp(t, updateTask, { id, patch: { do_date: '2026-09-20' } }); // the same occurrence again
    const set = await drop([id], await view('Done at home', 'done & #home'));
    expect(set.completions).toEqual([
      expect.objectContaining({ id, outcome: 'advanced', next: FIXTURE_TODAY, skipped: 6 }),
    ]);
    expect(await stored(copyOf(id))).toEqual(left);
    expect(await tagsOf(copyOf(id))).toEqual([]);
  });

  it('[DROP-13] D132: a rule’s move of a live copy (that date completed again) moves it, keeping its creation', async () => {
    const home = await t.task({ title: 'Home' });
    const id = await series('Water plants');
    await drop([id], await view('Logbook too', 'done'));
    const first = (await stored(copyOf(id)))!;
    await runOp(t, updateTask, { id, patch: { do_date: '2026-09-20' } }); // the same occurrence again
    await drop([id], await view('Done at Home', { all: [fixedFilter('done'), { under: home }] }));
    expect(await stored(copyOf(id))).toMatchObject({
      parent_id: home,
      created_at: first.created_at,
      created_by: first.created_by,
      status: 'done',
    });
  });

  it('[DROP-13] D135: a completion planned otherwise than the step’s end finds it is refused, naming the task', async () => {
    const id = await series('Water plants');
    const plain = await t.task({ title: 'Plain' });
    const planned = (ids: string[], hint: CompletionHint) =>
      inTx(t.ctx, async (tx) => {
        await liveRowsAheadTx(tx, t.ctx, ids);
        for (const i of ids) tx.complete(i, hint);
      });
    await expect(planned([id], { plain: true })).rejects.toThrow(
      'Couldn’t complete “Water plants”: this step planned it differently.',
    );
    await expect(planned([plain], { copy: { task: {}, tags: { add: [], remove: [] }, props: [] } })).rejects.toThrow(
      'Couldn’t complete “Plain”: this step planned it differently.',
    );
    expect(await stored(id)).toMatchObject({ status: 'open', do_date: '2026-09-20' });
  });
});

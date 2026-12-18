// Domain operations on tasks, with no command and no UI (ADR 077): what the agent's tools (Phase 8)
// and the app's commands both call.
import { parseFilter } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage';
import { propertyByKey, getTask } from '../query';
import { beforeEach, describe, expect, it } from 'vitest';
import { inTx, type ChangeSet } from '../tx';
import {
  addMockProperties,
  childTitles,
  countQueries,
  createTestCore,
  liveTasks,
  MANY_WRITES_MS,
  optionId,
  OTHER_DEVICE,
  readTask,
  storedRows,
  type TestCore,
  runOp,
  writtenElsewhere,
} from '../testing';
import { addTagTx, removeTagTx } from '../task-tags';
import { MAX_DEPTH, TOO_DEEP } from '../tree';
import { setInherited } from './settings';
import { renameTag } from './tags';
import { asChanged } from '../changed';
import { taskTagId, builtinViewId } from '../ids';
import { seedNewAccount } from '../views';
import { changeOption, changeTags, setPropertyValue, type ListChange } from './task-lists';
import {
  completeTasks,
  createTask,
  deleteTasks,
  dropTasks,
  editTaskInRow,
  indentTasks,
  moveTasks,
  moveToView,
  outdentTasks,
  reopenTasks,
  updateTask,
  updateTasks,
  type Completed,
  type CreateTask,
  type CreatedTask,
  type SubtaskChoice,
  type TaskUpdate,
} from './tasks';
import { createProperty, renamePropertyKey, updateProperty } from './properties';
import { maintenance } from '../maintenance';
import { createView, pinTaskAsView } from './views';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { inheritedLists, ownValues } from '../own-values';
import { previewRowEdit, type RowEdit } from '../row-edit';
import { recurrenceText } from '../recurrence';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

/**
 * A property with the same key as `of`, written on another device with a lower id: it takes the key, hiding `of`
 * until the repair ([DATA-39]). `values` is its stored row.
 */
async function twinBelow(of: string, values: Row & { key: string }): Promise<void> {
  let n = 0;
  let id = t.storage.idFromString(`${values.key} 0`);
  while (id >= of) id = t.storage.idFromString(`${values.key} ${++n}`);
  await writtenElsewhere(t, 'property_def', id, values);
}
/** A twin of a multi-select Tagset, with no options of its own. */
const TAGSET_TWIN = {
  key: 'tagset',
  name: 'Tagset',
  type: 'multi_select',
  options: '[]',
  order_key: 'a1',
  isDeleted: 0,
};

const create = async (input: CreateTask) => {
  const s = await t.schema();
  let made: CreatedTask | undefined;
  await inTx(t.ctx, async (tx) => void (made = await createTask(tx, t.ctx, s, input)));
  return made as CreatedTask;
};
/** A view no task can be added to: it filters on title text ([DROP-07]). */
const byTitle = async () => {
  const r = parseFilter('open & title contains "bank"', { properties: [] });
  if (!r.ok) throw new Error(r.error.message);
  const s = await t.schema();
  let id = '';
  await inTx(
    t.ctx,
    async (tx) =>
      void (id = await createView(tx, t.ctx, s, { pinned: true, name: 'Mentions the bank', filter: r.filter })),
  );
  return id;
};
const ownInbox = async (id: string) => (await readTask(t, id)).inbox__own;

describe('createTask (ADR 077)', () => {
  it('[VIEW-13] [AGENT-10] a top-level task outside a view goes to the Inbox, unless told inbox: false', async () => {
    const plain = await create({ title: 'Call mum' });
    expect(await ownInbox(plain.id)).toBe(true);
    expect(plain.inboxInstead).toBe(false);
    expect(await ownInbox((await create({ title: 'Filed', inbox: false })).id)).toBe(false);
  });

  it('[VIEW-13] [AGENT-10] a subtask inherits from its parent: no own Inbox', async () => {
    const parent = await create({ title: 'Plan trip' });
    const child = await create({ title: 'Book flights', parentId: parent.id });
    expect(await ownInbox(child.id)).toBeNull();
    expect((await readTask(t, child.id)).inbox).toBe(true);
  });

  it('[CMD-10] in a view that can take tasks, its add rules fill the task in', async () => {
    const made = await create({ title: 'Today’s', viewId: builtinViewId(t.ctx, 'today') });
    expect(await readTask(t, made.id)).toMatchObject({ do_date: FIXTURE_TODAY });
    expect(made.changes).toContainEqual({ field: 'do_date', action: 'set', value: FIXTURE_TODAY });
  });

  it('[CMD-20] in a view that can’t hold tasks, a top-level task goes to the Inbox and says so; a subtask just keeps its parent', async () => {
    const view = await byTitle();
    const top = await create({ title: 'Call the plumber', viewId: view });
    expect([await ownInbox(top.id), top.inboxInstead]).toEqual([true, true]);
    const sub = await create({ title: 'Find a number', parentId: top.id, viewId: view });
    expect([(await readTask(t, sub.id)).parent_id, sub.inboxInstead]).toEqual([top.id, false]);
  });

  it('[CMD-22] [CMD-20] a top-level task created below another in such a view goes to the Inbox too (N used to skip it)', async () => {
    const view = await byTitle();
    const first = await create({ title: 'First' });
    const below = await create({
      title: 'Below',
      parentId: null,
      position: { after: first.id },
      keepParent: true,
      viewId: view,
    });
    expect([await ownInbox(below.id), below.inboxInstead]).toEqual([true, true]);
  });

  it('[CMD-19] a subtask created in a view gets its rules but keeps its parent', async () => {
    const parent = await create({ title: 'Parent' });
    const child = await create({
      title: 'Child',
      parentId: parent.id,
      position: 'first',
      viewId: builtinViewId(t.ctx, 'today'),
    });
    expect(await readTask(t, child.id)).toMatchObject({ parent_id: parent.id, do_date: FIXTURE_TODAY });
  });
});

describe('completeTasks and reopenTasks (ADR 077, Q34)', () => {
  const complete = async (ids: string[], subtasks?: SubtaskChoice) => {
    const s = await t.schema();
    let done: Completed | undefined;
    await inTx(t.ctx, async (tx) => void (done = await completeTasks(tx, t.ctx, s, { ids, subtasks })));
    return done as Completed;
  };
  const status = async (id: string) => (await readTask(t, id)).status;
  const trip = async () => {
    const parent = await t.task({ title: 'Plan trip' });
    const kids = [
      await t.task({ title: 'Book flights', parentId: parent }),
      await t.task({ title: 'Pack', parentId: parent }),
    ];
    return { parent, kids };
  };

  it('[TREE-11] [AGENT-11] with open subtasks and no choice, nothing is written and the subtasks are named', async () => {
    const { parent, kids } = await trip();
    expect(await complete([parent])).toEqual({
      needsChoice: {
        tasks: [{ id: parent, title: 'Plan trip', kind: 'task' }],
        openSubtasks: expect.arrayContaining(kids),
      },
    });
    expect([await status(parent), ...(await Promise.all(kids.map(status)))]).toEqual(['open', 'open', 'open']);
  });

  it('[TREE-11] [AGENT-11] "all" completes the open subtasks too; "only-this" only the task', async () => {
    const a = await trip();
    expect(await complete([a.parent], 'all')).toEqual({
      completed: [a.parent],
      subtasks: expect.arrayContaining(a.kids),
    }); // every id it completed (ADR 129)
    const again = (await complete([a.parent], 'all')) as { subtasks: string[] };
    expect(again.subtasks).toEqual([]); // done now: nothing more
    expect(await Promise.all(a.kids.map(status))).toEqual(['done', 'done']);
    const b = await trip();
    expect(await complete([b.parent], 'only-this')).toEqual({ completed: [b.parent], subtasks: [] });
    expect([await status(b.parent), ...(await Promise.all(b.kids.map(status)))]).toEqual(['done', 'open', 'open']);
  });

  it('[AGENT-11] [TREE-12] a task without open subtasks completes with no choice, and never its parent', async () => {
    const { parent, kids } = await trip();
    expect(await complete(kids)).toEqual({ completed: kids, subtasks: [] }); // both selected: nothing below them is left open
    expect(await status(parent)).toBe('open');
  });

  it('[CMD-26] done tasks among the ids are left alone', async () => {
    const done = await t.task({ title: 'Already', status: 'done' });
    const before = (await readTask(t, done)).completed_at;
    const open = await t.task({ title: 'Open' });
    expect(await complete([done, open])).toEqual({ completed: [open], subtasks: [] });
    expect((await readTask(t, done)).completed_at).toBe(before);
  });

  it('[TREE-11] reopening never asks', async () => {
    const { parent } = await trip();
    await complete([parent], 'all');
    await inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [parent] })));
    expect(await status(parent)).toBe('open');
  });
});

describe('moveTasks, moveToView and deleteTasks (ADR 077 unit c)', () => {
  const titled = async (title: string, parentId?: string) => t.task({ title, ...(parentId ? { parentId } : {}) });

  it('[TREE-02] [TREE-04] a task moves under its new parent, at the position given (last when not)', async () => {
    const home = await titled('Home');
    await titled('Existing', home);
    const [a, b] = [await titled('A'), await titled('B')];
    await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [a], parent: home, position: 'first' }));
    await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [b], parent: home }));
    expect(await childTitles(t, home)).toEqual(['A', 'Existing', 'B']);
  });

  it('[TREE-03] a task can’t move into its own subtree', async () => {
    const parent = await titled('Parent');
    const child = await titled('Child', parent);
    await expect(inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [parent], parent: child }))).rejects.toThrow(
      'own subtree',
    );
  });

  it('[TREE-11] [DROP-01] moving a task with open subtasks to the Logbook asks first: no choice writes nothing; "all" completes the branch, "only-this" the task (ADR 131)', async () => {
    const parent = await titled('Plan trip');
    const kids = [await titled('Book flights', parent), await titled('Pack', parent)];
    const logbook = builtinViewId(t.ctx, 'logbook');
    const status = async (id: string) => (await readTask(t, id)).status;
    expect(await runOp(t, moveToView, { ids: [parent], viewId: logbook })).toEqual({
      needsChoice: {
        tasks: [{ id: parent, title: 'Plan trip', kind: 'task' }],
        openSubtasks: expect.arrayContaining(kids),
      },
    });
    expect([await status(parent), ...(await Promise.all(kids.map(status)))]).toEqual(['open', 'open', 'open']);
    await runOp(t, moveToView, { ids: [parent], viewId: logbook, subtasks: 'only-this' });
    expect([await status(parent), ...(await Promise.all(kids.map(status)))]).toEqual(['done', 'open', 'open']);
    const other = await titled('Move house');
    const below = await titled('Hire a van', other);
    await runOp(t, moveToView, { ids: [other], viewId: logbook, subtasks: 'all' });
    expect([await status(other), await status(below)]).toEqual(['done', 'done']);
    // Several dropped tasks ask once; a dropped subtask is no subtask to ask about (review F1 of a333215).
    const a = await titled('Garden');
    const [weed, mow] = [await titled('Weed', a), await titled('Mow', a)];
    const b = await titled('Garage');
    const sweep = await titled('Sweep', b);
    expect(await runOp(t, moveToView, { ids: [a, b, mow], viewId: logbook })).toEqual({
      needsChoice: {
        tasks: expect.arrayContaining([
          { id: a, title: 'Garden', kind: 'task' },
          { id: b, title: 'Garage', kind: 'task' },
        ]),
        openSubtasks: expect.arrayContaining([weed, sweep]),
      },
    });
    expect(
      (
        (await runOp(t, moveToView, { ids: [a, b, mow], viewId: logbook })) as {
          needsChoice: { openSubtasks: string[] };
        }
      ).needsChoice.openSubtasks,
    ).not.toContain(mow);
    const alone = await titled('Water plants'); // no open subtasks: no choice needed
    expect(await runOp(t, moveToView, { ids: [alone], viewId: logbook })).toMatchObject({ viewName: 'Logbook' });
    expect(await status(alone)).toBe('done');
  });

  it('[CMD-11] [DROP-07] moving to a view applies its rules; a view that can’t take tasks is refused before anything is written', async () => {
    const task = await titled('Water plants');
    const s = await t.schema();
    let moved: Awaited<ReturnType<typeof moveToView>> | undefined;
    await inTx(
      t.ctx,
      async (tx) =>
        void (moved = await moveToView(tx, t.ctx, s, { ids: [task], viewId: builtinViewId(t.ctx, 'today') })),
    );
    expect(moved && 'viewName' in moved ? moved.viewName : undefined).toBe('Today');
    expect(await readTask(t, task)).toMatchObject({ do_date: FIXTURE_TODAY });
    const view = await byTitle();
    await expect(runOp(t, moveToView, { ids: [task], viewId: view })).rejects.toThrow(
      'Tasks can’t be moved to “Mentions the bank”.',
    );
  });

  it('[CMD-23] [TREE-13] deleting a task with its selected subtask deletes the branch once, and counts the subtasks that went with it', async () => {
    const trip = await titled('Plan trip');
    const flights = await titled('Book flights', trip);
    await titled('Seats', flights);
    const other = await titled('Other');
    const s = await t.schema();
    let gone: Awaited<ReturnType<typeof deleteTasks>> | undefined;
    await inTx(t.ctx, async (tx) => void (gone = await deleteTasks(tx, t.ctx, s, { ids: [flights, trip, other] })));
    expect(gone).toEqual({ deleted: [trip, other], subtasks: 2, repeating: 0 });
    expect(await childTitles(t, null)).toEqual([]);
  });
});

describe('changeTags, changeOption and updateTask (ADR 077 unit d)', () => {
  const tagsOf = async (id: string) => [...(await readTask(t, id)).tags].sort();
  /** The tasks a change set writes to: task rows, and the tag and property rows of a task. */
  const written = (set: ChangeSet) =>
    new Set(set.forward.map((op) => (op.table === 'task' && 'id' in op ? op.id : String(op.values.task_id))));

  it('[CMD-25] a toggle adds the tag where it is missing, or removes it from all when all have it; a task it leaves alone isn’t written', async () => {
    const a = await t.task({ title: 'a', tags: ['home'] });
    const b = await t.task({ title: 'b', tags: ['work'] });
    const first = await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [a, b], toggle: '#home' }));
    expect([await tagsOf(a), await tagsOf(b)]).toEqual([['home'], ['home', 'work']]);
    expect([...written(first)]).toEqual([b]); // docs/architecture.md §4 rule 1
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [a, b], toggle: 'home' }));
    expect([await tagsOf(a), await tagsOf(b)]).toEqual([[], ['work']]);
  });

  it('[CMD-25] [CMD-34] a list change is a delta or a toggle, never both and never a whole list (R-174)', () => {
    // @ts-expect-error a toggle with an add would drop the add
    const both: ListChange = { toggle: 'work', add: ['home'] };
    // @ts-expect-error a whole list undoes another device's change (§4 rule 2)
    const whole: ListChange = { set: ['work'] };
    expect([both, whole]).toHaveLength(2);
  });

  it('[CMD-34] add merges and never removes; remove takes out; both at once are one write', async () => {
    const a = await t.task({ title: 'a', tags: ['work'] });
    const b = await t.task({ title: 'b' });
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [a, b], add: ['work', 'home'] }));
    expect([await tagsOf(a), await tagsOf(b)]).toEqual([
      ['home', 'work'],
      ['home', 'work'],
    ]);
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [a], remove: ['work', 'calls'] }));
    expect(await tagsOf(a)).toEqual(['home']);
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [a, b], add: ['calls'], remove: ['home'] }));
    expect([await tagsOf(a), await tagsOf(b)]).toEqual([['calls'], ['calls', 'work']]);
  });

  it('[CMD-25] a multi-select option: toggle, add and remove across several; any other property is refused', async () => {
    await addMockProperties(t);
    const s = await t.schema();
    const [laptop, phone] = [optionId(s, 'context', 'Laptop'), optionId(s, 'context', 'Phone')];
    const a = await t.task({ title: 'a', props: { context: [phone] } });
    const b = await t.task({ title: 'b' });
    const ctxOf = async (id: string) => [...(((await readTask(t, id)).context as string[] | null) ?? [])].sort();
    const changeContext = (ids: string[], change: ListChange) =>
      inTx(t.ctx, (tx) =>
        changeOption(tx, t.ctx, s, { ids, id: propertyByKey(s, 'context', { flagged: false }).id, ...change }),
      );
    await changeContext([a, b], { toggle: laptop });
    expect([await ctxOf(a), await ctxOf(b)]).toEqual([[laptop, phone].sort(), [laptop]]);
    await changeContext([a, b], { toggle: laptop });
    expect([await ctxOf(a), await ctxOf(b)]).toEqual([[phone], []]);
    await changeContext([b], { add: [phone, laptop] });
    await changeContext([a, b], { remove: [phone] });
    expect([await ctxOf(a), await ctxOf(b)]).toEqual([[], [laptop]]);
    await expect(
      inTx(t.ctx, (tx) =>
        changeOption(tx, t.ctx, s, { ids: [a], id: propertyByKey(s, 'energy', { flagged: false }).id, add: ['x'] }),
      ),
    ).rejects.toThrow('Energy isn’t a multi-select property.');
  });

  it('[AGENT-12] updateTask changes the title, notes, dates, own flags and properties; empty notes are stored as none', async () => {
    await addMockProperties(t);
    const s = await t.schema();
    const id = await t.task({ title: 'a', notes: 'old' });
    const patch: TaskUpdate = {
      title: 'Call mum',
      notes: '',
      do_date: '2026-09-30',
      inbox: false,
      someday: true,
      props: { waiting_on: 'Sam' },
    };
    await inTx(t.ctx, (tx) => updateTask(tx, t.ctx, s, { id, patch }));
    expect(await readTask(t, id)).toMatchObject({
      title: 'Call mum',
      notes: null,
      do_date: '2026-09-30',
      inbox__own: false,
      someday__own: true,
      waiting_on: 'Sam',
    });
    await inTx(t.ctx, (tx) => updateTask(tx, t.ctx, s, { id, patch: { someday: null } })); // [DATA-31] inherits again
    expect((await readTask(t, id)).someday__own).toBeNull();
  });

  it('[AGENT-12] updateTask refuses status, and a field it doesn’t know, before writing anything', async () => {
    const id = await t.task({ title: 'a' });
    const s = await t.schema();
    const bad = (patch: Record<string, unknown>) =>
      inTx(t.ctx, (tx) => updateTask(tx, t.ctx, s, { id, patch: patch as TaskUpdate }));
    await expect(bad({ title: 'b', status: 'done' })).rejects.toThrow(
      'A task’s status changes by completing or reopening it.',
    );
    await expect(bad({ title: 'b', priority: 'P1' })).rejects.toThrow('“priority” isn’t a field');
    expect(await readTask(t, id)).toMatchObject({ title: 'a', status: 'open' });
  });

  it('[AGENT-10] createTask refuses a field it doesn’t know, before writing anything, as updateTask does (ADR 129)', async () => {
    const s = await t.schema();
    const make = (input: Record<string, unknown>) =>
      inTx(t.ctx, async (tx) => void (await createTask(tx, t.ctx, s, input as unknown as CreateTask))); // what the agent sends, unchecked by the type
    await expect(make({ title: 'Pay rent', due: '2026-10-20' })).rejects.toThrow(
      '“due” isn’t a field a new task can have.',
    );
    expect(await liveTasks(t)).toEqual([]);
    await make({ title: 'Pay rent', due_date: '2026-10-20' });
    expect((await liveTasks(t)).map((r) => r.due_date)).toEqual(['2026-10-20']);
  });

  it('[AGENT-10] [AGENT-12] [DATA-46] create and update take a date’s time with it, written through the group writer in the clock’s zone', async () => {
    const s = await t.schema();
    let id = '';
    await inTx(
      t.ctx,
      async (tx) =>
        void ({ id } = await createTask(tx, t.ctx, s, {
          title: 'Pay rent',
          due_date: '2026-10-20',
          due_time: '17:00',
        })),
    );
    expect(await readTask(t, id)).toMatchObject({
      due_date: '2026-10-20',
      due_time: '17:00',
      due_zone: 'UTC',
      due_at: '2026-10-20T17:00:00.000Z',
    });
    await inTx(t.ctx, (tx) =>
      updateTask(tx, t.ctx, s, { id, patch: { deadline: '2026-10-21', deadline_time: '09:00' } }),
    );
    expect(await readTask(t, id)).toMatchObject({
      deadline: '2026-10-21',
      deadline_time: '09:00',
      deadline_at: '2026-10-21T09:00:00.000Z',
    });
  });

  it('[CMD-44] [DATA-46] a time typed in the row editor is written with its date; a date alone keeps it', async () => {
    const a = await t.task({ title: 'Call the bank' });
    await runOp(t, editTaskInRow, {
      id: a,
      edit: asChanged({ values: { tags: [], props: {}, due_date: '2026-10-02', due_time: '17:00' } }),
    });
    expect(await readTask(t, a)).toMatchObject({
      due_date: '2026-10-02',
      due_time: '17:00',
      due_at: '2026-10-02T17:00:00.000Z',
    });
    await runOp(t, editTaskInRow, {
      id: a,
      edit: asChanged({ values: { tags: [], props: {}, due_date: '2026-10-05' } }),
    });
    expect(await readTask(t, a)).toMatchObject({
      due_date: '2026-10-05',
      due_time: '17:00',
      due_at: '2026-10-05T17:00:00.000Z',
    });
  });

  it('[CMD-44] [DATA-47] R-386: what the row editor saves is what its line previewed, every kind of date edit, read back from the task', async () => {
    const s = await t.schema();
    const none = { tags: [], props: {} };
    const edits: { name: string; edit: RowEdit }[] = [
      { name: 'untouched', edit: { values: none } },
      { name: 'a date typed alone', edit: { values: { ...none, due_date: '2026-10-05' } } },
      { name: 'a date and a time typed', edit: { values: { ...none, due_date: '2026-10-06', due_time: '17:00' } } },
      { name: 'the tint removed', edit: { clear: { fields: ['due_date'] } } },
      {
        name: 'the tint removed and a date typed',
        edit: { values: { ...none, due_date: '2026-10-07' }, clear: { fields: ['due_date'] } },
      },
    ];
    for (const { name, edit } of edits) {
      const a = await t.task({ title: `Pay rent (${name})` });
      await runOp(t, editTaskInRow, {
        id: a,
        edit: asChanged({ values: { ...none, due_date: '2026-10-01', due_time: '09:00' } }),
      });
      const before = (await getTask(t.ctx, s, a))!;
      const previewed = previewRowEdit(
        { own: ownValues(before, s), inherited: inheritedLists(before, s) },
        edit,
        s.properties,
      ).values;
      await runOp(t, editTaskInRow, { id: a, edit: asChanged(edit) });
      const after = ownValues((await getTask(t.ctx, s, a))!, s);
      expect([after.due_date, after.due_time], name).toEqual([previewed.due_date, previewed.due_time]);
    }
  });

  it('[CMD-44] [DATA-46] review F1 of 99a015a: a time typed in the row is written in this device’s zone, even when its text is the stored one (D110)', async () => {
    const none = { tags: [], props: {} };
    for (const edit of [
      { values: { ...none, due_date: '2026-10-05', due_time: '09:00' } },
      { values: { ...none, due_date: '2026-10-01', due_time: '09:00' }, clear: { fields: ['due_date'] } },
    ]) {
      const a = await t.task({ title: 'Standup' });
      await writtenElsewhere(t, 'task', a, {
        due_date: '2026-10-01',
        due_time: '09:00',
        due_zone: 'Asia/Kolkata',
        due_at: '2026-10-01T03:30:00.000Z',
      }); // set on a device in Kolkata
      await runOp(t, editTaskInRow, { id: a, edit: asChanged(edit) });
      const date = edit.values.due_date;
      expect(await readTask(t, a), JSON.stringify(edit)).toMatchObject({
        due_date: date,
        due_time: '09:00',
        due_zone: 'UTC',
        due_at: `${date}T09:00:00.000Z`,
      });
    }
  });

  it('[DROP-01] [DATA-46] review F6 of 99a015a: a drop whose rule sets a date keeps the task’s own time; one whose rule clears it clears the group', async () => {
    const s = await t.schema();
    const viewOf = async (name: string, text: string) => {
      const r = parseFilter(text, s.filter);
      if (!r.ok) throw new Error(r.error.message);
      let id = '';
      await inTx(
        t.ctx,
        async (tx) => void (id = await createView(tx, t.ctx, s, { pinned: true, name, filter: r.filter })),
      );
      return id;
    };
    const a = await t.task({ title: 'Pay rent' });
    await runOp(t, editTaskInRow, {
      id: a,
      edit: asChanged({ values: { tags: [], props: {}, due_date: '2026-10-01', due_time: '09:00' } }),
    });
    await runOp(t, moveToView, { ids: [a], viewId: await viewOf('Due on the 5th', 'due = 2026-10-05') });
    expect(await readTask(t, a)).toMatchObject({
      due_date: '2026-10-05',
      due_time: '09:00',
      due_at: '2026-10-05T09:00:00.000Z',
    });
    await runOp(t, moveToView, { ids: [a], viewId: await viewOf('No due', 'no due') });
    expect(await readTask(t, a)).toMatchObject({ due_date: null, due_time: null, due_zone: null, due_at: null });
  });

  it('[AGENT-16] updateTask changes tags and a multi-select by { add, remove }, through the app’s operations; a whole list is refused (ADR 129)', async () => {
    await addMockProperties(t); // `context`, a multi-select
    const s = await t.schema();
    const [home, work] = ['Laptop', 'Phone'].map((label) => optionId(s, 'context', label));
    const id = await t.task({ title: 'Fix the gate', tags: ['errand', 'old'], props: { context: [home] } });
    const update = (patch: Record<string, unknown>) =>
      inTx(t.ctx, (tx) => updateTask(tx, t.ctx, s, { id, patch: patch as TaskUpdate }));
    await update({ tags: { add: ['diy'], remove: ['old'] }, props: { context: { add: [work] } } });
    expect(await readTask(t, id)).toMatchObject({ tags: ['diy', 'errand'], context: [home, work] });
    await expect(update({ tags: ['diy'] })).rejects.toThrow(
      'Change tags with { add, remove }: a whole list would undo a change another device made meanwhile.',
    );
    await expect(update({ title: 'Mend the gate', props: { context: [work] } })).rejects.toThrow(
      'with { add, remove }',
    );
    expect(await readTask(t, id)).toMatchObject({ title: 'Fix the gate', context: [home, work] }); // refused before anything is written
    await update({ tags: null, props: { context: null } }); // a clear: the picker's Clear sends `null` (review F1 of 61f9ba0)
    expect(await readTask(t, id)).toMatchObject({ tags: [], context: null });
  });

  it('[AGENT-16] one update that adds and removes in the same list keeps the add: one write per list, never a remove that undoes it (R-126)', async () => {
    await addMockProperties(t);
    const s = await t.schema();
    const [home, work] = ['Laptop', 'Phone'].map((label) => optionId(s, 'context', label));
    const id = await t.task({ title: 'Fix the gate', tags: ['old'], props: { context: [home] } });
    await inTx(t.ctx, (tx) =>
      updateTask(tx, t.ctx, s, {
        id,
        patch: { tags: { add: ['diy'], remove: ['old'] }, props: { context: { add: [work], remove: [home] } } },
      }),
    );
    expect(await readTask(t, id)).toMatchObject({ tags: ['diy'], context: [work] });
    // A tag stored in a form this version wouldn't write (another version's, by sync) is cleared too, as stored.
    await writtenElsewhere(t, 'task_tag', taskTagId(t.ctx, id, 'Old Tag'), {
      task_id: id,
      tag: 'Old Tag',
      isDeleted: 0,
    });
    await inTx(t.ctx, (tx) => updateTask(tx, t.ctx, s, { id, patch: { tags: null } }));
    expect(await readTask(t, id)).toMatchObject({ tags: [] });
    // An item both added and removed in one call is removed, as the two in turn always did.
    await inTx(t.ctx, (tx) =>
      updateTask(tx, t.ctx, s, { id, patch: { props: { context: { add: [home], remove: [home] } } } }),
    );
    expect(await readTask(t, id)).toMatchObject({ context: [work] });
  });
});

describe('a value is set on the property picked, by its id (R-127, ADR 125 decision 5)', () => {
  it('[PROP-06] a key renamed after the pick: the value lands on that property, under its new key', async () => {
    const zone = await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    const a = await t.task({ title: 'Survey' });
    await runOp(t, renamePropertyKey, { id: zone, key: 'region' }); // between the pick and the write
    await runOp(t, setPropertyValue, { ids: [a], id: zone, value: 'north' });
    expect(await readTask(t, a)).toMatchObject({ region: 'north' });
  });

  it('[DATA-39] a property hidden by a twin key with a lower id since the pick: the value is set on it, not the twin, and shows after the repair (Q69)', async () => {
    const picked = await runOp(t, createProperty, { key: 'zone', name: 'Zone', type: 'text' });
    const tags = await runOp(t, createProperty, {
      key: 'tagset',
      name: 'Tagset',
      type: 'multi_select',
      options: [{ label: 'North' }],
    });
    const a = await t.task({ title: 'Survey' });
    await twinBelow(picked, { key: 'zone', name: 'Zone', type: 'text', order_key: 'a0', isDeleted: 0 });
    await twinBelow(tags, TAGSET_TWIN);
    const north = (await t.schema()).hidden.find((p) => p.id === tags)!.options[0]!.id;
    await runOp(t, setPropertyValue, { ids: [a], id: picked, value: 'north' });
    await runOp(t, changeOption, { ids: [a], id: tags, toggle: north });
    expect(await readTask(t, a)).toMatchObject({ zone: null, tagset: null }); // the twins, which show as `zone` and `tagset`, got nothing
    await maintenance(t.ctx);
    expect(await readTask(t, a)).toMatchObject({ zone_2: 'north', tagset_2: [north] });
  });

  it('[CMD-25] [AGENT-16] a multi-select by id: a whole list is refused, null clears it, a delta changes it', async () => {
    await addMockProperties(t);
    const s = await t.schema();
    const context = propertyByKey(s, 'context', { flagged: false }).id;
    const [laptop, phone] = [optionId(s, 'context', 'Laptop'), optionId(s, 'context', 'Phone')];
    const a = await t.task({ title: 'a', props: { context: [laptop] } });
    await expect(runOp(t, setPropertyValue, { ids: [a], id: context, value: [phone] })).rejects.toThrow(
      'a whole list would undo a change another device made meanwhile',
    );
    await runOp(t, setPropertyValue, { ids: [a], id: context, value: { add: [phone] } });
    expect((await readTask(t, a)).context).toEqual([laptop, phone]);
    await runOp(t, setPropertyValue, { ids: [a], id: context, value: null });
    expect((await readTask(t, a)).context).toBeNull();
  });

  it("[DATA-39] [AGENT-04] a hidden twin's option on a task that is gone: refused, nothing written (R-321; review F2 of d8f2de5)", async () => {
    const tags = await runOp(t, createProperty, {
      key: 'tagset',
      name: 'Tagset',
      type: 'multi_select',
      options: [{ label: 'North' }],
    });
    await twinBelow(tags, TAGSET_TWIN);
    const north = (await t.schema()).hidden.find((p) => p.id === tags)!.options[0]!.id;
    const [live, gone] = [await t.task({ title: 'Live' }), await t.task({ title: 'Gone' })];
    await runOp(t, deleteTasks, { ids: [gone] });
    await expect(runOp(t, changeOption, { ids: [live, gone], id: tags, toggle: north })).rejects.toThrow(
      'That task doesn’t exist.',
    );
    expect(await storedRows(t, 'task_option', { property_id: tags })).toEqual([]);
    await runOp(t, changeOption, { ids: [live], id: tags, toggle: north });
    expect((await storedRows(t, 'task_option', { property_id: tags })).map((r) => r.task_id)).toEqual([live]);
  });
});

describe('a row edit (R-128)', () => {
  it('[CMD-44] a typed value for a key no property has (renamed while the row was open) is left out; the rest is saved', async () => {
    const a = await t.task({ title: 'Survey' });
    await runOp(t, editTaskInRow, {
      id: a,
      edit: asChanged({ title: 'Survey the north', values: { tags: [], props: { zone: 'north' } } }),
    });
    expect(await readTask(t, a)).toMatchObject({ title: 'Survey the north' });
  });
});

describe('a selection that holds a task and one of its subtasks (R-317)', () => {
  const titled = async (title: string, parentId?: string) => t.task({ title, ...(parentId ? { parentId } : {}) });
  const statuses = async (...ids: string[]) => Promise.all(ids.map(async (id) => (await readTask(t, id)).status));
  /** A parent, a subtask selected with it, another open subtask not selected, and an open task below the selected one. */
  const branch = async () => {
    const parent = await titled('Plan trip');
    const chosen = await titled('Book flights', parent);
    const other = await titled('Pack', parent);
    const below = await titled('Compare fares', chosen);
    return { parent, chosen, other, below };
  };

  it('[TREE-11] Complete all completes each once, whichever order they were selected in', async () => {
    for (const order of ['parent first', 'subtask first'] as const) {
      const { parent, chosen, other, below } = await branch();
      const ids = order === 'parent first' ? [parent, chosen] : [chosen, parent];
      expect(await runOp(t, completeTasks, { ids })).toMatchObject({
        needsChoice: { openSubtasks: expect.arrayContaining([other, below]) },
      });
      expect(await runOp(t, completeTasks, { ids, subtasks: 'all' })).toEqual({
        completed: expect.arrayContaining(ids),
        subtasks: expect.arrayContaining([other, below]),
      });
      expect(await statuses(parent, chosen, other, below)).toEqual(['done', 'done', 'done', 'done']);
    }
  });

  it('[TREE-11] [DROP-11] Move to… the Logbook with all completes each once', async () => {
    const { parent, chosen, other, below } = await branch();
    await runOp(t, moveToView, { ids: [chosen, parent], viewId: builtinViewId(t.ctx, 'logbook'), subtasks: 'all' });
    expect(await statuses(parent, chosen, other, below)).toEqual(['done', 'done', 'done', 'done']);
  });

  it("[DROP-11] D94: dropped on a task's view, a dropped subtask keeps its place under its dropped parent", async () => {
    const { parent, chosen } = await branch();
    const home = await titled('Home');
    const viewId = await runOp(t, pinTaskAsView, { taskId: home, groupId: null });
    await runOp(t, moveToView, { ids: [chosen, parent], viewId });
    expect((await readTask(t, parent)).parent_id).toBe(home);
    expect((await readTask(t, chosen)).parent_id).toBe(parent);
  });

  it('[TREE-13] Delete takes its tops from the stored rows: a task moved under another selected one since the schema was read, and a loop, are deleted once', async () => {
    const a = await titled('Garden');
    const b = await titled('Garage');
    const schema = await t.schema(); // read before another device moves b under a
    await writtenElsewhere(t, 'task', b, { parent_id: a });
    await inTx(t.ctx, async (tx) => void (await deleteTasks(tx, t.ctx, schema, { ids: [a, b] })));
    const row = async (id: string) => (await storedRows(t, 'task', { id }))[0] as Record<string, unknown>;
    expect([(await row(a)).isDeleted, (await row(b)).isDeleted]).toEqual([1, 1]);

    const c = await titled('Shed');
    const d = await titled('Tools', c);
    await writtenElsewhere(t, 'task', c, { parent_id: d }); // a loop not yet repaired ([TREE-08])
    expect(await runOp(t, deleteTasks, { ids: [c, d] })).toMatchObject({ subtasks: 1 });
    expect([(await row(c)).isDeleted, (await row(d)).isDeleted]).toEqual([1, 1]);

    // A task below that loop, selected with a task in it, in either order (review F1 of d6abfbe): both are tops to
    // movingBlock, and their branches overlap.
    for (const order of ['loop first', 'below first'] as const) {
      const e = await titled('Bench');
      const f = await titled('Vice', e);
      const below = await titled('Clamp', f);
      await writtenElsewhere(t, 'task', e, { parent_id: f });
      await runOp(t, deleteTasks, { ids: order === 'loop first' ? [e, below] : [below, e] });
      expect([(await row(e)).isDeleted, (await row(f)).isDeleted, (await row(below)).isDeleted]).toEqual([1, 1, 1]);
    }
  });

  it('[TREE-13] Delete refuses a task that is no longer live, writing nothing', async () => {
    const a = await titled('Garden');
    const gone = await titled('Garage');
    await runOp(t, deleteTasks, { ids: [gone] });
    await expect(runOp(t, deleteTasks, { ids: [a, gone] })).rejects.toThrow('That task doesn’t exist.');
    expect((await readTask(t, a)).status).toBe('open');
  });
});

describe('B-85: completing, reopening and tagging a selection read it together, not a query per task (ADR 186)', () => {
  /** The queries `op` makes on `n` selected tasks, each with an open subtask. */
  async function queriesFor(n: number, op: (t: TestCore, ids: string[]) => Promise<unknown>) {
    const t = createTestCore();
    const ids: string[] = [];
    for (let i = 0; i < n; i++) {
      const id = await t.task({ title: `Step ${i}` });
      await t.task({ title: `Sub ${i}`, parentId: id });
      ids.push(id);
    }
    return countQueries(t, () => op(t, ids));
  }
  const cases: [string, (t: TestCore, ids: string[]) => Promise<unknown>][] = [
    ['[TREE-11] Complete, asking', (t, ids) => runOp(t, completeTasks, { ids })],
    ['[TREE-11] Complete all', (t, ids) => runOp(t, completeTasks, { ids, subtasks: 'all' })],
    [
      '[CMD-25] [CMD-34] Tags, a toggle',
      (t, ids) => inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids, toggle: 'work' })),
    ],
    ['[CMD-34] Tags, added', (t, ids) => inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids, add: ['work', 'home'] }))],
    [
      '[CMD-26] Reopen',
      async (t, ids) => {
        await runOp(t, completeTasks, { ids, subtasks: 'only-this' });
        return inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids })));
      },
    ],
    // [UI-104] review F3 of 5edf8a2: done occurrences of one series reopened read the series once, not once each
    [
      '[UI-104] Reopen done occurrences',
      async (t, ids) => {
        const series = await t.task({ title: 'Water plants' });
        // arch-exception(done-copy-by-hand): malformed on purpose: the selection's own tasks (each with a subtask, ordinary ids, one date) marked as copies, so the read counted is the reopening's over the same rows
        await writtenElsewhere(
          t,
          ids.map((id) => ({
            table: 'task' as const,
            id,
            values: { status: 'done', repeat_of: series, repeat_date: FIXTURE_TODAY },
          })),
        );
        return inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids })));
      },
    ],
    // B-96: the flags on every task selected made 28,861 queries; a plain value along with them reads its rows together too
    [
      '[CMD-18] Mark processed',
      async (t, ids) =>
        inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { inbox: false } })),
    ],
    [
      '[PROP-20] Priority on every task',
      async (t, ids) => {
        await addMockProperties(t);
        const s = await t.schema();
        const p = propertyByKey(s, 'priority', { flagged: false });
        return inTx(t.ctx, (tx) => setPropertyValue(tx, t.ctx, s, { ids, id: p.id, value: p.options[0]!.id }));
      },
    ],
    [
      '[CMD-52] [AGENT-12] Someday: as parent, with a value',
      async (t, ids) => {
        await addMockProperties(t); // the same queries however many tasks
        return inTx(t.ctx, async (tx) =>
          updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { someday: null, props: { waiting_on: 'Sam' } } }),
        );
      },
    ],
    // B-98: a multi-select's options, added and then cleared, and tags cleared, on every task: 22,017 queries (58 s) at 10,000
    [
      '[CMD-25] [PROP-20] a multi-select added to, toggled, then cleared',
      async (t, ids) => {
        await addMockProperties(t);
        const s = await t.schema();
        const id = propertyByKey(s, 'context', { flagged: false }).id;
        await inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids, id, add: [optionId(s, 'context', 'Phone')] }));
        await inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids, id, toggle: optionId(s, 'context', 'Laptop') }));
        return inTx(t.ctx, (tx) => setPropertyValue(tx, t.ctx, s, { ids, id, value: null }));
      },
    ],
    // B-99: Move to… a view read each task twice through tasks_v and its row again: 43,015 queries (527 s) at 10,000
    [
      '[DROP-01] [DROP-11] Move to… Someday',
      async (t, ids) => {
        await seedNewAccount(t.ctx);
        return runOp(t, moveToView, { ids, viewId: builtinViewId(t.ctx, 'someday') });
      },
    ],
    [
      '[DROP-01] Move to… Someday, subtasks among them',
      async (t, ids) => {
        await seedNewAccount(t.ctx);
        const subs = (await storedRows(t, 'task')).flatMap((r) =>
          r.parent_id && ids.includes(String(r.parent_id)) ? [String(r.id)] : [],
        );
        return runOp(t, moveToView, { ids: subs, viewId: builtinViewId(t.ctx, 'someday') });
      },
    ],
    // Review F1 of 54ba1b6: the tags and values a view's rules write, a query per tag or value a task before
    [
      '[DROP-01] Move to… Inbox, the tasks tagged (its rules clear the tags)',
      async (t, ids) => {
        await seedNewAccount(t.ctx);
        await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids, add: ['work', 'home'] }));
        return runOp(t, moveToView, { ids, viewId: builtinViewId(t.ctx, 'inbox') });
      },
    ],
    [
      '[DROP-01] Move to… a view of a tag and a multi-select option (its rules add them)',
      async (t, ids) => {
        await seedNewAccount(t.ctx);
        await addMockProperties(t);
        const s = await t.schema();
        const r = parseFilter('#errand & context has_any [Laptop]', s.filter);
        if (!r.ok) throw new Error(r.error.message);
        let viewId = '';
        await inTx(
          t.ctx,
          async (tx) =>
            void (viewId = await createView(tx, t.ctx, s, { pinned: true, name: 'Errands', filter: r.filter })),
        );
        return runOp(t, moveToView, { ids, viewId });
      },
    ],
    // B-103: tasks moved under one parent, each checked, rebased and keyed alone: about 10 queries a task (38 s for 2,000)
    [
      '[TREE-01] [CMD-07] Move to… a task',
      async (t, ids) => {
        const into = await t.task({ title: 'Project' });
        return inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids, parent: into }));
      },
    ],
    [
      '[DROP-01] [VIEW-17] Move to… a task pinned as a view (each task moved under it)',
      async (t, ids) => {
        await seedNewAccount(t.ctx);
        const into = await t.task({ title: 'Project' });
        const schema = await t.schema();
        let viewId = '';
        await inTx(t.ctx, async (tx) => {
          viewId = await pinTaskAsView(tx, t.ctx, schema, { taskId: into, groupId: null });
        });
        return runOp(t, moveToView, { ids, viewId });
      },
    ],
    // B-104: Indent and Outdent one task at a time (8 queries a task: 13 s for 2,000 in the browser, 10,000 never ended); a block to the top level, a walk per task and flag
    [
      '[CMD-08] Indent, with no list (the agent): every task but the first, under it',
      (t, ids) => inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: ids.slice(1) })),
    ],
    [
      '[CMD-08] Indent, as the list draws them',
      (t, ids) =>
        inTx(t.ctx, (tx) =>
          indentTasks(tx, t.ctx, { ids: ids.slice(1), drawn: ids.map((id) => ({ kind: 'task', id, depth: 0 })) }),
        ),
    ],
    [
      '[CMD-08] Outdent, every subtask of one task',
      async (t, ids) => {
        await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: ids.slice(1), parent: ids[0]! }));
        return inTx(t.ctx, (tx) => outdentTasks(tx, t.ctx, { ids: ids.slice(1) }));
      },
    ],
    // ADR 200 decision 36: a copy placed under its parent read that parent's children alone: 1,882 queries for 1,000 at 10,000
    [
      '[DATA-57] [DATA-56] Complete a recurring subtask of each task: a copy under each parent',
      async (t) => {
        const subs = (await storedRows(t, 'task')).flatMap((r) => (r.parent_id ? [String(r.id)] : []));
        const recurrence = recurrenceText('FREQ=DAILY', 'schedule', 'do');
        await writtenElsewhere(
          t,
          subs.map((id) => ({
            table: 'task' as const,
            id,
            values: { do_date: FIXTURE_TODAY, recurrence, repeat_done: 0 },
          })),
        );
        return runOp(t, completeTasks, { ids: subs });
      },
    ],
    [
      '[TREE-15] [DROP-11] a drop on the top level of subtasks of many tasks, their flags kept as their own',
      async (t, ids) => {
        await inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { someday: true } })); // inherited by each subtask
        const subs = (await storedRows(t, 'task')).flatMap((r) =>
          r.parent_id && ids.includes(String(r.parent_id)) ? [String(r.id)] : [],
        );
        return inTx(
          t.ctx,
          async (tx) =>
            void (await dropTasks(tx, t.ctx, { ids: subs, target: ids[0]!, placement: 'after', view: undefined })),
        );
      },
    ],
    [
      '[AGENT-16] tags cleared',
      async (t, ids) => {
        await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids, add: ['work', 'home'] }));
        return inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { tags: null } }));
      },
    ],
  ];
  for (const [name, op] of cases) {
    it(`${name}: 3 tasks or 200, the same queries (D92: 39,395 queries for Complete on every task selected)`, async () => {
      expect(await queriesFor(200, op)).toBe(await queriesFor(3, op)); // within one IN_CHUNK (500)
    });
  }

  it("[CMD-25] [DATA-31] review F2 of 63e44a5: an option added on subtasks that inherit the property's options: 3 or 200, the same queries", async () => {
    const queries = async (n: number) => {
      const t = createTestCore();
      await addMockProperties(t);
      const before = await t.schema();
      await inTx(t.ctx, (tx) =>
        updateProperty(tx, t.ctx, before, {
          id: propertyByKey(before, 'context', { flagged: false }).id,
          edit: { inherited: true },
        }),
      );
      const s = await t.schema();
      const subs: string[] = [];
      for (let i = 0; i < n; i++) {
        const parent = await t.task({
          title: `Step ${i}`,
          props: { context: [optionId(s, 'context', 'Phone'), optionId(s, 'context', 'Laptop')] },
        });
        subs.push(await t.task({ title: `Sub ${i}`, parentId: parent }));
      }
      const id = propertyByKey(s, 'context', { flagged: false }).id;
      return countQueries(t, () =>
        inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids: subs, id, add: [optionId(s, 'context', 'Errand')] })),
      );
    };
    expect(await queries(200)).toBe(await queries(3));
  });

  it(
    '[TREE-02] [TREE-03] review F3 of 2d10899: a block mixing a child of the parent with a task moving in keeps its order; one too deep refuses it all',
    async () => {
      const t = createTestCore();
      const p = await t.task({ title: 'P' });
      await t.task({ title: 'x', parentId: p });
      const y = await t.task({ title: 'y', parentId: p });
      const z = await t.task({ title: 'z' });
      await inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [y, z], parent: p }));
      expect(await childTitles(t, p)).toEqual(['x', 'y', 'z']);
      // a later member's branch would pass MAX_DEPTH under `inner` (depth 1): the whole block refused, nothing written
      const inner = await t.task({ title: 'inner', parentId: p });
      const fine = await t.task({ title: 'fine' });
      let deep = await t.task({ title: 'deep' });
      const top = deep;
      for (let i = 0; i < MAX_DEPTH - 1; i++) deep = await t.task({ title: `level ${i}`, parentId: deep });
      await expect(inTx(t.ctx, (tx) => moveTasks(tx, t.ctx, { ids: [fine, top], parent: inner }))).rejects.toThrow(
        TOO_DEEP,
      );
      expect([(await readTask(t, fine)).parent_id, (await readTask(t, top)).parent_id]).toEqual([null, null]);
    },
    MANY_WRITES_MS,
  ); // B-73: a chain written row by row

  it("[DROP-01] [TREE-15] review F1 of 2d10899: tasks a view moves under one parent keep the step's order, whatever values their rules decide", async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'inbox', inherited: false })); // so B's rules decide its Inbox, A's and C's don't
    const trip = await t.task({ title: 'Trip' });
    const ids = [
      await t.task({ title: 'A', inbox: true }),
      await t.task({ title: 'B', inbox: false }),
      await t.task({ title: 'C', inbox: true }),
    ];
    const s = await t.schema();
    const r = parseFilter('under:"Trip" & inbox', s.filter);
    if (!r.ok) throw new Error(r.error.message);
    let viewId = '';
    await inTx(
      t.ctx,
      async (tx) =>
        void (viewId = await createView(tx, t.ctx, s, { pinned: true, name: 'Trip inbox', filter: r.filter })),
    );
    await runOp(t, moveToView, { ids, viewId });
    expect(await childTitles(t, trip)).toEqual(['A', 'B', 'C']);
  });

  it('[DATA-09] B-98: a Clear, a tags clear and a tag added sign only the tasks they change, never one left as it was', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const context = propertyByKey(s, 'context', { flagged: false }).id;
    const [held, bare] = [
      await t.task({ title: 'held', props: { context: [optionId(s, 'context', 'Phone')] }, tags: ['work'] }),
      await t.task({ title: 'bare' }),
    ];
    const signer = async (id: string) => (await storedRows(t, 'task', { id }))[0]?.updated_by;
    await writtenElsewhere(
      t,
      [held, bare].map((id) => ({ table: 'task' as const, id, values: {} })),
    ); // last signed by another device
    await inTx(t.ctx, (tx) => setPropertyValue(tx, t.ctx, s, { ids: [held, bare], id: context, value: null }));
    expect([await signer(held), await signer(bare)], 'step 1').toEqual([t.ctx.device, OTHER_DEVICE]);
    await writtenElsewhere(t, 'task', held, {});
    await inTx(t.ctx, (tx) => updateTasks(tx, t.ctx, s, { ids: [held, bare], patch: { tags: null } }));
    expect([await signer(held), await signer(bare)], 'step 2').toEqual([t.ctx.device, OTHER_DEVICE]);
    await writtenElsewhere(t, 'task', held, {});
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [held], add: ['home'] }));
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, bare, 'home'));
    await writtenElsewhere(t, 'task', bare, {});
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, bare, 'home')); // it has it already
    expect([await signer(held), await signer(bare)], 'step 3').toEqual([t.ctx.device, OTHER_DEVICE]);
    await writtenElsewhere(t, 'task', held, {});
    await inTx(t.ctx, (tx) => removeTagTx(tx, t.ctx, held, 'never')); // a removal's own row is written, and signed (review F3 of 63e44a5)
    expect(await signer(held), 'a removal').toBe(t.ctx.device);
    await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [held], add: ['work'] })); // `held`: work and home
    await writtenElsewhere(t, 'task', held, {});
    await inTx(t.ctx, async (tx) => {
      await renameTag(tx, t.ctx, { from: 'work', to: 'home', merge: true });
    }); // `held` has both: a merge
    expect((await readTask(t, held)).tags, 'merged').toEqual(['home']);
    expect(await signer(held), 'a merge signs (review F1 of 63e44a5)').toBe(t.ctx.device);
  });

  it('[TREE-11] [DATA-07] Complete all writes one completed_at for the whole step, and reopening clears it', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    const sub = await t.task({ title: 'sub', parentId: a });
    const b = await t.task({ title: 'b' });
    await runOp(t, completeTasks, { ids: [a, b], subtasks: 'all' });
    const at = await Promise.all([a, sub, b].map(async (id) => (await readTask(t, id)).completed_at));
    expect(new Set(at).size).toBe(1);
    expect(at[0]).not.toBeNull();
    await inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [a, b] })));
    expect([
      (await readTask(t, a)).completed_at,
      (await readTask(t, b)).status,
      (await readTask(t, sub)).status,
    ]).toEqual([null, 'open', 'done']);
  });

  it('[DROP-11] [TREE-11] review F4 of 6a9b998: a drop on the Logbook with Complete all writes one completed_at for the step', async () => {
    const t = createTestCore();
    await seedNewAccount(t.ctx);
    const [a, b] = [await t.task({ title: 'a' }), await t.task({ title: 'b' })];
    const sub = await t.task({ title: 'sub', parentId: a });
    await runOp(t, moveToView, { ids: [a, b], viewId: builtinViewId(t.ctx, 'logbook'), subtasks: 'all' });
    const at = await Promise.all([a, b, sub].map(async (id) => (await storedRows(t, 'task', { id }))[0]?.completed_at));
    expect([new Set(at).size, at[0] === null]).toEqual([1, false]);
  });

  it('[CMD-26] reopening a task gone is refused, nothing written', async () => {
    const t = createTestCore();
    const a = await t.task({ title: 'a' });
    await runOp(t, completeTasks, { ids: [a] });
    await expect(inTx(t.ctx, async (tx) => void (await reopenTasks(tx, t.ctx, { ids: [a, 'gone'] })))).rejects.toThrow(
      'That task doesn’t exist.',
    );
    expect((await readTask(t, a)).status).toBe('done');
  });
});

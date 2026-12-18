import { describe, expect, it } from 'vitest';
import { agentLabel } from './device';
import type { DrawnRow } from './drawn';
import { queryTasks } from './query';
import { createProperty } from './operations/properties';
import { completeTasks, dropTasks, indentTasks, moveAmongSiblings, moveTasks, outdentTasks } from './operations/tasks';
import { inTx } from './tx';
import { addTagTx, removeTagTx, setTagsTx, tagsOf } from './task-tags';
import {
  completeTaskTx,
  completionQuestion,
  createTaskTx,
  reopenTaskTx,
  moveTaskTx,
  openBelowAll,
  planListDrop,
  setStatusesTx,
  setPropertyTx,
} from './tasks';
import { deleteTaskTx, trashedBranch } from './trash';
import { taskPropId, taskTagId } from './ids';
import {
  addMockProperties,
  childTitles,
  liveTasks,
  optionId,
  readTask,
  renamedKey,
  runOp,
  storedRows,
  testCore,
  writtenElsewhere,
  updateTaskTx,
} from './testing';
import { revert } from './undo-rows';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';

const children = childTitles;
const row = readTask;

describe('task fields', () => {
  it('[DATA-05] requires a non-empty title', async () => {
    const t = await testCore();
    await expect(t.task({ title: '   ' })).rejects.toThrow('A task needs a title.');
    const id = await t.task({ title: '  Buy milk ' });
    expect((await row(t, id)).title).toBe('Buy milk');
    await expect(inTx(t.ctx, (tx) => updateTaskTx(tx, t.ctx, id, { title: '' }))).rejects.toThrow(
      'A task needs a title.',
    );
  });

  it('[DATA-06] status is open or done', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x' });
    expect((await row(t, id)).status).toBe('open');
    const s = await t.schema();
    for (const status of ['paused', 'cancelled'])
      await expect(
        inTx(t.ctx, async (tx) => void (await createTaskTx(tx, t.ctx, s, { title: 'y', status }))),
      ).rejects.toThrow(/open or done/); // a status from outside (an import, R-343: no update writes one)
    await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, id));
    expect((await row(t, id)).status).toBe('done');
  });

  it('[DATA-35] [DATA-07] R-344: a step stamps one time: a task created done has its created_at as its completed_at', async () => {
    const t = await testCore();
    const s = await t.schema();
    let id = '';
    await inTx(
      t.ctx,
      async (tx) => void (id = await createTaskTx(tx, t.ctx, s, { title: 'Done already', status: 'done' })),
    ); // the test clock moves on at each read
    const stored = await row(t, id);
    expect(stored.completed_at).toBe(stored.created_at);
  });

  it('[DATA-07] completed_at is set when leaving open and cleared on reopen', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x' });
    expect((await row(t, id)).completed_at).toBeNull();
    await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, id));
    const done = (await row(t, id)).completed_at as string;
    expect(done).toMatch(/^2026-09-27T09:00:\d\d\.000Z$/);
    await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, id));
    expect((await row(t, id)).completed_at).toBe(done); // done again keeps the original time
    await inTx(t.ctx, (tx) => reopenTaskTx(tx, t.ctx, id));
    expect((await row(t, id)).completed_at).toBeNull();
  });

  it('[DATA-07] setStatusesTx: a task already at the status keeps its completed_at; a task gone is refused before anything is written (review F1 of 3534c54)', async () => {
    const t = await testCore();
    const [done, open] = [await t.task({ title: 'done' }), await t.task({ title: 'open' })];
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [done], 'done'));
    const stamped = (await readTask(t, done)).completed_at;
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [done, open], 'done')); // the clock has moved on
    expect((await readTask(t, done)).completed_at).toBe(stamped);
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [open], 'open')); // already done: reopened; and an open one stays open
    const reopened = await readTask(t, open);
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [open], 'open'));
    expect([reopened.status, reopened.completed_at, (await readTask(t, open)).updated_at]).toEqual([
      'open',
      null,
      reopened.updated_at,
    ]);
    await expect(inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [done, 'gone'], 'open'))).rejects.toThrow(
      'That task doesn’t exist.',
    );
    expect((await readTask(t, done)).status).toBe('done');
  });

  it('[DATA-06] [DATA-07] a stored status that is neither value reads as open, so completing it sets completed_at', async () => {
    const t = await testCore();
    const unset = await t.task({ title: 'unset' });
    const newer = await t.task({ title: 'newer' });
    // As another device or a newer version could leave them, before maintenance() repairs them.
    await writtenElsewhere(t, [
      { table: 'task', id: unset, values: { status: null } },
      { table: 'task', id: newer, values: { status: 'blocked' } },
    ]);
    for (const id of [unset, newer]) {
      await inTx(t.ctx, (tx) => completeTaskTx(tx, t.ctx, id));
      expect(await row(t, id)).toMatchObject({
        status: 'done',
        completed_at: expect.stringMatching(/^2026-09-27T09:00:\d\d\.000Z$/),
      });
    }
  });

  it('[DATA-02] date fields are floating YYYY-MM-DD dates, stored as given', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x', do_date: FIXTURE_TODAY, due_date: '2026-10-01', deadline: '2026-12-31' });
    expect(await row(t, id)).toMatchObject({ do_date: FIXTURE_TODAY, due_date: '2026-10-01', deadline: '2026-12-31' });
    await expect(t.task({ title: 'y', do_date: '2026-09-27T10:00:00Z' })).rejects.toThrow(/YYYY-MM-DD/);
    await expect(t.task({ title: 'y', deadline: '2026-02-30' })).rejects.toThrow(/YYYY-MM-DD/);
  });

  it('[DATA-10] do_time is optional and HH:MM', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x', do_date: FIXTURE_TODAY, do_time: '17:30' });
    expect((await row(t, id)).do_time).toBe('17:30');
    expect((await row(t, await t.task({ title: 'y' }))).do_time).toBeNull();
    await expect(t.task({ title: 'z', do_time: '5pm' })).rejects.toThrow(/HH:MM/);
    await expect(t.task({ title: 'z', do_time: '24:00' })).rejects.toThrow(/HH:MM/);
  });

  it('[DATA-09] every mutation records updated_by; creation records created_by', async () => {
    const mac = await testCore({ device: 'mac-studio' });
    const id = await mac.task({ title: 'x' });
    expect(await row(mac, id)).toMatchObject({ created_by: 'mac-studio', updated_by: 'mac-studio' });
    const agent = { ...mac.ctx, device: agentLabel('Hermes') }; // an agent signs as a device does ([AGENT-06])
    const before = (await row(mac, id)).updated_at;
    await inTx(agent, (tx) => updateTaskTx(tx, agent, id, { do_date: '2026-09-28' }));
    const after = await row(mac, id);
    expect(after).toMatchObject({ created_by: 'mac-studio', updated_by: 'agent:Hermes' });
    expect(after.updated_at > before).toBe(true);
    await inTx(mac.ctx, (tx) => addTagTx(tx, mac.ctx, id, 'work'));
    expect((await row(mac, id)).updated_by).toBe('mac-studio');
  });
});

describe('tags', () => {
  it('[DATA-08] tags are stored lowercase without a leading #', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x', tags: ['#Work', 'Deep-Work'] });
    expect(await tagsOf(t.ctx, id)).toEqual(['deep-work', 'work']);
    expect((await row(t, id)).tags).toEqual(['deep-work', 'work']);
  });

  it('[DATA-24] each tag is its own row, so concurrent edits of different tags merge', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x' });
    await inTx(t.ctx, async (tx) => {
      await addTagTx(tx, t.ctx, id, 'work');
      await addTagTx(tx, t.ctx, id, 'calls');
    });
    const rows = await storedRows(t, 'task_tag', { task_id: id });
    expect(rows.map((r) => r.tag).sort()).toEqual(['calls', 'work']);
  });

  it('[DATA-25] a tag row id is derived from (task, tag); remove and re-add reuse it', async () => {
    const t = await testCore();
    const id = await t.task({ title: 'x', tags: ['work'] });
    const tagRow = taskTagId(t.ctx, id, 'work'); // the formula itself is pinned in ids.test.ts
    await inTx(t.ctx, (tx) => removeTagTx(tx, t.ctx, id, 'work'));
    await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, id, 'WORK'));
    const rows = await storedRows(t, 'task_tag', { task_id: id });
    expect(rows.map((r) => [r.id, r.isDeleted])).toEqual([[tagRow, 0]]);
    await inTx(t.ctx, (tx) => setTagsTx(tx, t.ctx, id, ['calls']));
    expect(await tagsOf(t.ctx, id)).toEqual(['calls']);
  });
});

describe('reading tasks (R-10)', () => {
  it('[DATA-24] [DATA-20] a read task has arrays for tags, multi-select values and their own (`__own`) values', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    const laptop = optionId(s, 'context', 'Laptop');
    const parent = await t.task({ title: 'p', tags: ['work'], props: { context: [laptop] } });
    const child = await t.task({ title: 'c', parentId: parent });
    expect(await row(t, parent)).toMatchObject({ tags: ['work'], context: [laptop], context__own: [laptop] });
    expect(await row(t, child)).toMatchObject({ tags: [], context__own: null });
  });
});

describe('custom properties', () => {
  it('[DATA-11] [DATA-26] keys match [a-z][a-z0-9_]* and are unique', async () => {
    const t = await testCore();
    const add = async (key: string) => {
      const s = await t.schema();
      return inTx(t.ctx, async (tx) => {
        await createProperty(tx, t.ctx, s, { key, name: key, type: 'text' });
      });
    };
    await add('waiting_on');
    for (const bad of ['Waiting', '9lives', 'with-dash', ''])
      await expect(add(bad)).rejects.toThrow(`“${bad}” can’t be a property key.`);
    await expect(add('waiting_on')).rejects.toThrow('A property with key "waiting_on" already exists.');
  });

  it('[DATA-26] keys can’t shadow built-in names or keywords', async () => {
    const t = await testCore();
    const s = await t.schema();
    for (const bad of ['title', 'status', 'do', 'parent', 'tags', 'open', 'under', 'priority__rank']) {
      await expect(
        inTx(t.ctx, async (tx) => void (await createProperty(tx, t.ctx, s, { key: bad, name: bad, type: 'text' }))),
      ).rejects.toThrow(/can’t be a property key/);
    }
  });

  it('[DATA-12] select options are ordered with ids, and values store ids', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    expect(s.properties.find((p) => p.key === 'priority')!.options.map((o) => o.label)).toEqual([
      'P1',
      'P2',
      'P3',
      'P4',
    ]);
    const p2 = optionId(s, 'priority', 'P2');
    const id = await t.task({ title: 'x', props: { priority: p2 } });
    expect((await row(t, id)).priority).toBe(p2);
    await expect(t.task({ title: 'y', props: { priority: 'P2' } })).rejects.toThrow(/one of its options/);
  });

  it('[DATA-20] each value is its own row, so different properties merge independently', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await t.task({ title: 'x', props: { estimate: 60, energy: optionId(s, 'energy', 'high') } });
    expect(await storedRows(t, 'task_prop', { task_id: id })).toHaveLength(2);
    expect(await row(t, id)).toMatchObject({ estimate: 60, energy: optionId(s, 'energy', 'high') });
  });

  it('[DATA-21] a value row id is derived from (task, property); setting it again reuses the row', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await t.task({ title: 'x', props: { estimate: 15 } });
    await inTx(t.ctx, (tx) => setPropertyTx(tx, t.ctx, s, id, 'estimate', 45));
    const estimate = s.properties.find((p) => p.key === 'estimate')!;
    const rows = await storedRows(t, 'task_prop', { task_id: id });
    expect(rows.map((r) => [r.id, r.value])).toEqual([[taskPropId(t.ctx, id, estimate.id), '45']]);
  });

  it('[DATA-22] value rows reference the property id, not its key', async () => {
    const t = await testCore();
    await addMockProperties(t);
    const s = await t.schema();
    const id = await t.task({ title: 'x', props: { estimate: 30 } });
    const estimate = s.properties.find((p) => p.key === 'estimate')!;
    const before = await storedRows(t, 'task_prop', { task_id: id });
    expect(before.map((r) => r.property_id)).toEqual([estimate.id]);
    // Renaming the key leaves the value rows as they were; the value follows automatically.
    await renamedKey(t, s, 'estimate', 'effort');
    expect(await storedRows(t, 'task_prop', { task_id: id })).toEqual(before);
    expect((await row(t, id)).effort).toBe(30);
  });

  it('validates values by property type', async () => {
    const t = await testCore();
    await addMockProperties(t);
    await expect(t.task({ title: 'x', props: { estimate: 1.5 } })).rejects.toThrow(
      /Estimate needs a duration such as 45m or 1h 30m/,
    );
    await expect(t.task({ title: 'x', props: { nope: 1 } })).rejects.toThrow(/no property "nope"/);
  });
});

describe('hierarchy', () => {
  it('[TREE-02] moving a task moves its whole subtree', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B' });
    const child = await t.task({ title: 'child', parentId: a });
    const grandchild = await t.task({ title: 'grandchild', parentId: child });
    await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, child, { parent: b })));
    expect(await row(t, grandchild)).toMatchObject({ depth: 2, root_id: b, ancestor_ids: [child, b] });
  });

  it('[TREE-03] moving a task into its own subtree is rejected', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const child = await t.task({ title: 'child', parentId: a });
    const grandchild = await t.task({ title: 'grandchild', parentId: child });
    for (const target of [a, child, grandchild]) {
      await expect(
        inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, a, { parent: target }))),
      ).rejects.toThrow('A task can’t be moved into its own subtree.');
    }
  });

  it('[TREE-04] changing the parent is always allowed otherwise', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, b, { parent: null })));
    await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, a, { parent: b })));
    expect((await row(t, a)).parent_id).toBe(b);
  });

  it('[TREE-05] inserting between siblings never rewrites other keys', async () => {
    const t = await testCore();
    const ids = [];
    for (const title of ['one', 'two', 'three']) ids.push(await t.task({ title }));
    const keys = async () => Object.fromEntries((await liveTasks(t)).map((r) => [r.id, r.order_key]));
    const before = await keys();
    await t.task({ title: 'between', position: { after: ids[0]! } });
    await t.task({ title: 'first', position: 'first' });
    const after = await keys();
    for (const id of ids) expect(after[id]).toBe(before[id]);
    expect(await children(t, null)).toEqual(['first', 'one', 'between', 'two', 'three']);
  });

  it('[TREE-15] [DATA-39] [PROP-22] a move to the top level writes inherited yes/no values only for the properties the schema shows: none for a flagged one or a key’s losing twin (R-73)', async () => {
    const t = await testCore();
    const shown = await runOp(t, createProperty, { key: 'urgent', name: 'Urgent', type: 'boolean' });
    const twin = t.storage.idFromString('tasks-test twin'); // the higher id of a shared key: the schema hides it ([DATA-39])
    const flagged = t.storage.idFromString('tasks-test flagged');
    const shownId = shown < twin ? shown : twin;
    await writtenElsewhere(t, [
      {
        table: 'property_def',
        id: twin,
        values: {
          key: 'urgent',
          name: 'Urgent too',
          type: 'boolean',
          inherited: 1,
          options: '[]',
          order_key: 'a1',
          show_as_chip: 0,
          isDeleted: 0,
        },
      },
      {
        table: 'property_def',
        id: flagged,
        values: {
          key: 'title',
          name: 'Title flag',
          type: 'boolean',
          inherited: 1,
          options: '[]',
          order_key: 'a2',
          show_as_chip: 0,
          isDeleted: 0,
        },
      }, // [PROP-22] a reserved key
      { table: 'property_def', id: shown, values: { inherited: 1 } },
    ]);
    const parent = await t.task({ title: 'Parent' });
    const child = await t.task({ title: 'Child', parentId: parent });
    await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, child, { parent: null })));
    const props = (await storedRows(t, 'task_prop', { task_id: child })).map((r) => r.property_id);
    expect(props).toEqual([shownId]); // the one the schema shows, and only it
  });

  it('[TREE-07] a task reparented without a position becomes the last child', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'P' });
    await t.task({ title: 'c1', parentId: p });
    await t.task({ title: 'c2', parentId: p });
    const loose = await t.task({ title: 'loose' });
    await inTx(t.ctx, async (tx) => void (await moveTaskTx(tx, t.ctx, loose, { parent: p })));
    expect(await children(t, p)).toEqual(['c1', 'c2', 'loose']);
  });

  it('[CMD-08] indent makes the task the last child of its previous sibling; outdent the next sibling of its parent', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'A' });
    const a1 = await t.task({ title: 'A1', parentId: a });
    const b = await t.task({ title: 'B' });
    await t.task({ title: 'B1', parentId: b });
    const c = await t.task({ title: 'C' });
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [b] }));
    expect(await children(t, a)).toEqual(['A1', 'B']);
    expect((await queryTasks(t.ctx, await t.schema(), { filter: { under: a } })).map((r) => r.title).sort()).toEqual([
      'A1',
      'B',
      'B1',
    ]);
    await inTx(t.ctx, (tx) => outdentTasks(tx, t.ctx, { ids: [b] }));
    expect(await children(t, null)).toEqual(['A', 'B', 'C']);
    await expect(inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [a] }))).rejects.toThrow(
      'There’s no task above to indent under.',
    );
    await expect(inTx(t.ctx, (tx) => outdentTasks(tx, t.ctx, { ids: [a] }))).rejects.toThrow(
      'The task is already at the top level.',
    );
    // A selection with a top-level task among them: nothing moves (R-177).
    await expect(inTx(t.ctx, (tx) => outdentTasks(tx, t.ctx, { ids: [a1, c] }))).rejects.toThrow(
      'The task is already at the top level.',
    );
    expect(await children(t, a)).toEqual(['A1']);
  });

  it('[TREE-11] [UI-10] the open tasks below stop at one in the Trash, and a parent cycle not yet repaired ends the walk (review F1 of 25276cc)', async () => {
    const t = await testCore();
    const top = await t.task({ title: 'Top' });
    const mid = await t.task({ title: 'Mid', parentId: top });
    await t.task({ title: 'Low', parentId: mid });
    await writtenElsewhere(t, 'task', mid, { isDeleted: 1, deleted_at: `${FIXTURE_TODAY}T09:00:00.000Z` }); // trashed on another device, its subtask not yet
    expect(await openBelowAll(t.ctx, [top])).toEqual([]);
    expect((await queryTasks(t.ctx, await t.schema(), { ids: [top] }))[0]?.open_descendant_count).toBe(0);

    const a = await t.task({ title: 'A' });
    const b = await t.task({ title: 'B', parentId: a });
    await writtenElsewhere(t, 'task', a, { parent_id: b }); // a loop: A under B, B under A
    expect(await openBelowAll(t.ctx, [a])).toEqual([b]);
  });

  it('[TREE-11] completionQuestion: the open subtasks below, those chosen too left out; none to ask, no question (Q81)', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'Plan trip' });
    const a = await t.task({ title: 'Book', parentId: p });
    const b = await t.task({ title: 'Pack', parentId: p });
    await t.task({ title: 'Done one', parentId: p, status: 'done' });
    const plan = { id: p, title: 'Plan trip', kind: 'task' as const };
    expect(await completionQuestion(t.ctx, [plan], [p])).toEqual({
      tasks: [plan],
      openSubtasks: expect.arrayContaining([a, b]),
    });
    expect((await completionQuestion(t.ctx, [plan], [p, a]))?.openSubtasks).toEqual([b]);
    expect(await completionQuestion(t.ctx, [plan], [p, a, b])).toBeUndefined(); // 'Done one' is no open subtask
  });

  it('[TREE-11] completing a task with open subtasks completes them by default, or only it', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'P' });
    const c1 = await t.task({ title: 'c1', parentId: p });
    const c2 = await t.task({ title: 'c2', parentId: p, status: 'done' });
    const g = await t.task({ title: 'g', parentId: c1 });
    expect((await openBelowAll(t.ctx, [p])).sort()).toEqual([c1, g].sort()); // "Complete all 2 subtasks?"
    await runOp(t, completeTasks, { ids: [p], subtasks: 'all' });
    for (const id of [p, c1, g]) expect((await row(t, id)).status).toBe('done');
    expect((await row(t, c2)).status).toBe('done'); // already closed: untouched

    const q = await t.task({ title: 'Q' });
    const q1 = await t.task({ title: 'q1', parentId: q });
    await runOp(t, completeTasks, { ids: [q], subtasks: 'only-this' });
    expect((await row(t, q)).status).toBe('done');
    expect((await row(t, q1)).status).toBe('open');
  });

  it('[TREE-12] completing the last open child does not complete the parent', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'P' });
    const c = await t.task({ title: 'c', parentId: p });
    await runOp(t, completeTasks, { ids: [c], subtasks: 'all' });
    expect((await row(t, p)).status).toBe('open');
  });

  it('[TREE-13] deleting a task soft-deletes its whole subtree', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'P' });
    const c = await t.task({ title: 'c', parentId: p });
    await t.task({ title: 'g', parentId: c });
    const other = await t.task({ title: 'other' });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, p));
    expect((await queryTasks(t.ctx, await t.schema())).map((r) => r.id)).toEqual([other]);
    expect((await trashedBranch(t.ctx, p)).ids).toHaveLength(3);
  });

  it('[TREE-14] undoing a delete restores the whole subtree in one step', async () => {
    const t = await testCore();
    const p = await t.task({ title: 'P' });
    const c = await t.task({ title: 'c', parentId: p });
    await t.task({ title: 'g', parentId: c });
    const set = await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, p));
    await revert(t.ctx, set);
    expect((await queryTasks(t.ctx, await t.schema())).map((r) => r.title).sort()).toEqual(['P', 'c', 'g']);
  });
});

/** Top-level tasks with these titles, in this order; their ids by title. */
async function tops(
  t: Awaited<ReturnType<typeof testCore>>,
  titles: readonly string[],
): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const title of titles) ids[title] = await t.task({ title });
  return ids;
}

/** The list's rows as drawn: top-level tasks by title, in the order given (ADR 166). */
const drawnAs = (id: Record<string, string | undefined>, titles: readonly string[]): DrawnRow[] =>
  titles.map((title) => ({ kind: 'task', id: id[title] as string, depth: 0 }));

describe('the drawn order, in a view not sorted by hand (ADR 166, Q79, R-175)', () => {
  it('[CMD-08] in a list drawn newest first, indent puts a task under the one drawn above it, not the stored one', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B', 'C']); // stored A, B, C; the Inbox draws C, B, A
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.B as string], drawn: drawnAs(id, ['C', 'B', 'A']) }));
    expect(await childTitles(t, id.C as string)).toEqual(['B']);
    await expect(
      inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.C as string], drawn: drawnAs(id, ['C', 'A']) })),
    ).rejects.toThrow('There’s no task above to indent under.');
  });

  it('[CMD-09] ⌥↑ moves past the sibling drawn above, passing one the view hides', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'Hidden', 'B']);
    await inTx(t.ctx, (tx) =>
      moveAmongSiblings(tx, t.ctx, {
        id: id.B as string,
        direction: -1,
        view: undefined,
        drawn: drawnAs(id, ['A', 'B']),
      }),
    );
    expect(await childTitles(t, null)).toEqual(['B', 'A', 'Hidden']);
  });

  it('[CMD-08] in a flat view that draws a subtask above its parent, indent passes over it (review F1 of a15cb5f)', async () => {
    const t = await testCore();
    const id = await tops(t, ['X', 'A']);
    id.A1 = await t.task({ title: 'A1', parentId: id.A as string });
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.A as string], drawn: drawnAs(id, ['X', 'A1', 'A']) }));
    expect(await childTitles(t, id.X as string)).toEqual(['A']);
  });

  it('[CMD-08] a sibling the view hides is never the new parent', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'Hidden', 'B']);
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.B as string], drawn: drawnAs(id, ['A', 'B']) }));
    expect(await childTitles(t, id.A as string)).toEqual(['B']);
  });

  it('[CMD-11] [CMD-08] a block moves, and outdents, in the order drawn, whatever order it was selected in', async () => {
    const t = await testCore();
    const id = await tops(t, ['P', 'A', 'B', 'C']);
    const drawn = drawnAs(id, ['P', 'C', 'A', 'B']);
    await inTx(t.ctx, (tx) =>
      moveTasks(tx, t.ctx, { ids: [id.A as string, id.B as string, id.C as string], parent: id.P as string, drawn }),
    );
    expect(await childTitles(t, id.P as string)).toEqual(['C', 'A', 'B']);
    const under: DrawnRow[] = [
      { kind: 'task', id: id.P as string, depth: 0 },
      ...['A', 'C', 'B'].map((title) => ({ kind: 'task' as const, id: id[title] as string, depth: 1 })),
    ];
    await inTx(t.ctx, (tx) =>
      outdentTasks(tx, t.ctx, { ids: [id.B as string, id.A as string, id.C as string], drawn: under }),
    );
    expect(await childTitles(t, null)).toEqual(['P', 'A', 'C', 'B']); // drawn A, C, B: stored C, A, B
  });
});

describe('several tasks at once (OQ-20, ADR 081)', () => {
  it('[CMD-08] indenting B and C puts both under A, in order, whatever order they were selected in', async () => {
    const t = await testCore();
    const id = await tops(t, ['X', 'A', 'B', 'C']);
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.C as string, id.B as string] }));
    expect(await childTitles(t, null)).toEqual(['X', 'A']);
    expect(await childTitles(t, id.A as string)).toEqual(['B', 'C']); // not a staircase
  });

  it('[CMD-08] indent takes the nearest task above each that isn’t selected: A and C of X, A, B, C', async () => {
    const t = await testCore();
    const id = await tops(t, ['X', 'A', 'B', 'C']);
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [id.A as string, id.C as string] }));
    expect(await childTitles(t, null)).toEqual(['X', 'B']);
    expect([await childTitles(t, id.X as string), await childTitles(t, id.B as string)]).toEqual([['A'], ['C']]);
  });

  it('[CMD-08] a selected subtask of a selected task moves with it', async () => {
    const t = await testCore();
    const id = await tops(t, ['X', 'P']);
    const c = await t.task({ title: 'c', parentId: id.P as string });
    await inTx(t.ctx, (tx) => indentTasks(tx, t.ctx, { ids: [c, id.P as string] }));
    expect(await childTitles(t, id.X as string)).toEqual(['P']);
    expect(await childTitles(t, id.P as string)).toEqual(['c']);
  });

  it('[CMD-08] outdenting A, B and C from under X puts them after X, in order', async () => {
    const t = await testCore();
    const id = await tops(t, ['X', 'Y']);
    for (const title of ['A', 'B', 'C']) id[title] = await t.task({ title, parentId: id.X as string });
    await inTx(t.ctx, (tx) => outdentTasks(tx, t.ctx, { ids: [id.B as string, id.A as string, id.C as string] }));
    expect(await childTitles(t, null)).toEqual(['X', 'A', 'B', 'C', 'Y']);
  });

  it('[TREE-06] dragging A, B and C before or after T keeps their order', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B', 'C', 'S', 'T']);
    const abc = [id.C as string, id.A as string, id.B as string];
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, { ids: abc, target: id.T as string, placement: 'after', view: undefined })),
    );
    expect(await childTitles(t, null)).toEqual(['S', 'T', 'A', 'B', 'C']);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, { ids: abc, target: id.S as string, placement: 'before', view: undefined })),
    );
    expect(await childTitles(t, null)).toEqual(['A', 'B', 'C', 'S', 'T']);
    await expect(
      inTx(
        t.ctx,
        async (tx) =>
          void (await dropTasks(tx, t.ctx, { ids: abc, target: id.A as string, placement: 'before', view: undefined })),
      ),
    ).rejects.toThrow('A task can’t be dropped onto itself.');
  });

  it('[CMD-11] several tasks moved to a task become its last subtasks in order, each with a key of its own', async () => {
    const t = await testCore();
    const id = await tops(t, ['P', 'A', 'B', 'C']);
    await t.task({ title: 'p1', parentId: id.P as string });
    await inTx(t.ctx, (tx) =>
      moveTasks(tx, t.ctx, { ids: [id.B as string, id.C as string, id.A as string], parent: id.P as string }),
    );
    expect(await childTitles(t, id.P as string)).toEqual(['p1', 'A', 'B', 'C']);
    const keys = (await storedRows(t, 'task')).filter((r) => r.parent_id === id.P).map((r) => r.order_key);
    expect(new Set(keys).size).toBe(4); // before ADR 081 the three shared one key
  });
});

describe('moving among siblings ([CMD-09], ADR 081)', () => {
  const move = (t: Awaited<ReturnType<typeof testCore>>, id: string, direction: -1 | 1) =>
    inTx(t.ctx, (tx) => moveAmongSiblings(tx, t.ctx, { id, direction, view: undefined }));

  it('[CMD-09] moves a task one place up or down; at either end it stays and nothing is written', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B', 'C']);
    await move(t, id.B as string, -1);
    expect(await childTitles(t, null)).toEqual(['B', 'A', 'C']);
    await move(t, id.B as string, 1);
    await move(t, id.B as string, 1);
    expect(await childTitles(t, null)).toEqual(['A', 'C', 'B']);
    expect((await move(t, id.B as string, 1)).forward).toEqual([]);
    expect((await move(t, id.A as string, -1)).forward).toEqual([]);
  });

  it('[TREE-06] [CMD-09] the operations decide from the view they are given: none (a caller without a list) works in the stored order; a field-sorted one drops only inside (R-218)', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B', 'C']);
    await inTx(t.ctx, (tx) => moveAmongSiblings(tx, t.ctx, { id: id.C as string, direction: -1, view: undefined }));
    expect(await childTitles(t, null)).toEqual(['A', 'C', 'B']);
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, {
          ids: [id.A as string],
          target: id.B as string,
          placement: 'after',
          view: undefined,
        })),
    );
    expect(await childTitles(t, null)).toEqual(['C', 'B', 'A']);
    const byTitle = { sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] } };
    await inTx(
      t.ctx,
      async (tx) =>
        void (await dropTasks(tx, t.ctx, {
          ids: [id.A as string],
          target: id.C as string,
          placement: 'before',
          view: byTitle,
        })),
    );
    expect([await childTitles(t, null), await childTitles(t, id.C as string)]).toEqual([['C', 'B'], ['A']]); // [TREE-06] only the parent changes
  });

  it('[CMD-09] outside a view sorted by hand the operation refuses, and nothing is written (R-177)', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B']);
    await expect(
      inTx(t.ctx, (tx) =>
        moveAmongSiblings(tx, t.ctx, {
          id: id.B as string,
          direction: -1,
          view: { sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] } },
        }),
      ),
    ).rejects.toThrow('Tasks move among their siblings only in a view sorted by hand.');
    expect(await childTitles(t, null)).toEqual(['A', 'B']);
  });

  it('[CMD-09] a subtask moves among its own siblings only', async () => {
    const t = await testCore();
    const id = await tops(t, ['P', 'Q']);
    const p1 = await t.task({ title: 'p1', parentId: id.P as string });
    await t.task({ title: 'p2', parentId: id.P as string });
    await move(t, p1, 1);
    expect(await childTitles(t, id.P as string)).toEqual(['p2', 'p1']);
    await move(t, p1, 1); // last under P: it doesn't leave its parent
    expect([await childTitles(t, id.P as string), await childTitles(t, null)]).toEqual([
      ['p2', 'p1'],
      ['P', 'Q'],
    ]);
  });

  it('[CMD-09] [TREE-05] moving down past one of two twins lands between them', async () => {
    const t = await testCore();
    const id = await tops(t, ['A', 'B', 'C']);
    await writtenElsewhere(t, [
      { table: 'task', id: id.B as string, values: { order_key: 'a5' } },
      { table: 'task', id: id.C as string, values: { order_key: 'a5' } },
    ]); // twins, as sync left them
    const drawn = await childTitles(t, null); // A, then the twins by id
    await move(t, id.A as string, 1);
    expect(await childTitles(t, null)).toEqual([drawn[1], 'A', drawn[2]]);
  });
});

describe('dragging in the list', () => {
  it('[TREE-06] reordering among siblings only with a manual sort; otherwise a drop only changes the parent', async () => {
    const t = await testCore();
    const a = await t.task({ title: 'a' });
    const b = await t.task({ title: 'b' });
    const c = await t.task({ title: 'c' });
    expect(await planListDrop(t.ctx, a, 'before', undefined)).toEqual({ parentId: null, position: { before: a } });
    expect(
      await planListDrop(t.ctx, a, 'before', { sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] } }),
    ).toEqual({ parentId: a, position: 'last' });
    expect(await planListDrop(t.ctx, b, 'inside', undefined)).toEqual({ parentId: b, position: 'last' });
    const plan = await planListDrop(t.ctx, a, 'before', undefined);
    await inTx(
      t.ctx,
      async (tx) => void (await moveTaskTx(tx, t.ctx, c, { parent: plan.parentId, position: plan.position })),
    );
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['c', 'a', 'b']);
  });
});

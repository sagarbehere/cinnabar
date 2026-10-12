import { describe, expect, it } from 'vitest';
import { taskOptionId, taskPropId } from './ids';
import { maintenance } from './maintenance';
import { changePropertyType, deleteProperty, updateProperty } from './operations/properties';
import { changeOption } from './operations/tasks';
import { ownValues } from './own-values';
import { optionUsers, propertyUsage } from './properties';
import type { Schema } from './query';
import { deleteTaskTx, inTx } from './tasks';
import { addMockProperties, optionId, readTask, storedRows, testCore, type TestCore } from './testing';
import { revert } from './undo-rows';

// [DATA-40] A multi-select value as one row per chosen option (ADR 084 decision 6, ADR 087 decision 6).

const GONE = 'removed-on-the-phone00';

async function setUp() {
  const t = await testCore();
  await addMockProperties(t);
  const s = await t.schema();
  const p = s.properties.find((x) => x.key === 'context')!;
  const [laptop, phone, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [string, string, string];
  return { t, s, p, laptop, phone, errand };
}

/** The task's rows for the property: [option, deleted], by option. */
const rows = async (t: TestCore, task: string, property: string) =>
  (await storedRows(t, 'task_option', { task_id: task, property_id: property })).map((r) => [r.option_id, r.isDeleted === 1]).sort();

/** A JSON list in the task's `task_prop` row, as a version before [DATA-40] wrote it (no check runs). */
const oldList = (t: TestCore, task: string, property: string, list: readonly string[]) =>
  t.storage.mutate([{ type: 'upsert', table: 'task_prop', id: taskPropId(t.ctx, task, property), values: { task_id: task, property_id: property, value: JSON.stringify(list), isDeleted: 0 } }]);

const propValue = async (t: TestCore, task: string, property: string) => (await storedRows(t, 'task_prop', { task_id: task, property_id: property }))[0]?.value ?? null;

const set = (t: TestCore, s: Schema, task: string, add: readonly string[]) => inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids: [task], key: 'context', add }));
const unset = (t: TestCore, s: Schema, task: string, remove: readonly string[]) => inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids: [task], key: 'context', remove }));

describe('multi-select values as rows ([DATA-40])', () => {
  it('[DATA-40] each chosen option is its own row; a removed one is deleted, and choosing it again revives the same row', async () => {
    const { t, s, p, laptop, phone } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { context: [laptop, phone] } });
    expect(await rows(t, task, p.id)).toEqual([[laptop, false], [phone, false]].sort());
    expect(await propValue(t, task, p.id)).toBeNull(); // nothing in task_prop
    await unset(t, s, task, [laptop]);
    expect(await rows(t, task, p.id)).toEqual([[laptop, true], [phone, false]].sort());
    await set(t, s, task, [laptop]);
    expect(await rows(t, task, p.id)).toEqual([[laptop, false], [phone, false]].sort());
    const ids = (await storedRows(t, 'task_option', { task_id: task })).map((r) => r.id).sort();
    expect(ids).toEqual([taskOptionId(t.ctx, task, p.id, laptop), taskOptionId(t.ctx, task, p.id, phone)].sort());
    expect((await readTask(t, task)).context).toEqual([laptop, phone]); // in the property's order
  });

  it('[DATA-40] [DATA-31] a task with no live row holds no value of its own and inherits', async () => {
    const { t, p, laptop, phone, s: before } = await setUp();
    await inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, before, { id: p.id, edit: { inherited: true } }));
    const s = await t.schema();
    const parent = await t.task({ title: 'Trip', props: { context: [laptop] } });
    const child = await t.task({ title: 'Pack', parentId: parent, props: { context: [phone] } });
    expect((await readTask(t, child)).context).toEqual([phone]);
    await unset(t, s, child, [phone]);
    const row = await readTask(t, child);
    expect(row.context).toEqual([laptop]);
    expect('context' in ownValues(row, s).props).toBe(false);
  });

  it('[DATA-40] an undo puts the rows back as they were', async () => {
    const { t, s, p, laptop, phone } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { context: [laptop] } });
    const step = await inTx(t.ctx, (tx) => changeOption(tx, t.ctx, s, { ids: [task], key: 'context', toggle: phone }));
    await revert(t.ctx, step);
    expect((await readTask(t, task)).context).toEqual([laptop]);
    expect(await rows(t, task, p.id)).toEqual([[laptop, false], [phone, true]].sort());
  });
});

describe('lists stored before [DATA-40], moved to rows (ADR 087 decision 6)', () => {
  it('[DATA-40] a list is read while the task has no rows, then moved to exactly its rows, unknown options too, and cleared', async () => {
    const { t, p, laptop, errand } = await setUp();
    const task = await t.task({ title: 'Plan trip' });
    await oldList(t, task, p.id, [errand, GONE, laptop]);
    expect((await readTask(t, task)).context).toEqual([errand, GONE, laptop]); // as stored, until moved
    const report = await maintenance(t.ctx);
    expect(report.optionLists).toEqual([taskPropId(t.ctx, task, p.id)]);
    expect(await rows(t, task, p.id)).toEqual([[errand, false], [GONE, false], [laptop, false]].sort());
    expect(await propValue(t, task, p.id)).toBeNull();
    expect((await readTask(t, task)).context).toEqual([laptop, errand, GONE]); // the property's order, the unknown one last
    expect((await maintenance(t.ctx)).optionLists).toEqual([]); // nothing left to move
  });

  it('[DATA-40] a list written after the rows is the latest intent: the rows become exactly it, an empty list none', async () => {
    const { t, p, laptop, phone, errand } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { context: [laptop, phone] } });
    const other = await t.task({ title: 'Call', props: { context: [phone] } });
    await oldList(t, task, p.id, [errand, phone]);
    await oldList(t, other, p.id, []);
    await maintenance(t.ctx);
    expect(await rows(t, task, p.id)).toEqual([[errand, false], [laptop, true], [phone, false]].sort());
    expect(await rows(t, other, p.id)).toEqual([[phone, true]]);
    expect([await propValue(t, task, p.id), await propValue(t, other, p.id)]).toEqual([null, null]);
  });

  it('[DATA-40] a value that isn’t a list, or of another type’s property, is not moved', async () => {
    const { t, s, p } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { priority: optionId(s, 'priority', 'P1') } });
    await t.storage.mutate([{ type: 'upsert', table: 'task_prop', id: taskPropId(t.ctx, task, p.id), values: { task_id: task, property_id: p.id, value: JSON.stringify('o'), isDeleted: 0 } }]);
    expect((await maintenance(t.ctx)).optionLists).toEqual([]);
  });
});

describe('the readers of stored values ([PROP-11], [PROP-02])', () => {
  it('[PROP-11] [PROP-02] usage and option users count tasks holding an option in rows and in lists not yet moved', async () => {
    const { t, s, p, laptop, phone } = await setUp();
    await t.task({ title: 'Rows', props: { context: [laptop, phone] } });
    const old = await t.task({ title: 'Old list' });
    await oldList(t, old, p.id, [laptop]);
    const trashed = await t.task({ title: 'Trashed', props: { context: [phone] } });
    await inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, trashed));
    const usage = await propertyUsage(t.ctx, s, 'context');
    expect([usage.tasks, usage.optionCounts]).toEqual([2, { [laptop]: 2, [phone]: 1 }]);
    expect([await optionUsers(t.ctx, p, laptop), await optionUsers(t.ctx, p, phone)]).toEqual([2, 2]); // in the Trash too
    const options = p.options.filter((o) => o.id !== laptop);
    await expect(inTx(t.ctx, (tx) => updateProperty(tx, t.ctx, s, { id: p.id, edit: { options } }))).rejects.toThrow(/set on 2 tasks/);
  });
});

describe('type changes between the forms ([PROP-08])', () => {
  it('[PROP-08] select → multi-select → select: each value moves to a row and back', async () => {
    const { t } = await setUp();
    let s = await t.schema();
    const priority = s.properties.find((x) => x.key === 'priority')!;
    const p1 = optionId(s, 'priority', 'P1');
    const task = await t.task({ title: 'Plan trip', props: { priority: p1 } });
    const none = await t.task({ title: 'Call' });
    const to = async (type: 'select' | 'multi_select') => {
      let r = {};
      await inTx(t.ctx, async (tx) => void (r = await changePropertyType(tx, t.ctx, await t.schema(), { id: priority.id, type })));
      return r;
    };
    expect(await to('multi_select')).toEqual({ converted: 1, orphaned: 0 });
    expect(await rows(t, task, priority.id)).toEqual([[p1, false]]);
    expect(await propValue(t, task, priority.id)).toBeNull();
    expect([(await readTask(t, task)).priority, (await readTask(t, none)).priority]).toEqual([[p1], null]);
    expect(await to('select')).toEqual({ converted: 1, orphaned: 0 });
    expect(await rows(t, task, priority.id)).toEqual([[p1, true]]);
    s = await t.schema();
    expect([(await readTask(t, task)).priority, (await readTask(t, none)).priority]).toEqual([p1, null]);
    expect(ownValues(await readTask(t, task), s).props.priority).toBe(p1);
  });

  it('[PROP-08] [PROP-10] a multi-select with several options becomes a select with its value set aside', async () => {
    const { t, s, p, laptop, phone } = await setUp();
    const two = await t.task({ title: 'Two', props: { context: [laptop, phone] } });
    const one = await t.task({ title: 'One', props: { context: [phone] } });
    let r = {};
    await inTx(t.ctx, async (tx) => void (r = await changePropertyType(tx, t.ctx, s, { id: p.id, type: 'select' })));
    expect(r).toEqual({ converted: 1, orphaned: 1 });
    expect([(await readTask(t, two)).context, (await readTask(t, one)).context]).toEqual([null, phone]);
    const [aside] = await storedRows(t, 'task_prop', { task_id: two, property_id: p.id });
    expect([aside?.value, JSON.parse(String(aside?.orphaned))]).toEqual([null, [laptop, phone]]);
    expect(await rows(t, two, p.id)).toEqual([[laptop, true], [phone, true]].sort());
  });

  it('[PROP-09] [PROP-15] a multi-select converted to text keeps its labels, and its rows go', async () => {
    const { t, s, p, laptop, phone } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { context: [phone, laptop] } });
    await inTx(t.ctx, async (tx) => void (await changePropertyType(tx, t.ctx, s, { id: p.id, type: 'text', convert: true })));
    expect((await readTask(t, task)).context).toBe('Laptop, Phone');
    expect(await rows(t, task, p.id)).toEqual([[laptop, true], [phone, true]].sort());
  });
});

describe('deleting a multi-select property', () => {
  it('[PROP-12] deletes its rows with it', async () => {
    const { t, s, p, laptop } = await setUp();
    const task = await t.task({ title: 'Plan trip', props: { context: [laptop] } });
    await inTx(t.ctx, (tx) => deleteProperty(tx, t.ctx, s, { id: p.id }));
    expect(await rows(t, task, p.id)).toEqual([[laptop, true]]);
  });
});

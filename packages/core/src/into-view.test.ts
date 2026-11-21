import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { applyChangesTx, applyViewToTasksTx, matchingIds } from './into-view';
import { createProperty, updateProperty } from './operations/properties';
import { createTask } from './operations/tasks';
import { setInherited } from './operations/settings';
import { createView } from './operations/views';
import { propertyByKey } from './query';
import { parseQuickEntry, quickTaskFields } from './quick-entry';
import { inTx } from './tx';
import { addMockProperties, createTestCore, optionId, readTask, runOp, type TestCore } from './testing';
import { getView } from './views';

// A task into a view whose rules move it (R-171) and a typed option on a new task (R-172), ADR 158.

const viewOf = async (t: TestCore, name: string, text: string) => {
  const r = parseFilter(text, (await t.schema()).filter);
  if (!r.ok) throw new Error(r.error.message);
  return runOp(t, createView, { pinned: true, name, filter: r.filter });
};
const matches = async (t: TestCore, view: string, id: string) =>
  (await matchingIds(t.ctx, await t.schema(), (await getView(t.ctx, view)).filter, [id])).has(id);

describe('a view whose rules move the task (R-171, ADR 158)', () => {
  it('[DROP-01] [INV-26] a task created in `under X & !inbox`, with X in the Inbox, ends under X and out of the Inbox', async () => {
    const t = createTestCore();
    const x = await t.task({ title: 'Trip', inbox: true });
    const view = await viewOf(t, 'Trip, filed', 'under:"Trip" & !inbox');
    const { id } = await runOp(t, createTask, { title: 'Book the train', viewId: view });
    expect(await readTask(t, id)).toMatchObject({ parent_id: x, inbox: false });
    expect(await matches(t, view, id)).toBe(true);
  });

  it('[DROP-01] [TREE-15] a task with its own Inbox yes dropped on `under X & inbox`, X own no, keeps its yes', async () => {
    const t = createTestCore();
    await t.task({ title: 'Trip', inbox: false });
    const a = await t.task({ title: 'Book the train', inbox: true });
    const view = await viewOf(t, 'Trip inbox', 'under:"Trip" & inbox');
    const result = await runOp(t, applyViewToTasksTx, { view: await getView(t.ctx, view), ids: [a] });
    expect(result).toMatchObject([{ outcome: 'changed' }]);
    expect(await matches(t, view, a)).toBe(true);
  });
});

describe('a drop planned on a schema older than the step (D2, review F1 of f37ab59)', () => {
  // The schema is read, then Inbox is switched to inherited or not elsewhere, then the drop runs on the old schema.
  for (const [was, now] of [
    [true, false],
    [false, true],
  ] as const) {
    it(`[TREE-15] [DROP-01] a rule's own Inbox yes is written once, whatever the move finds (inherited ${was} → ${now})`, async () => {
      const t = createTestCore();
      await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'inbox', inherited: was }));
      const y = await t.task({ title: 'Home', inbox: false });
      const a = await t.task({ title: 'Book the train', inbox: false });
      const old = await t.schema();
      await inTx(t.ctx, (tx) => setInherited(tx, t.ctx, { field: 'inbox', inherited: now }));
      await inTx(t.ctx, (tx) =>
        applyChangesTx(tx, t.ctx, old, {
          taskId: a,
          changes: [
            { field: 'parent_id', action: 'set', value: y },
            { field: 'inbox', action: 'set', value: true },
          ],
        }),
      );
      expect(await readTask(t, a)).toMatchObject({ parent_id: y, inbox: true, inbox__own: true });
    });
  }
});

describe('a drop planned on a schema older than the step: a yes/no property (D2)', () => {
  for (const [was, now] of [
    [true, false],
    [false, true],
  ] as const) {
    it(`[TREE-15] [DROP-01] a rule's own Blocked yes is written once, whatever the move finds (inherited ${was} → ${now})`, async () => {
      const t = createTestCore();
      const blocked = await runOp(t, createProperty, { key: 'blocked', name: 'Blocked', type: 'boolean' });
      await runOp(t, updateProperty, { id: blocked, edit: { inherited: was } });
      const y = await t.task({ title: 'Home', props: { blocked: false } });
      const a = await t.task({ title: 'Book the train', props: { blocked: false } });
      const old = await t.schema();
      await runOp(t, updateProperty, { id: blocked, edit: { inherited: now } });
      await inTx(t.ctx, (tx) =>
        applyChangesTx(tx, t.ctx, old, {
          taskId: a,
          changes: [
            { field: 'parent_id', action: 'set', value: y },
            { field: 'blocked', action: 'set', value: true },
          ],
        }),
      );
      expect(await readTask(t, a)).toMatchObject({ parent_id: y, blocked: true, blocked__own: true });
    });
  }
});

describe('a typed option on a new task adds to what it inherits ([DATA-31], R-172, ADR 158)', () => {
  const setup = async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await runOp(t, updateProperty, {
      id: propertyByKey(await t.schema(), 'context', { flagged: false }).id,
      edit: { inherited: true },
    });
    const s = await t.schema();
    const [laptop, phone, errand] = ['Laptop', 'Phone', 'Errand'].map((l) => optionId(s, 'context', l)) as [
      string,
      string,
      string,
    ];
    const parent = await t.task({ title: 'Trip', props: { context: [laptop] } });
    return { t, laptop, phone, errand, parent };
  };

  it('[DATA-31] outside a view', async () => {
    const { t, laptop, phone, parent } = await setup();
    const { id } = await runOp(t, createTask, { title: 'Call', parentId: parent, props: { context: [phone] } });
    expect((await readTask(t, id)).context).toEqual([laptop, phone]);
  });

  it('[DATA-31] in a view, its add rule too', async () => {
    const { t, laptop, phone, errand, parent } = await setup();
    const view = await runOp(t, createView, {
      pinned: true,
      name: 'Calls',
      filter: { all: [] },
      drop_rules: [{ field: 'context', action: 'add', value: errand }],
    });
    const { id } = await runOp(t, createTask, {
      title: 'Call',
      parentId: parent,
      viewId: view,
      props: { context: [phone] },
    });
    expect((await readTask(t, id)).context).toEqual([laptop, phone]);
  });

  it('[DATA-31] [CMD-36] from quick entry', async () => {
    const { t, laptop, phone, parent } = await setup();
    const s = await t.schema();
    const entry = parseQuickEntry('Call the hotel /Context Phone', {
      properties: s.properties,
      today: t.ctx.clock.today(),
      weekStart: 1,
    });
    const { id } = await runOp(t, createTask, {
      title: entry.title,
      parentId: parent,
      ...quickTaskFields(entry.values),
    });
    expect((await readTask(t, id)).context).toEqual([laptop, phone]);
  });
});

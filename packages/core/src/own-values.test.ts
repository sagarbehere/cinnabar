import { beforeEach, describe, expect, it } from 'vitest';
import { holdsOwn, inheritedFrom, ownValues } from './own-values';
import { updateProperty } from './operations/properties';
import { addMockProperties, liveTasks, optionId, readTask, runOp, testCore, writtenElsewhere, type TestCore } from './testing';

describe('ownValues', () => {
  let t: TestCore;
  beforeEach(async () => {
    t = await testCore();
    await addMockProperties(t);
  });

  it('[UI-44] [UI-70] a task’s own values, decoded; nothing it inherits; a flag can be own off', async () => {
    const schema = await t.schema();
    const [p1, laptop] = [optionId(schema, 'priority', 'P1'), optionId(schema, 'context', 'Laptop')];
    const parent = await t.task({ title: 'Trip', due_date: '2026-10-05', inbox: true });
    const id = await t.task({ title: 'Pack', parentId: parent, do_date: '2026-10-02', someday: false, tags: ['home'], props: { priority: p1, context: [laptop], urgent: false } });
    const task = await readTask(t, id);
    expect(task).toMatchObject({ due_date: '2026-10-05', inbox: true }); // inherited, so not its own
    expect(ownValues(task, schema)).toEqual({
      tags: ['home'], do_date: '2026-10-02', someday: false, props: { priority: p1, context: [laptop], urgent: false },
    });
  });

  it('[UI-44] holdsOwn: a built-in by name, a property by key', () => {
    const own = { tags: [], do_date: '2026-10-02', someday: false, props: { urgent: false } };
    expect(['do_date', 'due_date', 'someday', 'inbox', 'urgent', 'priority'].filter((f) => holdsOwn(own, f))).toEqual(['do_date', 'someday', 'urgent']);
  });

  it('[UI-44] inheritedFrom: a value from the parent or a grandparent names that task; an own value names none', async () => {
    const priority = (await t.schema()).properties.find((p) => p.key === 'priority')!;
    await runOp(t, updateProperty, { id: priority.id, edit: { inherited: true } });
    const schema = await t.schema();
    const p1 = optionId(schema, 'priority', 'P1');
    const top = await t.task({ title: 'Trip', deadline: '2026-10-20', props: { priority: p1 } });
    const parent = await t.task({ title: 'Bags', parentId: top, due_date: '2026-10-05', someday: true });
    const id = await t.task({ title: 'Pack', parentId: parent, someday: false });
    expect(inheritedFrom(await readTask(t, id), schema)).toEqual({ fields: { deadline: top, due_date: parent }, props: { priority: top } });
    expect(inheritedFrom(await readTask(t, top), schema)).toEqual({ fields: {}, props: {} });
  });

  it('[UI-44] [TREE-08] inheritedFrom: a task in a parent cycle inherits from nobody', async () => {
    const schema = await t.schema();
    const [x, y] = [t.storage.idFromString('own-values x'), t.storage.idFromString('own-values y')];
    const row = (id: string, title: string, parent: string, values = {}) => ({ table: 'task' as const, id, values: { title, status: 'open', order_key: 'a0', parent_id: parent, ...values } });
    await writtenElsewhere(t, [row(x, 'x', y, { deadline: '2026-10-20' }), row(y, 'y', x)]);
    const tasks = Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
    expect(inheritedFrom(tasks.y!, schema)).toEqual({ fields: {}, props: {} });
    expect(inheritedFrom(tasks.x!, schema)).toEqual({ fields: {}, props: {} });
  });
});

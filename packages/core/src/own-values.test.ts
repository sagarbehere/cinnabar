import { beforeEach, describe, expect, it } from 'vitest';
import { holdsOwn, ownValues } from './own-values';
import { addMockProperties, optionId, readTask, testCore, type TestCore } from './testing';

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
});

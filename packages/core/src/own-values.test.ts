import { beforeEach, describe, expect, it } from 'vitest';
import { changedOwnValues, followParentText, holdsOwn, inheritedFrom, ownValues, parentFlags } from './own-values';
import { updateProperty } from './operations/properties';
import { setInherited } from './operations/settings';
import {
  addMockProperties,
  liveTasks,
  optionId,
  readTask,
  runOp,
  testCore,
  writtenElsewhere,
  type TestCore,
} from './testing';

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
    const id = await t.task({
      title: 'Pack',
      parentId: parent,
      do_date: '2026-10-02',
      someday: false,
      tags: ['home'],
      props: { priority: p1, context: [laptop], urgent: false },
    });
    const task = await readTask(t, id);
    expect(task).toMatchObject({ due_date: '2026-10-05', inbox: false }); // its due date inherited; [DATA-63] created with a do date, so processed
    expect(ownValues(task, schema)).toEqual({
      tags: ['home'],
      do_date: '2026-10-02',
      someday: false,
      inbox: false,
      props: { priority: p1, context: [laptop], urgent: false },
    });
  });

  it('[UI-44] holdsOwn: a built-in by name, a property by key', () => {
    const own = { tags: [], do_date: '2026-10-02', someday: false, props: { urgent: false } };
    expect(['do_date', 'due_date', 'someday', 'inbox', 'urgent', 'priority'].filter((f) => holdsOwn(own, f))).toEqual([
      'do_date',
      'someday',
      'urgent',
    ]);
  });

  it('[UI-44] inheritedFrom: a value from the parent or a grandparent names that task; an own value names none', async () => {
    const priority = (await t.schema()).properties.find((p) => p.key === 'priority')!;
    await runOp(t, updateProperty, { id: priority.id, edit: { inherited: true } });
    const schema = await t.schema();
    const p1 = optionId(schema, 'priority', 'P1');
    const top = await t.task({ title: 'Trip', deadline: '2026-10-20', props: { priority: p1 } });
    const parent = await t.task({ title: 'Bags', parentId: top, due_date: '2026-10-05', someday: true, inbox: true }); // asked for with Someday ([DATA-63]), so held, and its own
    const id = await t.task({ title: 'Pack', parentId: parent, someday: false });
    expect(inheritedFrom(await readTask(t, id), schema)).toEqual({
      fields: { deadline: top, due_date: parent, inbox: parent },
      props: { priority: top },
    });
    expect(inheritedFrom(await readTask(t, top), schema)).toEqual({ fields: {}, props: {} });
  });

  it('[UI-44] [TREE-08] inheritedFrom: a task in a parent cycle inherits from nobody', async () => {
    const schema = await t.schema();
    const [x, y] = [t.storage.idFromString('own-values x'), t.storage.idFromString('own-values y')];
    const row = (id: string, title: string, parent: string, values = {}) => ({
      table: 'task' as const,
      id,
      values: { title, status: 'open', order_key: 'a0', parent_id: parent, ...values },
    });
    await writtenElsewhere(t, [row(x, 'x', y, { deadline: '2026-10-20' }), row(y, 'y', x)]);
    const tasks = Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
    expect(inheritedFrom(tasks.y!, schema)).toEqual({ fields: {}, props: {} });
    expect(inheritedFrom(tasks.x!, schema)).toEqual({ fields: {}, props: {} });
  });
});

describe('what following the parent gives (ADR 151)', () => {
  it('[UI-44] the nearest ancestor’s value and its id, also while the task holds its own; none for a top-level task', async () => {
    const t = await testCore();
    const trip = await t.task({ title: 'Trip', someday: true, inbox: true }); // [DATA-63] the Inbox asked for with Someday stays
    const pack = await t.task({ title: 'Pack', parentId: trip, someday: false }); // holds its own No
    const socks = await t.task({ title: 'Socks', parentId: pack }); // follows Pack, which holds No
    const tickets = await t.task({ title: 'Tickets', parentId: trip, inbox: true });
    expect(parentFlags(await readTask(t, trip))).toEqual({ inbox: { value: false }, someday: { value: false } });
    expect(parentFlags(await readTask(t, pack)).someday).toEqual({ value: true, from: trip }); // its own No aside
    expect(parentFlags(await readTask(t, socks)).someday).toEqual({ value: false, from: pack });
    expect(parentFlags(await readTask(t, tickets))).toEqual({
      inbox: { value: true, from: trip },
      someday: { value: true, from: trip },
    });
  });

  it('[UI-44] a flag not inherited (its setting off) has nothing to follow: no, from nowhere, though an ancestor holds yes', async () => {
    const t = await testCore();
    const trip = await t.task({ title: 'Trip', someday: true });
    const pack = await t.task({ title: 'Pack', parentId: trip });
    await runOp(t, (tx, ctx) => setInherited(tx, ctx, { field: 'someday', inherited: false }), undefined);
    expect(parentFlags(await readTask(t, pack)).someday).toEqual({ value: false });
  });

  it('[UI-44] [UI-51] the choice’s words: the parent’s value, "Not set (no)" with none, and just "As parent" for several tasks', () => {
    expect(followParentText({ value: true, from: 'a' })).toBe('As parent (yes)');
    expect(followParentText({ value: false, from: 'a' })).toBe('As parent (no)');
    expect(followParentText({ value: false })).toBe('Not set (no)');
    expect(followParentText(null)).toBe('As parent');
  });
});

describe('what a writer of own values writes (R-128, ADR 126 decision 4)', () => {
  it('[DATA-31] each own value that differs by value: a value gone is cleared, an equal list is no change, tags as a set', () => {
    const was = {
      tags: ['home', 'work'],
      inbox: true,
      do_date: '2026-10-01',
      props: { context: ['o-laptop', 'o-phone'], energy: 'high' },
    };
    const now = {
      tags: ['work', 'calls'],
      inbox: true,
      due_date: '2026-10-09',
      props: { context: ['o-laptop', 'o-phone'] },
    };
    expect(changedOwnValues(was, now)).toEqual({
      flags: [],
      dates: { do_date: null, due_date: '2026-10-09' },
      tags: { add: ['calls'], remove: ['home'] },
      props: [['energy', null]],
    });
  });

  it('[CMD-44] [DATA-46] a time typed with a date is written; a date changed alone keeps the time it carries (Q-N); a time gone is cleared (R-386)', () => {
    const was = {
      tags: [],
      props: {},
      due_date: '2026-10-01',
      due_time: '09:00',
      do_date: '2026-10-01',
      do_time: '08:00',
      deadline: '2026-10-01',
      deadline_time: '10:00',
    };
    const now = {
      tags: [],
      props: {},
      due_date: '2026-10-02',
      due_time: '17:00',
      do_date: '2026-10-03',
      do_time: '08:00',
      deadline: '2026-10-04',
    };
    expect(changedOwnValues(was, now).dates).toEqual({
      due_date: '2026-10-02',
      due_time: '17:00',
      do_date: '2026-10-03',
      deadline: '2026-10-04',
      deadline_time: null,
    });
  });
});

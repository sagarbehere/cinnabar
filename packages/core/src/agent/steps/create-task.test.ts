// [AGENT-10] `create_task`'s step, through the agent's runner as the tool runs it: each field read by its own reader, or
// one quick-entry line; refusals write nothing; a dry run reads without writing.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { parseFilter } from '@cinnabar/filter';
import { builtinViewId } from '../../ids';
import { createView } from '../../operations/views';
import { seedNewAccount } from '../../views';
import { readTaskAsRead } from '../../task-as-read';
import {
  addMockProperties,
  createTestCore,
  homeZoneSet,
  readTask,
  runOp,
  storedRows,
  type TestCore,
} from '../../testing';
import { createAgentRunner, type AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'capture', ceiling: 100 };

/** An account with the fixture's properties and a home time zone, its runner (core's own steps) started. */
async function setUp() {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
  await homeZoneSet(t, 'Europe/Berlin');
  const runner = createAgentRunner({ storage: t.storage, clock: t.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  const create = (input: Parameters<typeof runner.step<'create_task'>>[2]) =>
    runner.step(hermes, { tool: 'create_task' }, input);
  return { t, runner, create };
}
const tasks = async (t: TestCore) => (await storedRows(t, 'task')).length;

describe('[AGENT-10] create_task', () => {
  it('[AGENT-10] reads each date with its time by the picker’s reader, a select by its label; says what it read; signs as its token', async () => {
    const { t, create } = await setUp();
    const r = await create({
      title: 'Call the plumber',
      due_date: 'fri 5pm',
      tags: ['home'],
      props: { priority: 'P1' },
    });
    if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
    const [id] = r.changed.tasks;
    const task = await readTask(t, id!);
    expect(task).toMatchObject({
      title: 'Call the plumber',
      due_date: '2026-10-02',
      due_time: '17:00',
      tags: ['home'],
    });
    expect(task.created_by).toBe('agent:Hermes');
    expect(JSON.stringify(await readTaskAsRead(t.ctx, await t.schema(), id!))).toContain('P1');
    expect(r.made).toMatchObject({
      read: { title: 'Call the plumber', fields: { due_date: '2026-10-02', due_time: '17:00', tags: ['home'] } },
    });
  });

  it('[AGENT-10] a phrase its field’s reader can’t read is refused naming the field, nothing written', async () => {
    const { t, create } = await setUp();
    const before = await tasks(t);
    expect(await create({ title: 'A', do_date: 'sometime soon' })).toMatchObject({
      kind: 'refused',
      reason: 'input',
      text: '“sometime soon” isn’t a date for do_date.',
    });
    expect(await create({ title: 'A', due_date: '5pm' })).toMatchObject({
      reason: 'input',
      text: expect.stringContaining('names no day'),
    });
    expect(await create({ title: 'A', repeat: 'now and then' })).toMatchObject({ reason: 'input' });
    expect(await create({ title: 'A', props: { priority: 'P9' } })).toMatchObject({ reason: 'input' });
    expect(await tasks(t)).toBe(before);
  });

  it('[AGENT-10] [CMD-60] takes a repeat phrase, its time with it, as quick entry reads one', async () => {
    const { t, create } = await setUp();
    const r = await create({ title: 'Water ferns', repeat: 'every mon 9am' });
    if (r.kind !== 'done') throw new Error('refused');
    const task = await readTask(t, r.changed.tasks[0]!);
    expect(task.recurrence).not.toBeNull();
    expect(r.made).toMatchObject({ read: { fields: { repeat: 'every mon 09:00' } } });
  });

  it('[AGENT-10] [CMD-36] one quick-entry line, read whole; a line with a title or other fields, or neither, refused', async () => {
    const { t, create } = await setUp();
    const r = await create({ line: 'Call mum tomorrow #family' });
    if (r.kind !== 'done') throw new Error('refused');
    expect(await readTask(t, r.changed.tasks[0]!)).toMatchObject({ title: 'Call mum', tags: ['family'] });
    expect(r.made).toMatchObject({ read: { title: 'Call mum', fields: { tags: ['family'] } } });
    for (const input of [{ line: 'x', title: 'x' }, { line: 'x', tags: ['a'] }, {}])
      expect(await create(input)).toMatchObject({ kind: 'refused', reason: 'input' });
  });

  it('[AGENT-10] [VIEW-13] a top-level task goes to the Inbox unless the call says otherwise; in a view, its rules fill it in', async () => {
    const { t, create } = await setUp();
    const plain = await create({ title: 'Plain' });
    const outside = await create({ title: 'Outside', inbox: false });
    const today = await create({ title: 'Today’s', view_id: builtinViewId(t.ctx, 'today') });
    if (plain.kind !== 'done' || outside.kind !== 'done' || today.kind !== 'done') throw new Error('refused');
    expect((await readTask(t, plain.changed.tasks[0]!)).inbox).toBe(true);
    expect((await readTask(t, outside.changed.tasks[0]!)).inbox).toBe(false);
    expect((await readTask(t, today.changed.tasks[0]!)).do_date).toBe(FIXTURE_TODAY);
  });
});

describe('[AGENT-10] create_task’s fields and places', () => {
  it('[AGENT-10] reads each date by its picker’s reader; every kind of property value by its editor’s, said back as its editor shows it', async () => {
    const { t, create } = await setUp();
    const r = await create({
      title: 'Pack',
      do_date: 'tomorrow',
      deadline: 'oct 5 9:30am',
      props: { context: ['Laptop', 'Phone'], waiting_on: 'Sam', urgent: 'yes', priority: 'P3' },
    });
    if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
    expect(await readTask(t, r.changed.tasks[0]!)).toMatchObject({
      do_date: '2026-09-28',
      deadline: '2026-10-05',
      deadline_time: '09:30',
    });
    expect(r.made).toMatchObject({
      read: { fields: { props: { context: 'Laptop, Phone', waiting_on: 'Sam', urgent: 'yes', priority: 'P3' } } },
    });
  });

  it('[AGENT-10] [VIEW-13] under a parent it inherits; placed after or before a sibling; a place that isn’t there refused', async () => {
    const { t, create } = await setUp();
    const parent = await t.task({ title: 'Trip', tags: ['travel'] });
    const [a, b] = [await t.task({ title: 'A' }), await t.task({ title: 'B' })];
    const sub = await create({ title: 'Book train', parent_id: parent });
    if (sub.kind !== 'done') throw new Error('refused');
    expect(await readTask(t, sub.changed.tasks[0]!)).toMatchObject({ parent_id: parent });
    const between = await create({ title: 'Between', after: a, inbox: false });
    if (between.kind !== 'done') throw new Error('refused');
    const key = async (id: string) => (await readTask(t, id)).order_key as string;
    const at = await key(between.changed.tasks[0]!);
    expect(at > (await key(a)) && at < (await key(b))).toBe(true);
    const before = await tasks(t);
    for (const input of [
      { title: 'X', after: a, before: b },
      { title: 'X', parent_id: 'no-such-task' },
      { title: 'X', view_id: 'no-such-view' },
    ])
      expect(await create(input)).toMatchObject({ kind: 'refused', reason: 'input' });
    expect(await tasks(t)).toBe(before);
  });

  it('[AGENT-10] [CMD-20] in a view that can’t hold tasks it goes to the Inbox instead, as the app’s entry row sends it', async () => {
    const { t, create } = await setUp();
    const parsed = parseFilter('open & title contains "bank"', { properties: [] }); // no rule a new task can be made to meet
    if (!parsed.ok) throw new Error(parsed.error.message);
    const bank = await runOp(t, createView, { name: 'Mentions the bank', filter: parsed.filter, pinned: false });
    const r = await create({ title: 'Call the plumber', view_id: bank });
    if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
    expect(r.made).toMatchObject({ kind: 'created', inboxInstead: true });
    expect((await readTask(t, r.changed.tasks[0]!)).inbox).toBe(true);
  });

  it('[AGENT-10] [CMD-36] a line may go under a parent; a line that leaves no title makes nothing', async () => {
    const { t, create } = await setUp();
    const parent = await t.task({ title: 'Trip' });
    const r = await create({ line: 'Book train fri', parent_id: parent });
    if (r.kind !== 'done') throw new Error('refused');
    expect(await readTask(t, r.changed.tasks[0]!)).toMatchObject({
      title: 'Book train',
      parent_id: parent,
      do_date: '2026-10-02',
    });
    const before = await tasks(t);
    expect(await create({ line: 'tomorrow #home' })).toMatchObject({ kind: 'refused', reason: 'input' });
    expect(await tasks(t)).toBe(before);
  });
});

describe('[AGENT-27] create_task’s dry run', () => {
  it('[AGENT-10] [AGENT-27] answers what the call would read, writing nothing; its preset and zone checked first', async () => {
    const { t, runner } = await setUp();
    const before = await tasks(t);
    expect(await runner.preview(hermes, 'create_task', { line: 'Pay rent fri' })).toMatchObject({
      title: 'Pay rent',
      fields: { do_date: '2026-10-02' },
    });
    expect(await runner.preview(hermes, 'create_task', { title: 'A', do_date: 'whenever' })).toMatchObject({
      reason: 'input',
    });
    expect(await runner.preview(hermes, 'create_task', { title: 'A', parent_id: 'no-such-task' })).toMatchObject({
      reason: 'input',
      text: 'There is no task no-such-task (for parent_id) outside the Trash.',
    });
    expect(await runner.preview({ ...hermes, preset: 'look' }, 'create_task', { title: 'A' })).toMatchObject({
      reason: 'preset',
    });
    expect(await tasks(t)).toBe(before);
  });
});

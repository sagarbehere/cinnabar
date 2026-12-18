// [AGENT-10] `create_task`'s step, through the agent's runner as the tool runs it: each field read by its own reader, or
// one quick-entry line; refusals write nothing; a dry run reads without writing.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { parseFilter, PROPERTY_TYPES } from '@cinnabar/filter';
import { builtinViewId } from '../../ids';
import { createProperty } from '../../operations/properties';
import { createView } from '../../operations/views';
import { propertyByKey } from '../../query';
import { formatValue } from '../../values';
import { seedNewAccount } from '../../views';
import { readTaskAsRead } from '../../task-as-read';
import {
  addMockProperties,
  createTestCore,
  EDITOR_PHRASES,
  startedAgentRunner,
  readTask,
  runOp,
  storedRows,
  type TestCore,
} from '../../testing';
import type { AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'capture', ceiling: 100 };

/** An account with the fixture's properties and a home time zone, its runner (core's own steps) started. */
async function setUp() {
  const t = createTestCore();
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
  const runner = await startedAgentRunner(t);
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

  it('[AGENT-10] [DATA-68] a title or a line with a line break or a tab is stored, read back and answered on one line', async () => {
    const { t, create } = await setUp();
    for (const input of [{ title: 'line one\nline two\ttab  ' }, { line: 'line one\nline two\ttab' }]) {
      const r = await create(input);
      if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
      expect((await readTask(t, r.changed.tasks[0]!)).title).toBe('line one line two tab');
      expect(r.label).toBe('New task “line one line two tab”');
      expect(r.made).toMatchObject({ read: { title: 'line one line two tab' } });
    }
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

describe('[AGENT-10] [PROP-27] create_task’s date property', () => {
  /** An account with a date property, Review. */
  async function withReview() {
    const s = await setUp();
    await runOp(s.t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    return s;
  }
  const review = async (t: TestCore, id: string) => {
    const task = await readTask(t, id);
    return [task.review, task.review__time ?? null];
  };

  it('[AGENT-10] [PROP-27] a date property’s value is read by the date picker’s reader, a day with its time or alone', async () => {
    const { t, create } = await withReview();
    for (const [phrase, stored] of [
      ['fri', ['2026-10-02', null]],
      ['fri 5pm', ['2026-10-02', '17:00']],
      ['2026-12-11 17:00', ['2026-12-11', '17:00']],
    ] as const) {
      const r = await create({ title: 'Review the plan', props: { review: phrase } });
      if (r.kind !== 'done') throw new Error(`refused ${phrase}: ${JSON.stringify(r)}`);
      expect(await review(t, r.changed.tasks[0]!)).toEqual(stored);
      expect(r.made).toMatchObject({ read: { fields: { props: { review: stored.filter(Boolean).join(' ') } } } });
    }
  });

  it('[AGENT-10] [PROP-27] what the date picker can’t read, or a time naming no day, is refused naming the property, nothing written', async () => {
    const { t, create } = await withReview();
    const before = await tasks(t);
    expect(await create({ title: 'A', props: { review: 'whenever' } })).toMatchObject({
      reason: 'input',
      text: '“whenever” isn’t a date for review.',
    });
    expect(await create({ title: 'A', props: { review: '5pm' } })).toMatchObject({
      reason: 'input',
      text: '“5pm” names no day for review: give one with the time, as “today 5pm”.',
    });
    expect(await tasks(t)).toBe(before);
  });

  it('[AGENT-10] [PROP-27] a line setting a date property with its time is answered with the value as stored, its dry run alike', async () => {
    const { t, runner, create } = await withReview();
    const line = 'Call Bob /review fri 5pm';
    expect(await runner.preview(hermes, 'create_task', { line })).toMatchObject({
      fields: { props: { review: '2026-10-02 17:00' } },
    });
    const r = await create({ line });
    if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
    expect(await review(t, r.changed.tasks[0]!)).toEqual(['2026-10-02', '17:00']);
    expect(r.made).toMatchObject({ read: { title: 'Call Bob', fields: { props: { review: '2026-10-02 17:00' } } } });
  });

  it('[AGENT-10] [PROP-20] every property type: the phrase its editor takes is taken, and the answer says the value as stored', async () => {
    const { t, create } = await setUp();
    const options = { select: ['P1', 'P2'], multi_select: ['Laptop', 'Phone'] } as Record<string, string[]>;
    for (const type of PROPERTY_TYPES)
      await runOp(t, createProperty, {
        key: `p_${type}`,
        name: `P ${type}`,
        type,
        ...(options[type] ? { options: options[type].map((label) => ({ label })) } : {}),
      });
    const schema = await t.schema();
    for (const type of PROPERTY_TYPES) {
      const key = `p_${type}`;
      const r = await create({ title: type, props: { [key]: EDITOR_PHRASES[type] } });
      if (r.kind !== 'done') throw new Error(`refused ${type}: ${JSON.stringify(r)}`);
      const task = await readTask(t, r.changed.tasks[0]!);
      const p = propertyByKey(schema, key, { flagged: false });
      const stored =
        type === 'date' ? `${String(task[key])} ${String(task[`${key}__time`])}` : formatValue(p, task[key], 'edit');
      expect([type, r.made && 'read' in r.made ? r.made.read?.fields.props : null]).toEqual([type, { [key]: stored }]);
    }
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

describe('[AGENT-10] [DATA-69] create_task makes a reminder (ADR 260)', () => {
  it('[AGENT-10] [DATA-69] a reminder placed under a parent, after a sibling or in a view, as a task is; a place that isn’t there refused', async () => {
    const { t, create } = await setUp();
    const parent = await t.task({ title: 'Family' });
    const sibling = await t.task({ title: 'Call mum', parentId: parent });
    const r = await create({ title: 'Mum’s birthday', kind: 'reminder', parent_id: parent, after: sibling });
    if (r.kind !== 'done') throw new Error(`refused: ${JSON.stringify(r)}`);
    const made = await readTask(t, r.changed.tasks[0]!);
    expect(made).toMatchObject({ kind: 'reminder', parent_id: parent });
    expect((made.order_key as string) > ((await readTask(t, sibling)).order_key as string)).toBe(true);
    expect(r.made).toMatchObject({ read: { fields: { kind: 'reminder', parent_id: parent } } });
    const inToday = await create({ title: 'Dentist', kind: 'reminder', view_id: builtinViewId(t.ctx, 'today') });
    if (inToday.kind !== 'done') throw new Error('refused');
    expect(await readTask(t, inToday.changed.tasks[0]!)).toMatchObject({ kind: 'reminder', do_date: FIXTURE_TODAY });
    // a kind given never stands for a refusal: a missing place is still refused, nothing written
    const before = await tasks(t);
    expect(await create({ title: 'X', kind: 'reminder', parent_id: 'no-such-task' })).toMatchObject({
      kind: 'refused',
      reason: 'input',
      text: 'There is no task no-such-task (for parent_id) outside the Trash.',
    });
    expect(await tasks(t)).toBe(before);
  });

  it('[AGENT-10] [DATA-69] a kind beside a line, which has no word for it (decision 8); the dry run answers what was read, not the input', async () => {
    const { t, runner, create } = await setUp();
    expect(await runner.preview(hermes, 'create_task', { line: 'Dentist fri 4pm', kind: 'reminder' })).toEqual({
      title: 'Dentist',
      fields: { do_date: '2026-10-02', do_time: '16:00', kind: 'reminder' },
    });
    const r = await create({ line: 'Dentist fri 4pm', kind: 'reminder' });
    if (r.kind !== 'done') throw new Error('refused');
    expect(await readTask(t, r.changed.tasks[0]!)).toMatchObject({ title: 'Dentist', kind: 'reminder' });
    // a task's kind is stored as none, never `task` (ADR 260 decision 14)
    const plain = await create({ title: 'Call plumber', kind: 'task' });
    if (plain.kind !== 'done') throw new Error('refused');
    expect((await storedRows(t, 'task', { id: plain.changed.tasks[0]! }))[0]?.kind).toBeNull();
  });
});

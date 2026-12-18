// [AGENT-23] [AGENT-16] [AGENT-12] `update_task`'s step, through the agent's runner as the tool runs it: each field set
// against what was read for it, a stale one refusing the whole call and keeping nothing; dates by phrase, written as the
// picker writes them; lists by delta; notes appended; a repeat alone.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { taskFieldsAsRead } from '../../operations/if-unchanged';
import { createProperty } from '../../operations/properties';
import { readTaskAsRead } from '../../task-as-read';
import { seedNewAccount } from '../../views';
import {
  addMockProperties,
  createTestCore,
  fixedClock,
  startedAgentRunner,
  optionId,
  readTask,
  runOp,
  storedRows,
  writtenElsewhere,
} from '../../testing';
import type { AgentToken } from '../runner';
import type { UpdateTaskInput } from './update-task';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };

async function setUp() {
  const t = createTestCore({ clock: fixedClock(FIXTURE_TODAY, 'Europe/Berlin') }); // the home zone's, as get_task reads
  await seedNewAccount(t.ctx);
  await addMockProperties(t);
  const runner = await startedAgentRunner(t);
  const update = (input: UpdateTaskInput, requestId?: string) =>
    runner.step(hermes, { tool: 'update_task', ...(requestId === undefined ? {} : { requestId }) }, input);
  /** A field of a task as `get_task` reads it: what the model echoes as expected. */
  const read = async (id: string) => {
    const r = await readTaskAsRead(t.ctx, await t.schema(), id);
    if (r.kind !== 'task') throw new Error(r.kind);
    return taskFieldsAsRead(r.task);
  };
  return { t, update, read };
}

describe('[AGENT-23] update_task', () => {
  it('[AGENT-23] sets the fields read as they still are, signed as its token, in the app’s words', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const r = await update({ ids: [id], title: 'Call dad', expected: { [id]: { title: (await read(id)).title } } });
    expect(r).toMatchObject({ kind: 'done', label: 'Rename', changed: { tasks: [id] } });
    expect(await readTask(t, id)).toMatchObject({ title: 'Call dad', updated_by: 'agent:Hermes' });
  });

  it('[AGENT-23] [DATA-68] a title set with another field is quoted in the answer as it is stored, on one line', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const was = await read(id);
    const r = await update({
      ids: [id],
      title: 'line one\nline two  ',
      notes: 'ring after six',
      expected: { [id]: { title: was.title, notes: was.notes } },
    });
    if (r.kind !== 'done') throw new Error(JSON.stringify(r));
    expect(r.label).toContain('“line one line two”');
    expect(JSON.stringify(r)).not.toContain('line one\\n');
  });

  it('[AGENT-23] [AGENT-27] a field changed since it was read refuses the call, nothing written or kept; read again, the same request_id goes through', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Call mum', due_date: '2026-09-28' });
    const before = await read(id);
    await writtenElsewhere(t, 'task', id, { title: 'Call mum and dad' }); // the phone, meanwhile
    const call = (e: Record<string, unknown>) =>
      update({ ids: [id], title: 'Ring mum', due_date: 'fri', expected: { [id]: e } }, 'r1');
    const stale = await call({ title: before.title, due_date: before.due_date });
    expect(stale).toMatchObject({
      kind: 'refused',
      reason: 'stale',
      stale: [{ id, field: 'title', current: 'Call mum and dad' }],
    });
    expect(await readTask(t, id)).toMatchObject({ title: 'Call mum and dad', due_date: '2026-09-28' });
    const now = await read(id);
    expect(await call({ title: now.title, due_date: now.due_date })).toMatchObject({ kind: 'done' });
    expect(await readTask(t, id)).toMatchObject({ title: 'Ring mum', due_date: '2026-10-02' });
  });

  it('[AGENT-23] [DATA-46] [DATA-47] a date by its picker’s phrase: a day keeps the time, a time keeps the day, both set both, none clears', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Call', due_date: '2026-09-28', due_time: '09:00' });
    const set = async (due_date: string | null) =>
      update({ ids: [id], due_date, expected: { [id]: { due_date: (await read(id)).due_date } } });
    await set('fri');
    expect(await readTask(t, id)).toMatchObject({ due_date: '2026-10-02', due_time: '09:00' });
    await set('5pm');
    expect(await readTask(t, id)).toMatchObject({ due_date: '2026-10-02', due_time: '17:00' });
    await set('tomorrow 8am');
    expect(await readTask(t, id)).toMatchObject({ due_date: '2026-09-28', due_time: '08:00' });
    await set(null);
    expect(await readTask(t, id)).toMatchObject({ due_date: null, due_time: null });
    const none = await t.task({ title: 'Undated' });
    await update({ ids: [none], do_date: '5pm', expected: { [none]: { do_date: null } } });
    expect(await readTask(t, none)).toMatchObject({ do_date: FIXTURE_TODAY, do_time: '17:00' }); // today's, as the picker's hint says
    expect(await update({ ids: [id], due_date: 'whenever', expected: { [id]: { due_date: null } } })).toMatchObject({
      reason: 'input',
      text: '“whenever” isn’t a date for due_date.',
    });
  });

  it('[AGENT-16] tags and a multi-select by delta, by label, with no expected value; a whole list refused naming the delta form', async () => {
    const { t, update } = await setUp();
    const id = await t.task({ title: 'Plan trip', tags: ['home'] });
    const r = await update({
      ids: [id],
      tags: { add: ['travel'], remove: ['home'] },
      props: { context: { add: ['Phone'] } },
    });
    expect(r).toMatchObject({ kind: 'done' });
    const task = await readTask(t, id);
    expect(task.tags).toEqual(['travel']);
    expect(JSON.stringify(task)).toContain(optionId(await t.schema(), 'context', 'Phone'));
    // an error of the operation is the caller's: the service answers it as a refusal of the input ([AGENT-27])
    for (const bad of [{ tags: ['x'] as never }, { props: { context: 'Phone' } }])
      await expect(update({ ids: [id], ...bad })).rejects.toThrow('with { add, remove }: a whole list');
    expect(await update({ ids: [id], props: { context: { add: ['Nowhere'] } } })).toMatchObject({ reason: 'input' });
  });

  it('[AGENT-23] a select’s value by its label, against what was read; null clears it', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Plan trip' });
    const props = async () => ({ priority: (await read(id))['props.priority'] ?? null });
    await update({ ids: [id], props: { priority: 'P1' }, expected: { [id]: { props: await props() } } });
    const p1 = optionId(await t.schema(), 'priority', 'P1');
    expect(JSON.stringify(await readTask(t, id))).toContain(p1);
    await update({ ids: [id], props: { priority: null }, expected: { [id]: { props: await props() } } });
    expect(JSON.stringify(await readTask(t, id))).not.toContain(p1);
  });

  it('[AGENT-23] [PROP-27] [DATA-47] a date property’s value by the date picker’s reader, written as the picker writes it; null clears it', async () => {
    const { t, update, read } = await setUp();
    await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    const id = await t.task({ title: 'Plan trip' });
    const set = async (phrase: string | null) =>
      update({
        ids: [id],
        props: { review: phrase },
        expected: { [id]: { props: { review: (await read(id))['props.review'] ?? null } } },
      });
    const stored = async () => {
      const task = await readTask(t, id);
      return [task.review ?? null, task.review__time ?? null];
    };
    expect(await set('6pm')).toMatchObject({ kind: 'done' }); // a time alone, on a task without a day: today's
    expect(await stored()).toEqual([FIXTURE_TODAY, '18:00']);
    await set('fri'); // a day alone keeps the time
    expect(await stored()).toEqual(['2026-10-02', '18:00']);
    await set('tomorrow 9am');
    expect(await stored()).toEqual(['2026-09-28', '09:00']);
    await set(null);
    expect(await stored()).toEqual([null, null]);
  });

  it('[AGENT-23] a value its reader can’t read is refused naming the property, the value quoted once as given', async () => {
    const { t, update } = await setUp();
    await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
    const id = await t.task({ title: 'Plan trip' });
    expect(await update({ ids: [id], props: { review: 'whenever' } })).toMatchObject({
      text: '“whenever” isn’t a date for review.',
    });
    expect(await update({ ids: [id], props: { estimate: 'soon' } })).toMatchObject({
      text: '“soon” isn’t a value estimate can hold.',
    });
    expect(await update({ ids: [id], props: { context: { add: ['Nowhere'] } } })).toMatchObject({
      text: '“Nowhere” isn’t a value context can hold.',
    });
  });

  it('[AGENT-23] notes_append adds a line to each task’s notes with no expected value; never with notes or a repeat', async () => {
    const { t, update } = await setUp();
    const [a, b] = [await t.task({ title: 'A', notes: 'Ask about the boiler' }), await t.task({ title: 'B' })];
    expect(await update({ ids: [a, b], notes_append: 'Called on Friday' })).toMatchObject({
      kind: 'done',
      label: 'Edit notes',
    });
    expect((await readTask(t, a)).notes).toBe('Ask about the boiler\nCalled on Friday');
    expect((await readTask(t, b)).notes).toBe('Called on Friday');
    await expect(update({ ids: [a], notes: 'x', notes_append: 'y', expected: { [a]: {} } })).rejects.toThrow(
      'Give notes or notes_append, one of them.',
    );
    await expect(update({ ids: [a], notes_append: 'y', repeat: 'every day' })).rejects.toThrow(
      'Set a repeat in a call of its own, without other fields.',
    );
  });

  it('[AGENT-23] [UI-104] a repeat alone, answered in the repeat’s words; with another field refused, nothing written', async () => {
    const { t, update } = await setUp();
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    expect(await update({ ids: [id], repeat: 'every day', expected: { [id]: { repeat: null } } })).toMatchObject({
      kind: 'done',
      label: 'Set repeat',
    });
    await expect(
      update({
        ids: [id],
        repeat: null,
        title: 'Water',
        expected: { [id]: { repeat: { phrase: 'every day', state: 'moves' }, title: 'Water plants' } },
      }),
    ).rejects.toThrow('Set a repeat in a call of its own, without other fields.');
    expect(await readTask(t, id)).toMatchObject({ title: 'Water plants' });
  });

  it('[AGENT-23] a set field without its read value, or a call setting nothing, is refused, nothing kept', async () => {
    const { t, update } = await setUp();
    const id = await t.task({ title: 'A' });
    await expect(update({ ids: [id], title: 'B' })).rejects.toThrow('needs the value you read for title');
    expect(await update({ ids: [id] })).toMatchObject({ reason: 'input', text: 'Give update_task a field to set.' });
    expect(await storedRows(t, '_agent_step')).toEqual([]);
  });
});

describe('[AGENT-23] [DATA-69] update_task sets the kind (ADR 260)', () => {
  it('[AGENT-23] [DATA-69] the kind against what was read: a task becomes a reminder and back; changed since, refused', async () => {
    const { t, update, read } = await setUp();
    const id = await t.task({ title: 'Dentist' });
    expect((await read(id)).kind).toBe('task');
    const r = await update({ ids: [id], kind: 'reminder', expected: { [id]: { kind: 'task' } } });
    expect(r).toMatchObject({ kind: 'done', label: 'Kind → reminder', changed: { tasks: [id] } });
    expect((await readTask(t, id)).kind).toBe('reminder');
    expect(await update({ ids: [id], kind: 'task', expected: { [id]: { kind: 'task' } } })).toMatchObject({
      kind: 'refused',
      reason: 'stale',
      stale: [{ id, field: 'kind', current: 'reminder' }],
    });
    expect(await update({ ids: [id], kind: 'task', expected: { [id]: { kind: 'reminder' } } })).toMatchObject({
      kind: 'done',
      label: 'Kind → task',
    });
    expect((await storedRows(t, 'task', { id }))[0]?.kind).toBeNull(); // a task's kind is none (decision 14)
  });
});

// [AGENT-23] [AGENT-16] [AGENT-12] `update_task` as the service serves it: its schema held to core's input both ways, a
// stale edit answered with each field's value now, a whole list and a status refused in words naming what to send.
import { readTaskAsRead, type UpdateTaskInput } from '@cinnabar/core/agent';
import { readTask, writtenElsewhere } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { dataOf, servedAccount, tokenEntry } from '../testing';
import { UPDATE_TASK, type UPDATE_TASK_INPUT } from './update-task';

async function setUp() {
  const { t, call } = await servedAccount({ token: tokenEntry('Hermes', { preset: 'assistant' }), zone: 'UTC' });
  const title = async (id: string) => {
    const r = await readTaskAsRead(t.ctx, await t.schema(), id);
    if (r.kind !== 'task') throw new Error(r.kind);
    return r.task.title;
  };
  return { t, call: (args: Record<string, unknown>) => call('update_task', args), title };
}
const issues = (args: Record<string, unknown>) =>
  JSON.stringify(UPDATE_TASK.definition.input.safeParse(args).error?.issues);

describe('[AGENT-23] update_task, as served', () => {
  it('[AGENT-23] takes exactly the fields core’s step reads, besides its own request_id and the status it refuses', () => {
    type Taken = Omit<z.infer<typeof UPDATE_TASK_INPUT>, 'request_id' | 'status'>;
    expectTypeOf<keyof Taken>().toEqualTypeOf<keyof UpdateTaskInput>();
    expectTypeOf<Taken>().toExtend<UpdateTaskInput>();
  });

  it('[AGENT-23] [AGENT-24] sets a field read as it still is, answering in the app’s words', async () => {
    const { t, call, title } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const a = await call({ ids: [id], title: 'Call dad', expected: { [id]: { title: await title(id) } } });
    expect(dataOf(a)).toMatchObject({ label: 'Rename', changed: { tasks: [id] }, again: false });
    expect(a.ids).toEqual([id]);
    expect(await readTask(t, id)).toMatchObject({ title: 'Call dad', updated_by: 'agent:Hermes' });
  });

  it('[AGENT-23] [DATA-69] makes a task a reminder against the kind read; another kind refused (ADR 260)', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Dentist' });
    const a = await call({ ids: [id], kind: 'reminder', expected: { [id]: { kind: 'task' } } });
    expect(dataOf(a)).toMatchObject({ label: 'Kind → reminder', changed: { tasks: [id] } });
    expect((await readTask(t, id)).kind).toBe('reminder');
    expect(issues({ ids: [id], kind: 'note', expected: { [id]: { kind: 'task' } } })).toContain('kind');
  });

  it('[AGENT-23] a stale edit is a refusal the model can act on: each field’s value now, nothing written', async () => {
    const { t, call, title } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const read = await title(id);
    await writtenElsewhere(t, 'task', id, { title: 'Call mum and dad' });
    const a = await call({ ids: [id], title: 'Ring mum', expected: { [id]: { title: read } } });
    expect(a).toMatchObject({ refused: 'stale', result: { isError: true } });
    expect(dataOf(a)).toEqual({ refused: 'stale', stale: [{ id, field: 'title', current: 'Call mum and dad' }] });
    expect((await readTask(t, id)).title).toBe('Call mum and dad');
  });

  it('[AGENT-16] [AGENT-12] a whole list, or a status, is refused by the schema in words naming what to send', () => {
    expect(issues({ ids: ['a'], tags: ['home'] })).toContain('Change tags with { add, remove }');
    expect(issues({ ids: ['a'], props: { context: ['Phone'] } })).toContain(
      'Change a multi-select with { add, remove }',
    );
    expect(issues({ ids: ['a'], status: 'done' })).toContain('complete_task completes a task');
    expect(issues({ ids: ['a'], due: 'fri' })).toContain('due');
  });

  it('[AGENT-27] an error of the operation is a refusal of the input: a repeat with another field', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    const a = await call({
      ids: [id],
      repeat: 'every day',
      title: 'Water',
      expected: { [id]: { repeat: null, title: 'Water plants' } },
    });
    expect(a).toMatchObject({ refused: 'input', result: { isError: true } });
    expect(dataOf(a)).toEqual({ refused: 'input' });
  });
});

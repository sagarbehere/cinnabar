// [AGENT-10] `create_task` as the service serves it: its schema held to core's input both ways, what it read in every
// answer, a dry run writing nothing, a retry answering again.
import { type CreateTaskInput } from '@cinnabar/core/agent';
import { readTask, storedRows } from '@cinnabar/core/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { CREATE_TASK, type CREATE_TASK_INPUT } from './create-task';
import { dataOf, servedAccount, textOf, tokenEntry } from '../testing';

const capture = tokenEntry('Hermes', { preset: 'capture' });

/** An account with the mock properties, its home time zone UTC, create_task called as `capture`. */
async function setUp() {
  const { t, call } = await servedAccount({ token: capture, zone: 'UTC', properties: true });
  return { t, call: (args: Record<string, unknown>, token = capture) => call('create_task', args, token) };
}

describe('[AGENT-10] create_task, as served', () => {
  it('[AGENT-10] takes exactly the fields core’s step reads, besides its own dry_run and request_id', () => {
    type Taken = Omit<z.infer<typeof CREATE_TASK_INPUT>, 'dry_run' | 'request_id'>;
    expectTypeOf<keyof Taken>().toEqualTypeOf<keyof CreateTaskInput>();
    expectTypeOf<Taken>().toExtend<CreateTaskInput>();
  });

  it('[AGENT-10] [AGENT-24] makes the task and says what it read, field by field', async () => {
    const { t, call } = await setUp();
    const a = await call({ title: 'Call the plumber', due_date: 'fri 5pm', props: { priority: 'P2' } });
    expect(textOf(a).split('\n')[0]).toBe('Done, as one step: undo takes it back.');
    const d = dataOf(a);
    expect(d).toMatchObject({
      read: { title: 'Call the plumber', fields: { due_date: '2026-10-02', due_time: '17:00' } },
    });
    expect(d['dry_run']).toBe(false);
    const [id] = (d['changed'] as { tasks: string[] }).tasks;
    expect(await readTask(t, id!)).toMatchObject({ title: 'Call the plumber', created_by: 'agent:Hermes' });
    expect(a.ids).toEqual([id]);
  });

  it('[AGENT-10] a dry run says what it would read and writes nothing; a phrase it can’t read is a refusal', async () => {
    const { call } = await setUp();
    const dry = await call({ line: 'Pay rent fri #home', dry_run: true });
    expect(textOf(dry).split('\n')[0]).toBe('A dry run: this is what the call would read; nothing was written.');
    expect(dataOf(dry)).toMatchObject({
      dry_run: true,
      step_id: null,
      read: { title: 'Pay rent', fields: { tags: ['home'] } },
    });
    expect(await call({ title: 'A', due_date: 'whenever' })).toMatchObject({
      refused: 'input',
      result: { isError: true },
    });
    expect(await call({ title: 'A', due_date: 'whenever', dry_run: true })).toMatchObject({ refused: 'input' });
  });

  it('[AGENT-26] a retry answers again without writing; what was read isn’t kept', async () => {
    const { t, call } = await setUp();
    const first = dataOf(await call({ title: 'Once', request_id: 'r1' }));
    const again = dataOf(await call({ title: 'Once', request_id: 'r1' }));
    expect(again).toMatchObject({ step_id: first['step_id'], again: true, read: null });
    expect((await storedRows(t, 'task')).filter((r) => r['title'] === 'Once')).toHaveLength(1);
  });

  it('[AGENT-10] refuses a field it doesn’t take, naming it', () => {
    const parsed = CREATE_TASK.definition.input.safeParse({ title: 'A', due: 'fri' });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain('due');
  });

  it('[AGENT-10] [DATA-69] a reminder (ADR 260): its kind beside a line, answered among what was read; a dry run of it reads the kind; another kind refused', async () => {
    const { t, call } = await setUp();
    const dry = dataOf(await call({ line: 'Dentist fri 4pm', kind: 'reminder', dry_run: true }));
    expect(dry).toMatchObject({ read: { title: 'Dentist', fields: { kind: 'reminder', do_time: '16:00' } } });
    const made = dataOf(await call({ line: 'Dentist fri 4pm', kind: 'reminder' }));
    const [id] = (made['changed'] as { tasks: string[] }).tasks;
    expect(await readTask(t, id!)).toMatchObject({ title: 'Dentist', kind: 'reminder' });
    expect(CREATE_TASK.definition.input.safeParse({ title: 'A', kind: 'note' }).success).toBe(false);
  });
});

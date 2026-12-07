// [AGENT-10] `create_task` as the service serves it: its schema held to core's input both ways, what it read in every
// answer, a dry run writing nothing, a retry answering again.
import { seedNewAccount } from '@cinnabar/core';
import { createAgentRunner, type CreateTaskInput } from '@cinnabar/core/agent';
import { addMockProperties, createTestCore, fixedClock, readTask, storedRows } from '@cinnabar/core/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { TokenEntry } from '../settings';
import { servedTools } from '../tools';
import { CREATE_TASK, type CREATE_TASK_INPUT } from './create-task';

const capture: TokenEntry = {
  id: 'id-hermes',
  name: 'Hermes',
  preset: 'capture',
  ceiling: 100,
  remote: false,
  hash: 'unused',
  created: '2026-12-07T08:00:00.000Z',
  removed: null,
};

async function setUp() {
  const t = createTestCore({ clock: fixedClock() });
  await seedNewAccount(t.ctx); // seeds the creating device's zone as the home time zone
  await addMockProperties(t);
  const runner = createAgentRunner({ storage: t.storage, clock: t.ctx.clock, logger: { warn: () => {} } });
  runner.start();
  await runner.settled();
  const served = servedTools({ runner, sync: () => ({ upToDate: true, words: 'Synced.' }) }).find(
    (s) => s.definition.tool.name === 'create_task',
  )!;
  const call = async (args: Record<string, unknown>, token = capture) => {
    const answer = await served.answer(CREATE_TASK.definition.input.parse(args), token);
    if (!answer.result.isError) CREATE_TASK.definition.output.parse(answer.result.structuredContent);
    return answer;
  };
  return { t, call };
}
const data = (a: { result: { structuredContent?: unknown } }) => a.result.structuredContent as Record<string, unknown>;
const textOf = (a: { result: { content: unknown[] } }) => (a.result.content[0] as { text: string }).text;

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
    const d = data(a);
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
    expect(data(dry)).toMatchObject({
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
    const first = data(await call({ title: 'Once', request_id: 'r1' }));
    const again = data(await call({ title: 'Once', request_id: 'r1' }));
    expect(again).toMatchObject({ step_id: first['step_id'], again: true, read: null });
    expect((await storedRows(t, 'task')).filter((r) => r['title'] === 'Once')).toHaveLength(1);
  });

  it('[AGENT-10] refuses a field it doesn’t take, naming it', () => {
    const parsed = CREATE_TASK.definition.input.safeParse({ title: 'A', due: 'fri' });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain('due');
  });
});

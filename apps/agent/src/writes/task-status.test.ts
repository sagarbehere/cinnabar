// [AGENT-11] [AGENT-38] [AGENT-12] `complete_task`, `reopen_task` and `skip_occurrence` as the service serves them: each
// schema held to core's input both ways; a choice and a moved occurrence answered as refusals the model can act on.
import { type CompleteTaskInput, type ReopenTaskInput, type SkipOccurrenceInput } from '@cinnabar/core/agent';
import { readTask, repeatStored } from '@cinnabar/core/testing';
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { COMPLETE_TASK_INPUT, REOPEN_TASK_INPUT, SKIP_OCCURRENCE_INPUT } from './task-status';
import { dataOf, servedAccount, tokenEntry } from '../testing';

const setUp = () => servedAccount({ token: tokenEntry('Hermes', { preset: 'assistant' }), zone: 'UTC' });
const data = dataOf;
type Taken<I extends z.ZodObject> = Omit<z.infer<I>, 'request_id'>;

describe('[AGENT-11] [AGENT-38] [AGENT-12] the status tools, as served', () => {
  it('[AGENT-38] each takes exactly the fields its core step reads, besides its own request_id', () => {
    expectTypeOf<keyof Taken<typeof COMPLETE_TASK_INPUT>>().toEqualTypeOf<keyof CompleteTaskInput>();
    expectTypeOf<Taken<typeof COMPLETE_TASK_INPUT>>().toExtend<CompleteTaskInput>();
    expectTypeOf<keyof Taken<typeof SKIP_OCCURRENCE_INPUT>>().toEqualTypeOf<keyof SkipOccurrenceInput>();
    expectTypeOf<Taken<typeof SKIP_OCCURRENCE_INPUT>>().toExtend<SkipOccurrenceInput>();
    expectTypeOf<keyof Taken<typeof REOPEN_TASK_INPUT>>().toEqualTypeOf<keyof ReopenTaskInput>();
    expectTypeOf<Taken<typeof REOPEN_TASK_INPUT>>().toExtend<ReopenTaskInput>();
  });

  it('[AGENT-11] [AGENT-24] completes and reopens, answering in the app’s words', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    expect(data(await call('complete_task', { tasks: [{ id }] }))).toMatchObject({
      label: 'Completed “Call mum”',
      changed: { tasks: [id] },
    });
    expect(data(await call('reopen_task', { ids: [id] }))).toMatchObject({ changed: { tasks: [id] } });
    expect((await readTask(t, id)).status).toBe('open');
  });

  it('[AGENT-11] [AGENT-04] open subtasks: a refusal naming them, how to call again, nothing written', async () => {
    const { t, call } = await setUp();
    const parent = await t.task({ title: 'Plan trip' });
    const sub = await t.task({ title: 'Pack', parentId: parent });
    const a = await call('complete_task', { tasks: [{ id: parent }] });
    expect(a).toMatchObject({ refused: 'choice', ids: [sub], result: { isError: true } });
    expect(data(a)).toEqual({ refused: 'choice', ids: [sub] });
    expect((await readTask(t, parent)).status).toBe('open');
  });

  it('[AGENT-38] an occurrence moved on since it was read: a stale refusal with the occurrence now', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    await call('skip_occurrence', { tasks: [{ id, occurrence: FIXTURE_TODAY }] });
    const a = await call('complete_task', { tasks: [{ id, occurrence: FIXTURE_TODAY }] });
    expect(a).toMatchObject({ refused: 'stale', result: { isError: true } });
    expect(data(a)).toEqual({
      refused: 'stale',
      stale: [{ id, field: 'occurrence', current: addDays(FIXTURE_TODAY, 1) }],
    });
  });
});

// [AGENT-14] [AGENT-41] `rename_tag`, `delete_tag` and `update_property` as the service serves them: each schema held to
// core's input both ways; a merge and a deletion answered as choices the model can act on.
import type { DeleteTagInput, RenameTagInput, UpdatePropertyInput } from '@cinnabar/core/agent';
import { readTask } from '@cinnabar/core/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { DELETE_TAG_INPUT, RENAME_TAG_INPUT, UPDATE_PROPERTY_INPUT } from './organise';
import { dataOf, servedAccount, tokenEntry } from '../testing';

const setUp = () => servedAccount({ token: tokenEntry('Hermes', { preset: 'organiser' }), zone: 'UTC' });
type Taken<I extends z.ZodObject> = Omit<z.infer<I>, 'request_id'>;

describe('[AGENT-14] [AGENT-41] the tag and property tools, as served', () => {
  it('[AGENT-41] each takes exactly the fields its core step reads, besides its own request_id', () => {
    expectTypeOf<keyof Taken<typeof RENAME_TAG_INPUT>>().toEqualTypeOf<keyof RenameTagInput>();
    expectTypeOf<Taken<typeof RENAME_TAG_INPUT>>().toExtend<RenameTagInput>();
    expectTypeOf<keyof Taken<typeof DELETE_TAG_INPUT>>().toEqualTypeOf<keyof DeleteTagInput>();
    expectTypeOf<Taken<typeof DELETE_TAG_INPUT>>().toExtend<DeleteTagInput>();
    expectTypeOf<keyof Taken<typeof UPDATE_PROPERTY_INPUT>>().toEqualTypeOf<keyof UpdatePropertyInput>();
    expectTypeOf<Taken<typeof UPDATE_PROPERTY_INPUT>>().toExtend<UpdatePropertyInput>();
  });

  it('[AGENT-14] [AGENT-41] [AGENT-04] a merge and a deletion are choices, nothing written; called again, done', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'A', tags: ['wrk'] });
    await t.task({ title: 'B', tags: ['work'] });
    const merge = await call('rename_tag', { from: 'wrk', to: 'work' });
    expect(merge).toMatchObject({ refused: 'choice', result: { isError: true } });
    expect(dataOf(await call('rename_tag', { from: 'wrk', to: 'work', merge: true }))).toMatchObject({
      label: expect.stringContaining('#work'),
    });
    expect(await call('delete_tag', { tag: 'work' })).toMatchObject({ refused: 'choice' });
    expect((await readTask(t, id)).tags).toEqual(['work']);
    await call('delete_tag', { tag: 'work', confirm: true });
    expect((await readTask(t, id)).tags).toEqual([]);
  });
});

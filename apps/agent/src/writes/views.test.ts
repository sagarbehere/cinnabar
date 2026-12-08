// [AGENT-40] [AGENT-13] [AGENT-23] `create_view`, `update_view` and `delete_view` as the service serves them: each schema
// held to core's input both ways; a view made, changed against what was read, and deleted.
import type { CreateViewInput, DeleteViewInput, UpdateViewInput } from '@cinnabar/core/agent';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { dataOf, servedAccount, tokenEntry } from '../testing';
import * as views from './views';
import type { CREATE_VIEW_INPUT, DELETE_VIEW_INPUT, UPDATE_VIEW_INPUT } from './views';

const setUp = () => servedAccount({ token: tokenEntry('Hermes', { preset: 'organiser' }), zone: 'UTC' });
type Taken<I extends z.ZodObject> = Omit<z.infer<I>, 'request_id'>;

describe('[AGENT-40] the view tools, as served', () => {
  it.each([
    ['hierarchy_mode', 'sideways'],
    ['chips', 'some'],
    ['chip_props', 'priority'],
    ['layout_opts', ['dense']],
    ['drop_rules', { field: 'tags' }],
  ])('[AGENT-40] a %s in a form the app doesn’t take is refused by the schema, naming it', (field, value) => {
    const { CREATE_VIEW } = views;
    const parsed = CREATE_VIEW.definition.input.safeParse({ name: 'A', filter: '#a', [field]: value });
    expect(parsed.success).toBe(false);
    expect(JSON.stringify(parsed.error?.issues)).toContain(field);
  });

  it('[AGENT-40] each takes exactly the fields its core step reads, besides its own request_id', () => {
    expectTypeOf<keyof Taken<typeof CREATE_VIEW_INPUT>>().toEqualTypeOf<keyof CreateViewInput>();
    expectTypeOf<Taken<typeof CREATE_VIEW_INPUT>>().toExtend<CreateViewInput>();
    expectTypeOf<keyof Taken<typeof UPDATE_VIEW_INPUT>>().toEqualTypeOf<keyof UpdateViewInput>();
    expectTypeOf<Taken<typeof UPDATE_VIEW_INPUT>>().toExtend<UpdateViewInput>();
    expectTypeOf<keyof Taken<typeof DELETE_VIEW_INPUT>>().toEqualTypeOf<keyof DeleteViewInput>();
    expectTypeOf<Taken<typeof DELETE_VIEW_INPUT>>().toExtend<DeleteViewInput>();
  });

  it('[AGENT-13] [AGENT-23] [AGENT-24] a view made, renamed against what was read, a stale rename refused, then deleted', async () => {
    const { call } = await setUp();
    const made = dataOf(await call('create_view', { name: 'Errands', filter: '#errands' }));
    const [id] = (made['changed'] as { views: string[] }).views;
    const renamed = await call('update_view', { id, name: 'Out', expected: { name: 'Errands' } });
    expect(renamed.result.isError).toBeFalsy();
    const stale = await call('update_view', { id, name: 'Again', expected: { name: 'Errands' } });
    expect(stale).toMatchObject({ refused: 'stale', result: { isError: true } });
    expect(dataOf(stale)).toEqual({ refused: 'stale', stale: [{ id, field: 'name', current: 'Out' }] });
    expect(dataOf(await call('delete_view', { id }))).toMatchObject({ changed: { views: [id] } });
  });
});

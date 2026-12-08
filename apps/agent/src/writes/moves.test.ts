// [AGENT-39] [TREE-13] `move_task`, `move_to_view`, `delete_task` and `restore_task` as the service serves them: each
// schema held to core's input both ways; a dry run's plan; the Trash and back.
import { builtinViewId } from '@cinnabar/core';
import type { DeleteTaskInput, MoveTaskInput, MoveToViewInput, RestoreTaskInput } from '@cinnabar/core/agent';
import { readTask, storedRows } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import type { DELETE_TASK_INPUT, MOVE_TASK_INPUT, MOVE_TO_VIEW_INPUT, RESTORE_TASK_INPUT } from './moves';
import { dataOf, servedAccount, tokenEntry } from '../testing';

const setUp = () => servedAccount({ token: tokenEntry('Hermes', { preset: 'assistant' }), zone: 'UTC' });
type Taken<I extends z.ZodObject> = Omit<z.infer<I>, 'request_id' | 'dry_run'>;

describe('[AGENT-39] [TREE-13] the move and Trash tools, as served', () => {
  it('[AGENT-39] each takes exactly the fields its core step reads, besides its own request_id and dry_run', () => {
    expectTypeOf<keyof Taken<typeof MOVE_TASK_INPUT>>().toEqualTypeOf<keyof MoveTaskInput>();
    expectTypeOf<Taken<typeof MOVE_TASK_INPUT>>().toExtend<MoveTaskInput>();
    expectTypeOf<keyof Taken<typeof MOVE_TO_VIEW_INPUT>>().toEqualTypeOf<keyof MoveToViewInput>();
    expectTypeOf<Taken<typeof MOVE_TO_VIEW_INPUT>>().toExtend<MoveToViewInput>();
    expectTypeOf<keyof Taken<typeof DELETE_TASK_INPUT>>().toEqualTypeOf<keyof DeleteTaskInput>();
    expectTypeOf<Taken<typeof DELETE_TASK_INPUT>>().toExtend<DeleteTaskInput>();
    expectTypeOf<keyof Taken<typeof RESTORE_TASK_INPUT>>().toEqualTypeOf<keyof RestoreTaskInput>();
    expectTypeOf<Taken<typeof RESTORE_TASK_INPUT>>().toExtend<RestoreTaskInput>();
  });

  it('[AGENT-39] [AGENT-24] a move that changes nothing says so, as a drop does', async () => {
    const { t, call } = await setUp();
    const parent = await t.task({ title: 'Trip' });
    const id = await t.task({ title: 'Pack', parentId: parent });
    const a = await call('move_task', { ids: [id], parent_id: parent });
    expect(dataOf(a)).toMatchObject({ step_id: null, toast: { message: 'Already there: nothing changed.' } });
  });

  it('[AGENT-39] move_to_view’s dry run lists what the rules would change, writing nothing', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const view_id = builtinViewId(t.ctx, 'today');
    const dry = await call('move_to_view', { ids: [id], view_id, dry_run: true });
    expect(dataOf(dry)).toMatchObject({
      dry_run: true,
      step_id: null,
      planned: { view: 'Today', tasks: [{ taskId: id, outcome: 'changed' }] },
    });
    expect((await readTask(t, id)).do_date).toBeNull();
    expect(dataOf(await call('move_to_view', { ids: [id], view_id }))).toMatchObject({ dry_run: false, planned: null });
    expect((await readTask(t, id)).do_date).toBe(FIXTURE_TODAY);
  });

  it('[TREE-13] delete_task sends a task to the Trash; restore_task brings it back', async () => {
    const { t, call } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    expect(dataOf(await call('delete_task', { ids: [id] }))).toMatchObject({ changed: { tasks: [id] } });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ isDeleted: 1 });
    expect(dataOf(await call('restore_task', { id }))).toMatchObject({ label: 'Restored “Call mum”' });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ isDeleted: 0 });
  });
});

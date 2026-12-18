// [AGENT-39] [TREE-13] `move_task`, `move_to_view`, `delete_task` and `restore_task`, through the agent's runner as the
// tools run them: each through the operation the app's gesture runs, in the app's words; a dry run writing nothing.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { builtinViewId } from '../../ids';
import { parseFilter } from '@cinnabar/filter';
import { createView } from '../../operations/views';
import { agentAccount, readTask, runOp, storedRows } from '../../testing';
import type { AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };

async function setUp() {
  const { t, runner } = await agentAccount();
  const run = <T extends 'move_task' | 'move_to_view' | 'delete_task' | 'restore_task'>(
    tool: T,
    input: Parameters<typeof runner.step<T>>[2],
  ) => runner.step(hermes, { tool }, input);
  return { t, run, runner };
}
const stored = async (t: Awaited<ReturnType<typeof setUp>>['t'], id: string) =>
  (await storedRows(t, 'task', { id }))[0];

describe('[AGENT-39] move_task', () => {
  it('[AGENT-39] [TREE-02] moves tasks under a parent, after a sibling, signed as its token; the same move again changes nothing', async () => {
    const { t, run } = await setUp();
    const parent = await t.task({ title: 'Trip' });
    const first = await t.task({ title: 'Book flights', parentId: parent });
    const id = await t.task({ title: 'Pack' });
    expect(await run('move_task', { ids: [id], parent_id: parent, after: first })).toMatchObject({
      kind: 'done',
      changed: { tasks: [id] },
    });
    expect(await readTask(t, id)).toMatchObject({ parent_id: parent, updated_by: 'agent:Hermes' });
    expect(await run('move_task', { ids: [id], parent_id: parent, after: first })).toMatchObject({
      kind: 'done',
      stepId: null,
      toast: { message: 'Already there: nothing changed.' },
    });
  });

  it('[AGENT-39] [TREE-03] a move into a task’s own subtasks, or both after and before, is refused, nothing written', async () => {
    const { t, run } = await setUp();
    const parent = await t.task({ title: 'Trip' });
    const child = await t.task({ title: 'Pack', parentId: parent });
    await expect(run('move_task', { ids: [parent], parent_id: child })).rejects.toThrow();
    expect(await run('move_task', { ids: [child], parent_id: null, after: parent, before: parent })).toMatchObject({
      reason: 'input',
      text: 'Give after or before, one of them.',
    });
    expect((await readTask(t, child)).parent_id).toBe(parent);
  });
});

describe('[AGENT-39] move_to_view', () => {
  it('[AGENT-39] [DROP-01] takes the view’s rules as Move to… does; its dry run says so first, writing nothing', async () => {
    const { t, run, runner } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    const today = builtinViewId(t.ctx, 'today');
    const plan = await runner.preview(hermes, 'move_to_view', { ids: [id], view_id: today });
    expect(plan).toMatchObject({
      viewName: 'Today',
      results: [
        {
          taskId: id,
          outcome: 'changed',
          changes: expect.arrayContaining([expect.objectContaining({ field: 'do_date' })]),
        },
      ],
    });
    expect((await readTask(t, id)).do_date).toBeNull();
    expect(await run('move_to_view', { ids: [id], view_id: today })).toMatchObject({ kind: 'done' });
    expect((await readTask(t, id)).do_date).toBe(FIXTURE_TODAY);
    expect(await runner.preview(hermes, 'move_to_view', { ids: [id], view_id: today })).toMatchObject({
      results: [{ taskId: id, outcome: 'already', message: 'Already in Today' }],
    });
  });

  it('[AGENT-39] [AGENT-11] a view whose rules complete a task with open subtasks asks, naming them; a view that takes no tasks is refused', async () => {
    const { t, run } = await setUp();
    const parent = await t.task({ title: 'Plan trip' });
    const sub = await t.task({ title: 'Pack', parentId: parent });
    const asked = await run('move_to_view', { ids: [parent], view_id: builtinViewId(t.ctx, 'logbook') });
    expect(asked).toMatchObject({
      kind: 'refused',
      reason: 'choice',
      ids: [sub],
      text: '“Plan trip” has 1 open subtask. Call move_to_view again with subtasks: "all" to complete them too, or "only-this" to complete only this task.',
    });
    expect((await readTask(t, parent)).status).toBe('open');
    const parsed = parseFilter('open & title contains "bank"', { properties: [] }); // no rule a task can be made to meet
    if (!parsed.ok) throw new Error(parsed.error.message);
    const bank = await runOp(t, createView, { name: 'Mentions the bank', filter: parsed.filter, pinned: false });
    await expect(run('move_to_view', { ids: [parent], view_id: bank })).rejects.toThrow(
      'Tasks can’t be moved to “Mentions the bank”.',
    );
  });
});

it('[AGENT-39] [DROP-07] [AGENT-04] the dry run refuses what the move refuses, in the same words: a view that takes no tasks, a task in the Trash', async () => {
  const { t, run, runner } = await setUp();
  const parsed = parseFilter('open & title contains "bank"', { properties: [] });
  if (!parsed.ok) throw new Error(parsed.error.message);
  const bank = await runOp(t, createView, { name: 'Mentions the bank', filter: parsed.filter, pinned: false });
  const id = await t.task({ title: 'Call mum' });
  const gone = await t.task({ title: 'Old' });
  await run('delete_task', { ids: [gone] });
  const today = builtinViewId(t.ctx, 'today');
  for (const input of [
    { ids: [id], view_id: bank },
    { ids: [id, gone], view_id: today },
  ]) {
    const move = await run('move_to_view', input).then(
      () => 'went',
      (e: Error) => e.message,
    );
    const preview = await runner.preview(hermes, 'move_to_view', input).then(
      () => 'went',
      (e: Error) => e.message,
    );
    expect(preview).not.toBe('went');
    expect(preview).toBe(move);
  }
});

describe('[TREE-13] delete_task and restore_task', () => {
  it('[TREE-13] deletes to the Trash with its subtasks, never forever; restore_task brings the branch back', async () => {
    const { t, run } = await setUp();
    const parent = await t.task({ title: 'Plan trip' });
    const sub = await t.task({ title: 'Pack', parentId: parent });
    expect(await run('delete_task', { ids: [parent] })).toMatchObject({ kind: 'done' });
    for (const id of [parent, sub]) expect(await stored(t, id)).toMatchObject({ isDeleted: 1, purged_at: null });
    expect(await run('restore_task', { id: parent })).toMatchObject({ kind: 'done', label: 'Restored “Plan trip”' });
    for (const id of [parent, sub]) expect(await stored(t, id)).toMatchObject({ isDeleted: 0 });
  });
});

describe('[AGENT-24] [UI-122] move_to_view completing a reminder (ADR 260 decision 10)', () => {
  it('[AGENT-24] [UI-122] onto the Logbook, answered "Dismissed", as the app says it', async () => {
    const { t, run } = await setUp();
    const id = await t.task({ title: 'Dentist', kind: 'reminder', inbox: false });
    expect(await run('move_to_view', { ids: [id], view_id: builtinViewId(t.ctx, 'logbook') })).toMatchObject({
      kind: 'done',
      label: 'Dismissed “Dentist”',
    });
  });
});

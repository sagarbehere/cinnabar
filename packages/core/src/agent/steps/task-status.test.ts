// [AGENT-11] [AGENT-38] [AGENT-12] `complete_task`, `reopen_task` and `skip_occurrence`, through the agent's runner as
// the tools run them: a repeating task's occurrence as read, compared in the step's turn; open subtasks a choice to make;
// each refusal writing nothing and keeping no answer.
import { addDays } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { doneCopyId } from '../../ids';
import { agentAccount, readTask, repeatStored, storedRows, writtenElsewhere } from '../../testing';
import type { AgentToken } from '../runner';

const hermes: AgentToken = { id: 'tok-hermes', name: 'Hermes', preset: 'assistant', ceiling: 100 };

async function setUp() {
  const { t, runner } = await agentAccount();
  const run = <T extends 'complete_task' | 'reopen_task' | 'skip_occurrence'>(
    tool: T,
    input: Parameters<typeof runner.step<T>>[2],
    requestId?: string,
  ) => runner.step(hermes, { tool, ...(requestId === undefined ? {} : { requestId }) }, input);
  const daily = async () => {
    const id = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    await repeatStored(t, id, 'FREQ=DAILY');
    return id;
  };
  return { t, run, daily };
}

describe('[AGENT-11] [AGENT-38] complete_task', () => {
  it('[AGENT-11] completes a task, in the app’s words, signed as its token', async () => {
    const { t, run } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    expect(await run('complete_task', { tasks: [{ id }] })).toMatchObject({ kind: 'done', changed: { tasks: [id] } });
    expect(await readTask(t, id)).toMatchObject({ status: 'done', updated_by: 'agent:Hermes' });
  });

  it('[AGENT-38] a series completed for the occurrence read moves on; named again for that occurrence, refused as stale, nothing written', async () => {
    const { t, run, daily } = await setUp();
    const id = await daily();
    expect(await run('complete_task', { tasks: [{ id, occurrence: FIXTURE_TODAY }] })).toMatchObject({ kind: 'done' });
    expect((await readTask(t, id)).do_date).toBe(addDays(FIXTURE_TODAY, 1));
    const again = await run('complete_task', { tasks: [{ id, occurrence: FIXTURE_TODAY }] }, 'r1');
    expect(again).toMatchObject({
      kind: 'refused',
      reason: 'stale',
      text: `“Water plants” has moved on from ${FIXTURE_TODAY} since you read it (completed, skipped or its date changed on another device): it is now at ${addDays(FIXTURE_TODAY, 1)}.`,
      stale: [{ id, field: 'occurrence', current: addDays(FIXTURE_TODAY, 1) }],
    });
    expect((await readTask(t, id)).do_date).toBe(addDays(FIXTURE_TODAY, 1));
    // nothing kept for the request_id: named for the occurrence now, the same id goes through
    const next = addDays(FIXTURE_TODAY, 1);
    expect(await run('complete_task', { tasks: [{ id, occurrence: next }] }, 'r1')).toMatchObject({ kind: 'done' });
    expect(await storedRows(t, 'task', { id: doneCopyId(t.ctx, id, next) })).toHaveLength(1);
  });

  it('[AGENT-38] a series moved on by another device is refused; one named without its occurrence too; a plain task takes none', async () => {
    const { t, run, daily } = await setUp();
    const id = await daily();
    await writtenElsewhere(t, 'task', id, { do_date: addDays(FIXTURE_TODAY, 1), repeat_done: 1 }); // the phone completed it
    expect(await run('complete_task', { tasks: [{ id, occurrence: FIXTURE_TODAY }] })).toMatchObject({
      reason: 'stale',
    });
    expect(await run('complete_task', { tasks: [{ id }] })).toMatchObject({
      reason: 'input',
      text: expect.stringContaining('“Water plants” repeats: give the occurrence get_task read'),
    });
    const plain = await t.task({ title: 'Call mum' });
    expect(await run('complete_task', { tasks: [{ id: plain, occurrence: FIXTURE_TODAY }] })).toMatchObject({
      reason: 'stale',
      text: expect.stringContaining('has no occurrence to complete or skip now (it doesn’t repeat'),
    });
    expect(
      await run('complete_task', {
        tasks: [
          { id, occurrence: FIXTURE_TODAY },
          { id, occurrence: addDays(FIXTURE_TODAY, 1) },
        ],
      }),
    ).toMatchObject({ reason: 'input', text: 'Name each task once.' });
    expect(await storedRows(t, '_agent_step')).toEqual([]);
  });

  it('[AGENT-11] [AGENT-04] open subtasks are a choice: refused naming them, nothing written; with subtasks given, completed', async () => {
    const { t, run } = await setUp();
    const parent = await t.task({ title: 'Plan trip' });
    const subs = [
      await t.task({ title: 'Book flights', parentId: parent }),
      await t.task({ title: 'Pack', parentId: parent }),
    ];
    const asked = await run('complete_task', { tasks: [{ id: parent }] }, 'r1');
    expect(asked).toMatchObject({
      kind: 'refused',
      reason: 'choice',
      text: '“Plan trip” has 2 open subtasks. Call complete_task again with subtasks: "all" to complete them too, or "only-this" to complete only this task.',
    });
    expect(asked.kind === 'refused' && [...(asked.ids ?? [])].sort()).toEqual([...subs].sort());
    expect((await readTask(t, parent)).status).toBe('open');
    expect(await run('complete_task', { tasks: [{ id: parent }], subtasks: 'all' }, 'r1')).toMatchObject({
      kind: 'done',
    });
    for (const id of [parent, ...subs]) expect((await readTask(t, id)).status).toBe('done');
  });
});

describe('[AGENT-38] skip_occurrence', () => {
  it('[AGENT-38] [DATA-61] skips the occurrence read; one moved on since is refused, nothing written', async () => {
    const { t, run, daily } = await setUp();
    const id = await daily();
    expect(await run('skip_occurrence', { tasks: [{ id, occurrence: FIXTURE_TODAY }] })).toMatchObject({
      kind: 'done',
    });
    expect((await readTask(t, id)).do_date).toBe(addDays(FIXTURE_TODAY, 1));
    expect(await run('skip_occurrence', { tasks: [{ id, occurrence: FIXTURE_TODAY }] })).toMatchObject({
      reason: 'stale',
    });
    expect((await readTask(t, id)).do_date).toBe(addDays(FIXTURE_TODAY, 1));
  });
});

describe('[AGENT-12] reopen_task', () => {
  it('[AGENT-12] [TREE-11] reopens a done task without asking; one open already changes nothing', async () => {
    const { t, run } = await setUp();
    const id = await t.task({ title: 'Call mum' });
    await run('complete_task', { tasks: [{ id }] });
    expect(await run('reopen_task', { ids: [id] })).toMatchObject({ kind: 'done', changed: { tasks: [id] } });
    expect((await readTask(t, id)).status).toBe('open');
    expect(await run('reopen_task', { ids: [id] })).toMatchObject({ kind: 'done', stepId: null }); // open already: nothing to do
  });
});

describe('[AGENT-24] [UI-122] a reminder completed and reopened by the agent (ADR 260 decision 10)', () => {
  it('[AGENT-24] [UI-122] complete_task dismisses it and reopen_task undismisses it, each answered in a reminder’s words', async () => {
    const { t, run } = await setUp();
    const id = await t.task({ title: 'Dentist', kind: 'reminder' });
    expect(await run('complete_task', { tasks: [{ id }] })).toMatchObject({
      kind: 'done',
      label: 'Dismissed “Dentist”',
    });
    expect(await readTask(t, id)).toMatchObject({ status: 'done', kind: 'reminder' });
    expect(await run('reopen_task', { ids: [id] })).toMatchObject({ kind: 'done', label: 'Undismissed “Dentist”' });
  });

  it('[AGENT-38] [UI-122] a repeating reminder’s occurrence refusals speak of dismissing', async () => {
    const { t, run } = await setUp();
    const id = await t.task({ title: 'Mum’s birthday', do_date: FIXTURE_TODAY, kind: 'reminder' });
    await repeatStored(t, id, 'FREQ=DAILY');
    expect(await run('complete_task', { tasks: [{ id }] })).toMatchObject({
      reason: 'input',
      text: '“Mum’s birthday” repeats: give the occurrence get_task read for it (repeat.occurrence), so an occurrence dismissed on another device isn’t dismissed twice.',
    });
    await writtenElsewhere(t, 'task', id, { do_date: addDays(FIXTURE_TODAY, 1), repeat_done: 1 }); // the phone dismissed it
    expect(await run('complete_task', { tasks: [{ id, occurrence: FIXTURE_TODAY }] })).toMatchObject({
      reason: 'stale',
      text: `“Mum’s birthday” has moved on from ${FIXTURE_TODAY} since you read it (dismissed, skipped or its date changed on another device): it is now at ${addDays(FIXTURE_TODAY, 1)}.`,
    });
  });
});

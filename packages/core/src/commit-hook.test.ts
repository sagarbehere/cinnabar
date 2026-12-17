import { describe, expect, it, vi } from 'vitest';
import { oneLineName } from './one-line';
import type { LocalMutation } from '@cinnabar/storage/adapter';
import { updateTask } from './operations/tasks';
import { addTagTx } from './task-tags';
import { setStatusesTx } from './tasks';
import { createTestCore, readTask, storedRows, type TestCore } from './testing';
import { inTx, type ChangeSet, type Tx } from './tx';
import { revert } from './undo-rows';

// ADR 250 decisions 14 and 15: a step's commit carries the local rows its hook adds, in the same transaction, or
// nothing at all when the hook refuses it.

/** A local row, as the agent's runner adds one: the step's record in its undo list. */
const record = (t: TestCore, body = '{}'): LocalMutation => ({
  type: 'upsert',
  table: '_agent_step',
  id: t.storage.createId(),
  values: { token: 't', at: '2026-12-06T10:00:00.000Z', body },
});

/** The step an operation makes: a task's notes written. */
const notes = (t: TestCore, id: string, text: string) => async (tx: Tx) =>
  updateTask(tx, t.ctx, await t.schema(), { id, patch: { notes: text } });

/** Counts the core's calls to storage's `mutate` from now on. */
const mutations = (t: TestCore) => vi.spyOn(t.storage, 'mutate');

describe('inTx’s commit hook (ADR 250 decision 15)', () => {
  it('[SYNC-02] the hook’s rows and the step’s writes go in one mutation', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    const calls = mutations(t);
    const row = record(t);
    await inTx(t.ctx, notes(t, id, 'booked'), { commitWith: () => [row] });
    expect(calls).toHaveBeenCalledTimes(1);
    expect((await readTask(t, id)).notes).toBe('booked');
    expect((await storedRows(t, '_agent_step')).map((r) => r.id)).toEqual([row.id]);
  });

  it('[SYNC-02] the hook sees the step as it commits: its completions, and what the decisions’ writer wrote', async () => {
    const t = createTestCore();
    const [done, tagged] = [await t.task({ title: 'Call Sam' }), await t.task({ title: 'Plan trip', inbox: true })];
    let seen: ChangeSet | undefined;
    await inTx(
      t.ctx,
      async (tx) => {
        await setStatusesTx(tx, t.ctx, [done], 'done');
        await addTagTx(tx, t.ctx, tagged, 'home'); // a decision: the task leaves the Inbox (ADR 216)
      },
      { commitWith: (set) => ((seen = set as ChangeSet), []) },
    );
    expect(seen?.completions.map((c) => c.id)).toEqual([done]);
    const task = seen?.rows.find((r) => r.table === 'task' && r.id === tagged);
    expect(task?.after).toMatchObject({ inbox: 0 });
  });

  it('[SYNC-02] a hook that throws refuses the step: nothing of it is written, and the error is the caller’s', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    const refusal = new Error('over the ceiling');
    const step = inTx(t.ctx, notes(t, id, 'booked'), {
      commitWith: () => {
        throw refusal;
      },
    });
    await expect(step).rejects.toBe(refusal);
    expect((await readTask(t, id)).notes).toBeNull();
    expect(await storedRows(t, '_agent_step')).toEqual([]);
  });

  it('[SYNC-02] a step that wrote nothing commits the hook’s rows alone', async () => {
    const t = createTestCore();
    const row = record(t);
    const set = await inTx(t.ctx, async () => undefined, { commitWith: () => [row] });
    expect(set.forward).toEqual([]);
    expect(await storedRows(t, '_agent_step')).toHaveLength(1);
  });

  it('a write after the step’s change set is built throws: it would be in no commit', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Plan trip' });
    let captured: Tx | undefined;
    await inTx(t.ctx, async (tx) => {
      captured = tx;
      await notes(t, id, 'booked')(tx);
    });
    await expect(captured!.update('task', id, { title: oneLineName('after the commit') })).rejects.toThrow(
      /after the step/,
    );
    expect((await readTask(t, id)).title).toBe('Plan trip');
  });
});

describe('revert’s commit hook (ADR 250 decisions 9 and 15)', () => {
  /** A step that wrote the task's notes, and its change set. */
  async function stepped(t: TestCore) {
    const id = await t.task({ title: 'Plan trip' });
    const set = await inTx(t.ctx, notes(t, id, 'booked'));
    return { id, set };
  }

  it('[SYNC-02] the undo’s writes and the hook’s rows go in one mutation; the hook sees what was undone', async () => {
    const t = createTestCore();
    const { id, set } = await stepped(t);
    const calls = mutations(t);
    let undone = 0;
    await revert(t.ctx, set, { commitWith: (outcome) => ((undone = outcome.undone.length), [record(t)]) });
    expect(calls).toHaveBeenCalledTimes(1);
    expect(undone).toBe(1);
    expect((await readTask(t, id)).notes).toBeNull();
    expect(await storedRows(t, '_agent_step')).toHaveLength(1);
  });

  it('[SYNC-02] when every row is kept (changed since), the hook’s rows commit alone', async () => {
    const t = createTestCore();
    const { id, set } = await stepped(t);
    await inTx(t.ctx, notes(t, id, 'changed since'));
    let kept = 0;
    await revert(t.ctx, set, { commitWith: (outcome) => ((kept = outcome.kept.length), [record(t)]) });
    expect(kept).toBe(1);
    expect((await readTask(t, id)).notes).toBe('changed since');
    expect(await storedRows(t, '_agent_step')).toHaveLength(1);
  });

  it('[SYNC-02] a hook that throws leaves nothing undone', async () => {
    const t = createTestCore();
    const { id, set } = await stepped(t);
    const undo = revert(t.ctx, set, {
      commitWith: () => {
        throw new Error('written by a newer version');
      },
    });
    await expect(undo).rejects.toThrow('newer version');
    expect((await readTask(t, id)).notes).toBe('booked');
  });
});

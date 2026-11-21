// [DATA-58] The one writer of completions (ADR 200 decision 26): an operation records, the step's end writes.
import { parseFilter } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import type { CoreContext } from './context';
import { builtinViewId } from './ids';
import { completeTasks, createTask, moveToView } from './operations/tasks';
import { createView } from './operations/views';
import { setStatusesTx } from './tasks';
import { createTestCore, readTask, storedRows, type TestCore } from './testing';
import { inTx, Tx, type StepContext } from './tx';
import { seedNewAccount } from './views';

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

const titled = (title: string, parentId?: string) => t.task({ title, ...(parentId ? { parentId } : {}) });
const status = async (id: string) => (await readTask(t, id)).status;
/** The writes a step sent for task `id`'s status: one per completion written. */
const statusWrites = (set: { forward: readonly { table: string; id: string; values: object }[] }, id: string) =>
  set.forward.filter((op) => op.table === 'task' && op.id === id && 'status' in op.values).length;

describe('the one writer of completions', () => {
  it('[DATA-58] R-461: a task created done is no completion: the step records none, the row is done with the step’s time', async () => {
    let id = '';
    const schema = await t.schema();
    const set = await inTx(
      t.ctx,
      async (tx) => void (id = (await createTask(tx, t.ctx, schema, { title: 'Filed taxes', status: 'done' })).id),
    );
    expect(set.completions).toEqual([]);
    expect(await readTask(t, id)).toMatchObject({ status: 'done', completed_at: expect.any(String) });
  });

  it('[DATA-58] a context can’t be made without the writer', () => {
    const { writeCompletions: _, ...withoutWriter } = t.ctx;
    // @ts-expect-error a step's context has the writer of completions, required (E-08)
    const missing: StepContext = withoutWriter;
    expect(missing).toBeDefined();
    expect(typeof t.ctx.writeCompletions).toBe('function');
  });

  it('[DATA-58] [DATA-07] a completion is recorded by the operation and written at the step’s end, once, with the step’s time', async () => {
    const a = await titled('Water plants');
    let during: string | undefined;
    const set = await inTx(t.ctx, async (tx) => {
      await setStatusesTx(tx, t.ctx, [a], 'done');
      await setStatusesTx(tx, t.ctx, [a], 'done'); // recorded twice: completed once
      during = String(tx.writtenRow('task', a)?.values.status ?? 'nothing written');
    });
    expect(during).toBe('nothing written');
    expect(set.completions).toEqual([{ id: a, outcome: 'done' }]);
    expect(statusWrites(set, a)).toBe(1);
    expect(await readTask(t, a)).toMatchObject({
      status: 'done',
      completed_at: expect.stringMatching(/^2026-09-27T\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    const [row] = await storedRows(t, 'task', { id: a });
    expect(row?.updated_by).toBe(t.ctx.device);
  });

  it('[DATA-58] reopening is written at once, and records no completion', async () => {
    const a = await titled('Water plants');
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [a], 'done'));
    let during: unknown;
    const set = await inTx(t.ctx, async (tx) => {
      await setStatusesTx(tx, t.ctx, [a], 'open');
      during = tx.writtenRow('task', a)?.values.status;
    });
    expect(during).toBe('open');
    expect(set.completions).toEqual([]);
    expect(await readTask(t, a)).toMatchObject({ status: 'open', completed_at: null });
  });

  it('[DATA-58] a step that wrote a task’s status itself is refused, naming the task, and writes nothing', async () => {
    const a = await titled('Water plants');
    const step = inTx(t.ctx, async (tx) => {
      // arch-exception(test-storage): no operation writes a status but through setStatusesTx, so the refusal (E-13, for the columns unit 7's advance writes) is reached by hand
      await tx.update('task', a, { status: 'done', completed_at: '2026-09-27T08:00:00.000Z' });
      await setStatusesTx(tx, t.ctx, [a], 'done');
    });
    await expect(step).rejects.toThrow(
      'Couldn’t complete “Water plants”: this step already changed whether it’s done.',
    );
    expect(await status(a)).toBe('open');
  });

  it('[DATA-58] a completion recorded that nothing wrote fails the step; one recorded without its row read ahead is refused', async () => {
    const a = await titled('Water plants');
    const forgetful: CoreContext = { ...t.ctx, writeCompletions: async () => [] };
    await expect(inTx(forgetful, (tx) => setStatusesTx(tx, forgetful, [a], 'done'))).rejects.toThrow(
      'The step recorded completions nothing wrote',
    );
    expect(await status(a)).toBe('open');
    expect(() => new Tx(t.ctx).complete(a)).toThrow('without its row read ahead');
  });
});

describe('completions in one step (D-01)', () => {
  it('[DATA-58] [TREE-11] Complete all on a parent with a checklist: the parent and its open subtasks once each, a done one left', async () => {
    const trip = await titled('Plan trip');
    const flights = await titled('Book flights', trip);
    const hotel = await titled('Book hotel', trip);
    await inTx(t.ctx, (tx) => setStatusesTx(tx, t.ctx, [hotel], 'done'));
    const s = await t.schema();
    const set = await inTx(
      t.ctx,
      async (tx) => void (await completeTasks(tx, t.ctx, s, { ids: [trip], subtasks: 'all' })),
    );
    expect(set.completions).toEqual([
      { id: trip, outcome: 'done' },
      { id: flights, outcome: 'done' },
    ]);
    expect([await status(trip), await status(flights), await status(hotel)]).toEqual(['done', 'done', 'done']);
    expect(statusWrites(set, hotel)).toBe(0);
  });

  it('[DATA-58] [DROP-04] a drop of a subtask with its parent onto the Logbook completes each once', async () => {
    const trip = await titled('Plan trip');
    const flights = await titled('Book flights', trip);
    const s = await t.schema();
    const set = await inTx(
      t.ctx,
      async (tx) =>
        void (await moveToView(tx, t.ctx, s, {
          ids: [flights, trip],
          viewId: builtinViewId(t.ctx, 'logbook'),
          subtasks: 'all',
        })),
    );
    expect(new Set(set.completions.map((c) => c.id))).toEqual(new Set([flights, trip]));
    expect(set.completions).toHaveLength(2);
    expect([statusWrites(set, flights), statusWrites(set, trip)]).toEqual([1, 1]);
    expect([await status(trip), await status(flights)]).toEqual(['done', 'done']);
  });

  it('[DATA-58] [DROP-04] a drop that sets a date and completes writes both, the completion at the step’s end', async () => {
    const r = parseFilter('done & due = today', { properties: [] });
    if (!r.ok) throw new Error(r.error.message);
    const s = await t.schema();
    let view = '';
    await inTx(
      t.ctx,
      async (tx) =>
        void (view = await createView(tx, t.ctx, s, { pinned: true, name: 'Done today', filter: r.filter })),
    );
    const a = await titled('Pay rent');
    const set = await inTx(
      t.ctx,
      async (tx) => void (await moveToView(tx, t.ctx, await t.schema(), { ids: [a], viewId: view })),
    );
    expect(set.completions).toEqual([{ id: a, outcome: 'done' }]);
    expect(await readTask(t, a)).toMatchObject({ status: 'done', due_date: FIXTURE_TODAY });
  });
});

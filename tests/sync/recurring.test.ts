import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { completeTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { readTask, runOp, storedRows, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-17] [DATA-58] ADR 200 decisions 26 and 28: a recurring task's advance, its dates and count in one update, on
// two replicas (the done copy and the rest of decision 28's outcomes come with units 7a-2 and 7d).

let sync: TwoReplicas;
afterEach(() => sync?.close());

/** A daily series on the Mac with its do date today (FIXTURE_TODAY, 27 Sep 2026), synced. */
async function daily(): Promise<string> {
  const id = await sync.mac.task({ title: 'Water plants', do_date: FIXTURE_TODAY }, { asLeft: true });
  await writtenElsewhere(sync.mac, 'task', id, { recurrence: JSON.stringify({ v: 1, rule: 'FREQ=DAILY', from: 'schedule', anchor: 'do' }), repeat_done: 0 });
  await sync.settled();
  return id;
}
const complete = (t: TestCore, id: string) => runOp(t, completeTasks, { ids: [id] });
const rowOn = async (t: TestCore, id: string) => (await storedRows(t, 'task', { id }))[0];

describe('a recurring task completed on two replicas (ADR 200 decision 28)', () => {
  it('[DATA-17] [SYNC-06] both complete the same occurrence: they agree on one advance, the dates and count together', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await complete(sync.phone, id);
    });
    expect(await rowOn(sync.mac, id)).toEqual(await rowOn(sync.phone, id));
    expect(await readTask(sync.mac, id)).toMatchObject({ status: 'open', do_date: '2026-09-28', repeat_done: 1 });
  });

  it('[DATA-17] [SYNC-06] one completes after the other’s advance arrived: two occurrences, counted twice', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await complete(sync.mac, id);
    await sync.settled();
    await complete(sync.phone, id);
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, id)).toMatchObject({ status: 'open', do_date: '2026-09-29', repeat_done: 2 });
  });

  it('[DATA-17] [SYNC-06] one completes while the other edits the title: the series keeps the title and moves on', async () => {
    sync = await twoReplicas();
    const id = await daily();
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await runOp(sync.phone, updateTask, { id, patch: { title: 'Water the plants' } });
    });
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, id)).toMatchObject({ title: 'Water the plants', do_date: '2026-09-28', repeat_done: 1 });
  });
});

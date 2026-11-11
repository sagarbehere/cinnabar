import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { deleteTasks, updateTask } from '../../packages/core/src/operations/tasks';
import { doneCopyId } from '../../packages/core/src/ids';
import { lifecycleOf } from '../../packages/core/src/lifecycle';
import { BOOKKEEPING } from '../../packages/core/src/tx';
import { readTask, repeatStored, runOp, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';
import { complete, completedOnStack, copiesOn, daily, rowOn } from './recurring-helpers';

// [DATA-59] ADR 200 decision 28: the two-device outcomes not in recurring.test.ts. Within `concurrently`, and between
// a device's offline writes, the write made later is the later one, so each test fixes which device's write wins.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const WEEKLY_SUNDAYS = 'FREQ=WEEKLY;WKST=MO;BYDAY=SU'; // 27 Sep 2026 is a Sunday
const copyOf = (id: string, date: string) => doneCopyId(sync.mac.ctx, id, date);
const copyIds = async (t: TestCore, id: string) => (await copiesOn(t, id)).map((c) => c.id).sort();
/** Both replicas' series row, the same on each. */
async function seriesOnBoth(id: string) {
  const [mac, phone] = [await readTask(sync.mac, id), await readTask(sync.phone, id)];
  expect(mac).toEqual(phone);
  return mac;
}

describe('a recurring task on two devices, the later write winning (ADR 200 decision 28)', () => {
  it('[DATA-59] [SYNC-06] one completes, the other then sets the anchor’s time: the later group wins whole, the task one occurrence back', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await runOp(sync.phone, updateTask, { id, patch: { do_time: '09:00' } });
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: FIXTURE_TODAY, do_time: '09:00', repeat_done: 1 });
    expect(await copyIds(sync.mac, id)).toEqual([copyOf(id, FIXTURE_TODAY)]);
  });

  it('[DATA-59] [SYNC-06] one moves the anchor date, the other then completes: the advance’s group wins whole, the move lost', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await runOp(sync.phone, updateTask, { id, patch: { do_date: '2026-10-01' } });
      await complete(sync.mac, id);
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 1 });
  });

  it('[DATA-59] [SYNC-06] one completes, the other then sets a different rule: its rule, the advance’s dates, the count from 0', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await repeatStored(sync.phone, id, WEEKLY_SUNDAYS);
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 0 });
    expect(JSON.parse(String((await rowOn(sync.mac, id))!.recurrence))).toMatchObject({ rule: WEEKLY_SUNDAYS });
  });

  it('[DATA-59] [SYNC-06] one sets a different rule, the other then completes: its rule, the advance’s dates and count', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await repeatStored(sync.phone, id, WEEKLY_SUNDAYS);
      await complete(sync.mac, id);
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 1 }); // the new rule's COUNT starts part-used
    expect(JSON.parse(String((await rowOn(sync.mac, id))!.recurrence))).toMatchObject({ rule: WEEKLY_SUNDAYS });
  });

  it('[DATA-59] [SYNC-06] one completes, the other then sets a due time: the due group stays where it was put, the anchor moves on', async () => {
    sync = await twoReplicas();
    const id = await daily(sync, { due_date: '2026-09-30' });
    await sync.concurrently(async () => {
      await complete(sync.mac, id); // the due date would move with the anchor, to 1 Oct
      await runOp(sync.phone, updateTask, { id, patch: { due_time: '17:00' } });
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', due_date: '2026-09-30', due_time: '17:00', repeat_done: 1 });
  });

  it('[DATA-59] [SYNC-06] one completes, the other changes the rule, the first undoes: the task stays advanced, and no copy', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    const undo = await completedOnStack(sync.mac, id);
    await sync.settled();
    await repeatStored(sync.phone, id, WEEKLY_SUNDAYS);
    await sync.settled();
    await undo.undo(sync.mac.ctx); // the rule and count are compared as one group, so the series row is kept
    await sync.settled();
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 0 });
    for (const t of [sync.mac, sync.phone]) expect(await copiesOn(t, id)).toEqual([]);
  });

  it('[DATA-59] [SYNC-06] one completes while the other deletes the task: deleted, and one copy', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await runOp(sync.phone, deleteTasks, { ids: [id] });
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(lifecycleOf((await rowOn(t, id))!)).not.toBe('live');
      expect(await copyIds(t, id)).toEqual([copyOf(id, FIXTURE_TODAY)]);
    }
  });

  it('[DATA-59] [SYNC-06] one completes an occurrence the other completed twice: the task back one occurrence, visibly; again rewrites that copy', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    sync.offline('iphone');
    await complete(sync.mac, id);
    await complete(sync.mac, id);
    await complete(sync.phone, id); // still on 27 Sep, later
    sync.online('iphone');
    await sync.settled();
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-28', repeat_done: 1 });
    expect(await copyIds(sync.mac, id)).toEqual([copyOf(id, FIXTURE_TODAY), copyOf(id, '2026-09-28')].sort());
    expect((await rowOn(sync.mac, copyOf(id, FIXTURE_TODAY)))![BOOKKEEPING]).toBe(sync.phone.ctx.device); // its completed_at the later device's
    await complete(sync.mac, id);
    await sync.settled();
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: '2026-09-29', repeat_done: 2 });
    expect(await copyIds(sync.phone, id)).toEqual([copyOf(id, FIXTURE_TODAY), copyOf(id, '2026-09-28')].sort()); // 28 Sep's rewritten, not a third
    expect((await rowOn(sync.phone, copyOf(id, '2026-09-28')))![BOOKKEEPING]).toBe(sync.mac.ctx.device);
  });

  it('[DATA-59] [SYNC-06] one undoes after the other’s identical advance synced: the task goes back one occurrence, the other’s copy stays', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    let undo!: Awaited<ReturnType<typeof completedOnStack>>;
    await sync.concurrently(async () => {
      undo = await completedOnStack(sync.mac, id);
      await complete(sync.phone, id); // the same dates and count, its copy's completed_at its own
    });
    await undo.undo(sync.mac.ctx);
    await sync.settled();
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: FIXTURE_TODAY, repeat_done: 0 });
    expect(await copyIds(sync.mac, id)).toEqual([copyOf(id, FIXTURE_TODAY)]);
    await complete(sync.mac, id);
    await sync.settled();
    expect(await copyIds(sync.phone, id)).toEqual([copyOf(id, FIXTURE_TODAY)]); // rewritten
    expect((await rowOn(sync.phone, copyOf(id, FIXTURE_TODAY)))![BOOKKEEPING]).toBe(sync.mac.ctx.device);
  });

  it('[DATA-59] [SYNC-06] B-131: the other completes the occurrence before the undo of it arrives: the undo wins, the task back and no copy', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      const undo = await completedOnStack(sync.mac, id);
      await complete(sync.phone, id);
      await undo.undo(sync.mac.ctx); // the phone's completion not yet here: the Mac puts back what it wrote, later
    });
    expect(await seriesOnBoth(id)).toMatchObject({ do_date: FIXTURE_TODAY, repeat_done: 0 });
    for (const t of [sync.mac, sync.phone]) expect(await copiesOn(t, id)).toEqual([]);
  });

  it('[DATA-59] [SYNC-06] one deletes a copy, the other’s later completion of that occurrence arrives: the copy back, whole', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    sync.offline('iphone');
    await complete(sync.mac, id);
    await runOp(sync.mac, deleteTasks, { ids: [copyOf(id, FIXTURE_TODAY)] });
    await complete(sync.phone, id);
    sync.online('iphone');
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await copiesOn(t, id)).toEqual([{ id: copyOf(id, FIXTURE_TODAY), status: 'done', tags: ['home'] }]);
  });

  it('[DATA-59] [SYNC-06] one edits a copy after the other’s completion of that occurrence: the edit stays', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    sync.offline('iphone');
    await complete(sync.mac, id);
    await complete(sync.phone, id);
    await runOp(sync.mac, updateTask, { id: copyOf(id, FIXTURE_TODAY), patch: { title: 'Watered the plants' } });
    sync.online('iphone');
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, copyOf(id, FIXTURE_TODAY))).toMatchObject({ title: 'Watered the plants', status: 'done' });
  });

  it('[DATA-59] [SYNC-06] one edits a copy, the other’s later completion of that occurrence arrives: the completion wins, the edit lost', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    sync.offline('iphone');
    await complete(sync.mac, id);
    await runOp(sync.mac, updateTask, { id: copyOf(id, FIXTURE_TODAY), patch: { title: 'Watered the plants' } });
    await complete(sync.phone, id);
    sync.online('iphone');
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, copyOf(id, FIXTURE_TODAY))).toMatchObject({ title: 'Water plants', status: 'done' });
  });

  it('[DATA-59] [SYNC-06] one completes a subtask while the other’s advance reopens it: later, it stays done, and is copied at the next completion', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    const step = await sync.mac.task({ title: 'Check the soil', parentId: id });
    await sync.settled();
    await sync.concurrently(async () => {
      await complete(sync.mac, step);
      await complete(sync.mac, id); // reopens the subtask, and copies it
      await complete(sync.phone, step);
    });
    for (const t of [sync.mac, sync.phone]) expect(await readTask(t, step)).toMatchObject({ status: 'done' });
    await complete(sync.mac, id);
    await sync.settled();
    for (const t of [sync.mac, sync.phone]) {
      expect(await readTask(t, step)).toMatchObject({ status: 'open' });
      expect(await readTask(t, doneCopyId(t.ctx, id, '2026-09-28', step))).toMatchObject({ status: 'done', parent_id: copyOf(id, '2026-09-28') });
    }
  });

  it('[DATA-59] [SYNC-06] the advance reopens a subtask after the other completed it: later, it is open, its copy kept', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    const step = await sync.mac.task({ title: 'Check the soil', parentId: id });
    await sync.settled();
    await sync.concurrently(async () => {
      await complete(sync.phone, step);
      await complete(sync.mac, step);
      await complete(sync.mac, id);
    });
    for (const t of [sync.mac, sync.phone]) {
      expect(await readTask(t, step)).toMatchObject({ status: 'open' });
      expect(await readTask(t, doneCopyId(t.ctx, id, FIXTURE_TODAY, step))).toMatchObject({ status: 'done' });
    }
  });

  it('[DATA-59] [SYNC-06] decision 34: an older build completes the series while another device moves it forward: done at the next date, with a copy', async () => {
    sync = await twoReplicas();
    const id = await daily(sync);
    await sync.concurrently(async () => {
      await complete(sync.mac, id);
      await writtenElsewhere(sync.phone, 'task', id, { status: 'done', completed_at: '2026-09-27T10:00:00.000Z' }, { device: sync.phone.ctx.device }); // as a build before ADR 200 completes any task
    });
    await sync.maintainAll();
    expect(await seriesOnBoth(id)).toMatchObject({ status: 'done', do_date: '2026-09-28', repeat_done: 1 }); // the series ends there
    expect(await copyIds(sync.mac, id)).toEqual([copyOf(id, FIXTURE_TODAY)]);
  });
});

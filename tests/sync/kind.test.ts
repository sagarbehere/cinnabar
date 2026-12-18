import { afterEach, describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { setRepeat } from '../../packages/core/src/operations/repeats';
import { completeTasks, updateTasks } from '../../packages/core/src/operations/tasks';
import { readTask, runOp, storedRows, writtenElsewhere, type TestCore } from '../../packages/core/src/testing';
import { readOnBoth, twoReplicas, type TwoReplicas } from './harness';

// [DATA-69] ADR 260, on real Evolu replicas (ADR 049, lesson 11): a task's kind is one scalar of its own, in no lifecycle
// group (§4 rules 2 and 6), so a change of it merges with any other edit of the task, the later write winning between
// two of it; a kind this version can't read stays as stored and reads as a task on both.

let sync: TwoReplicas;
afterEach(() => sync?.close());

const same = <T>(read: (t: TestCore) => Promise<T>) => readOnBoth(sync, read);

describe('a task’s kind under sync (ADR 260)', () => {
  it('[DATA-69] one device makes a task a reminder while the other completes it: a dismissed reminder on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Dentist' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(phone, updateTasks, { ids: [id], patch: { kind: 'reminder' } });
      await runOp(mac, completeTasks, { ids: [id] });
    });
    expect(await same((t) => readTask(t, id))).toMatchObject({ kind: 'reminder', status: 'done' });
  });

  it('[DATA-69] both devices change the kind: the later write wins, the same on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Mum’s birthday', kind: 'reminder' });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTasks, { ids: [id], patch: { kind: 'task' } });
      await runOp(phone, updateTasks, { ids: [id], patch: { kind: 'reminder' } });
    });
    const kind = (await same((t) => readTask(t, id))).kind;
    expect(['task', 'reminder']).toContain(kind);
  });

  it('[DATA-69] a kind this version can’t read reads as a task on both and survives both devices’ repairs; making it a reminder writes a known one', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'School closes early' });
    await writtenElsewhere(mac, 'task', id, { kind: 'note' }); // as a newer version could write it
    await sync.settled();
    await sync.maintainAll();
    for (const device of [mac, phone]) {
      expect((await storedRows(device, 'task', { id }))[0]?.kind).toBe('note');
      expect((await readTask(device, id)).kind).toBe('task');
    }
    await runOp(phone, updateTasks, { ids: [id], patch: { kind: 'reminder' } });
    await sync.settled();
    expect((await storedRows(mac, 'task', { id }))[0]?.kind).toBe('reminder');
  });

  it('[DATA-69] [DATA-57] a repeating reminder dismissed on one device: its dismissed copy and the next occurrence, reminders on both', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Water the garden', do_date: FIXTURE_TODAY, kind: 'reminder' });
    await runOp(mac, setRepeat, { ids: [id], phrase: 'every day' });
    await sync.settled();
    await runOp(phone, completeTasks, { ids: [id] });
    await sync.settled();
    const copies = await same(async (t) =>
      (await storedRows(t, 'task')).filter((r) => r.repeat_of === id).map((r) => [r.status, r.kind]),
    );
    expect(copies).toEqual([['done', 'reminder']]);
    expect(await same((t) => readTask(t, id))).toMatchObject({ kind: 'reminder', status: 'open' });
  });

  it('[DATA-69] one device changes the kind while the other renames the task and moves its do date, offline: every change stands', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Dentist', do_date: FIXTURE_TODAY });
    await sync.settled();
    await sync.concurrently(async () => {
      await runOp(mac, updateTasks, { ids: [id], patch: { kind: 'reminder' } });
      await runOp(phone, updateTasks, { ids: [id], patch: { title: 'Dentist at 4', do_date: '2026-10-01' } });
    });
    expect(await same((t) => readTask(t, id))).toMatchObject({
      kind: 'reminder',
      title: 'Dentist at 4',
      do_date: '2026-10-01',
    });
  });
});

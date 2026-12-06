import { afterEach, describe, expect, it } from 'vitest';
import { completeTasks } from '../../packages/core/src/operations/tasks';
import { readTask, runOp, storedRows, writtenElsewhere } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-06] ADR 113, ADR 251: a stored status neither open nor done, on real Evolu replicas (ADR 049): read as open, never
// written over by a repair on either device.

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('a stray status under sync', () => {
  it('[DATA-06] survives both devices’ repairs as stored, its completed_at too, read as open on both; completing it writes done', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    const stray = { status: 'cancelled', completed_at: '2026-09-27T08:00:00.000Z' }; // as a newer version could write it
    await writtenElsewhere(mac, 'task', id, stray);
    await sync.settled();
    expect((await readTask(phone, id)).status).toBe('open');

    await sync.maintainAll();
    for (const device of [mac, phone]) {
      expect((await storedRows(device, 'task', { id }))[0]).toMatchObject(stray);
      expect((await readTask(device, id)).status).toBe('open');
    }

    await runOp(phone, completeTasks, { ids: [id] });
    await sync.settled();
    expect((await storedRows(mac, 'task', { id }))[0]?.status).toBe('done');
  });
});

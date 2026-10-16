import { afterEach, describe, expect, it } from 'vitest';
import { maintenance } from '../../packages/core/src/maintenance';
import { readTask, storedRows, writtenElsewhere } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-06] ADR 113: a stored status neither open nor done, repaired on real Evolu replicas (ADR 049).

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('a stray status under sync', () => {
  it('[DATA-06] repaired on both devices at once, alike, and read as open throughout', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const id = await mac.task({ title: 'Plan trip' });
    await writtenElsewhere(mac, 'task', id, { status: 'cancelled', completed_at: '2026-09-27T08:00:00.000Z' }); // as an older version could write it
    await sync.settled();
    expect((await readTask(phone, id)).status).toBe('open');

    await sync.concurrently(async () => {
      await maintenance(mac.ctx);
      await maintenance(phone.ctx);
    });
    const [macRow] = await storedRows(mac, 'task', { id });
    expect(await storedRows(phone, 'task', { id })).toEqual([macRow]);
    expect([macRow!.status, macRow!.completed_at, macRow!.updated_by]).toEqual(['open', null, 'repair']);
  });
});

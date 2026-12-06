import { afterEach, describe, expect, it } from 'vitest';
import { readTask, storedLocally, storedRows } from '../../packages/core/src/testing';
import { twoReplicas, type TwoReplicas } from './harness';

// [DATA-13] ADR 250 decision 15: a local table's rows stay on the device that wrote them, on real Evolu replicas
// through a relay; a synced row written after one arrives.

let sync: TwoReplicas;
afterEach(() => sync?.close());

describe('local tables under sync', () => {
  it('[DATA-13] a local row never reaches the other replica; a synced row written after it does', async () => {
    sync = await twoReplicas();
    const { mac, phone } = sync;
    const step = mac.storage.createId();
    await storedLocally(mac, '_agent_step', step, { token: 't', at: '2026-12-06T10:00:00.000Z', body: '{}' });
    const task = await mac.task({ title: 'Synced' });
    await sync.settled();
    expect((await readTask(phone, task)).title).toBe('Synced'); // the marker: what the Mac wrote since has arrived
    expect((await storedRows(mac, '_agent_step')).map((r) => r.id)).toEqual([step]);
    expect(await storedRows(phone, '_agent_step')).toEqual([]);
  });
});

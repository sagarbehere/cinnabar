import type { LocalTableName } from '../../packages/storage/src/adapter';
import { LOCAL_SCHEMA } from '../../packages/storage/src/schema';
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
    const tables = Object.keys(LOCAL_SCHEMA).filter((n): n is Exclude<LocalTableName, '_ui'> => n !== '_ui'); // every agent table
    const ids = new Map(tables.map((table) => [table, mac.storage.createId()]));
    for (const [table, id] of ids) await storedLocally(mac, table, id, { token: 't', at: '2026-12-06T10:00:00.000Z' });
    const task = await mac.task({ title: 'Synced' });
    await sync.settled();
    expect((await readTask(phone, task)).title).toBe('Synced'); // the marker: what the Mac wrote since has arrived
    for (const [table, id] of ids) {
      expect((await storedRows(mac, table)).map((r) => r.id)).toEqual([id]);
      expect(await storedRows(phone, table)).toEqual([]);
    }
  });
});

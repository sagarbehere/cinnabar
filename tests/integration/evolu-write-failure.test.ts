import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { StorageWriteError, type StorageFault } from '../../packages/storage/src/adapter';
import { openEvoluNode } from '../../packages/storage/src/evolu/node';
import type { OpenedEvolu } from '../../packages/storage/src/evolu/open';

// ADR 052 (Q72, R-141), on real Evolu: when SQLite can't store a write, Evolu drops its completion callback;
// the adapter rejects it with `StorageWriteError` instead of leaving it waiting, and a later sound write is stored.

let opened: OpenedEvolu | undefined;
afterEach(async () => {
  await opened?.dispose();
  opened = undefined;
});

const task = (id: string, title: string) => ({ type: 'upsert' as const, table: 'task' as const, id, values: { title, status: 'open', order_key: 'a0' } });

describe('a write SQLite fails to store, on Evolu (R-141)', () => {
  it('[UI-73] mutate rejects with StorageWriteError, the fault is reported, and a write once SQLite recovers is stored', async () => {
    let failing = false;
    const faults: StorageFault[] = [];
    opened = await openEvoluNode({
      appName: 'write-failure-test', dir: tmpdir(), memoryOnly: true, isolated: true, failWrites: () => failing, onFault: (f) => void (f && faults.push(f)),
    });
    const { adapter } = opened;
    const lost = adapter.createId();
    failing = true;
    await expect(adapter.mutate([task(lost, 'lost')])).rejects.toBeInstanceOf(StorageWriteError);
    expect(faults.map((f) => f.kind)).toContain('runtime');
    failing = false;
    const kept = adapter.createId();
    await adapter.mutate([task(kept, 'kept')]);
    expect(await adapter.query({ sql: 'SELECT id FROM task WHERE id IN (?, ?)', params: [lost, kept] })).toEqual([{ id: kept }]);
  });
});

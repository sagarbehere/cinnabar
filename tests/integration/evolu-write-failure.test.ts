import { afterEach, describe, expect, it } from 'vitest';
import { StorageWriteError, type StorageFault } from '../../packages/storage/src/adapter';
import { openTestEvolu } from '../../packages/storage/src/testing';
import type { OpenedEvolu } from '../../packages/storage/src/evolu/open';

// ADR 052 (Q72, R-141), on real Evolu: when SQLite can't store a write, Evolu drops its completion callback;
// the adapter rejects it with `StorageWriteError` instead of leaving it waiting, and a later sound write is stored.

let opened: OpenedEvolu | undefined;
afterEach(async () => {
  await opened?.dispose();
  opened = undefined;
});

const task = (id: string, title: string) => ({
  type: 'upsert' as const,
  table: 'task' as const,
  id,
  values: { title, status: 'open', order_key: 'a0' },
});

describe('a write SQLite fails to store, on Evolu (R-141)', () => {
  it("[UI-73] mutate rejects with StorageWriteError, the error goes to onError and isn't a fault by itself, and a write once SQLite recovers is stored", async () => {
    let failing = false;
    const faults: (StorageFault | null)[] = [];
    const errors: unknown[] = [];
    opened = await openTestEvolu('write-failure-test', {
      isolated: true,
      failWrites: () => failing,
      faults: { onFault: (f) => void faults.push(f), onError: (e) => void errors.push(e) },
    });
    const { adapter } = opened;
    await adapter.mutate([task(adapter.createId(), 'first')]); // Evolu 8.26 starts the database at its first use: a disk full then refuses it (B-31's test)
    const lost = adapter.createId();
    failing = true;
    const rejected = adapter.mutate([task(lost, 'lost')]);
    await expect(rejected).rejects.toBeInstanceOf(StorageWriteError);
    // ADR 052 (2026-10-22): the rejection is the banner's (the store reports it); the store's error only goes to the console.
    expect(errors).toEqual([expect.objectContaining({ type: 'UnknownError' })]);
    await expect(rejected).rejects.toMatchObject({ cause: errors[0] });
    expect(faults).toEqual([]);
    failing = false;
    const kept = adapter.createId();
    await adapter.mutate([task(kept, 'kept')]);
    expect(await adapter.query({ sql: 'SELECT id FROM task WHERE id IN (?, ?)', params: [lost, kept] })).toEqual([
      { id: kept },
    ]);
  });

  it("[UI-73] a write SQLite stores right after one it fails is kept, and isn't reported as failed: only the failed one rejects", async () => {
    let failNext = false;
    opened = await openTestEvolu('write-failure-test-2', {
      isolated: true,
      failWrites: () => (failNext ? ((failNext = false), true) : false), // the next write statement fails, once
    });
    const { adapter } = opened;
    await adapter.mutate([task(adapter.createId(), 'first')]); // the database started, as above
    const [lost, kept] = [adapter.createId(), adapter.createId()];
    failNext = true;
    const a = adapter.mutate([task(lost, 'lost')]);
    await Promise.resolve();
    await Promise.resolve();
    const b = adapter.mutate([task(kept, 'kept')]); // issued while A's error is on its way
    await expect(a).rejects.toBeInstanceOf(StorageWriteError);
    await expect(b).resolves.toBeUndefined();
    expect(await adapter.query({ sql: 'SELECT id FROM task WHERE id IN (?, ?)', params: [lost, kept] })).toEqual([
      { id: kept },
    ]);
  });
});

describe('local and synced rows in one transaction, on Evolu (ADR 250 decision 15)', () => {
  it('[SYNC-02] when storing the synced row fails after the local row is written, neither is stored', async () => {
    let failing = false;
    const written: string[] = []; // the write statements of the failing batch, in order
    opened = await openTestEvolu('local-and-synced-test', {
      isolated: true,
      // Evolu writes a batch's local rows in its loop and its synced rows after it (`handleMutation`): failing the
      // synced row's history write fails it once the local row is in, so only the shared transaction undoes both.
      failWrites: (sql) => {
        if (failing) written.push(sql);
        return failing && sql.includes('evolu_history');
      },
      faults: { onFault: () => undefined, onError: () => undefined },
    });
    const { adapter } = opened;
    await adapter.mutate([task(adapter.createId(), 'first')]); // the database started, as above
    const [local, synced] = [adapter.createId(), adapter.createId()];
    failing = true;
    const both = adapter.mutate([
      {
        type: 'upsert',
        table: '_agent_step',
        id: local,
        values: { token: 't', at: '2026-12-06T10:00:00.000Z', body: '{}' },
      },
      task(synced, 'lost'),
    ]);
    await expect(both).rejects.toBeInstanceOf(StorageWriteError);
    failing = false;
    // the local row was written first, so only the transaction can have taken it back
    const localWrite = written.findIndex((sql) => sql.includes('"_agent_step"'));
    const failed = written.findIndex((sql) => sql.includes('evolu_history'));
    expect(localWrite).toBeGreaterThanOrEqual(0);
    expect(localWrite).toBeLessThan(failed);
    expect(await adapter.query({ sql: 'SELECT id FROM _agent_step WHERE id = ?', params: [local] })).toEqual([]);
    expect(await adapter.query({ sql: 'SELECT id FROM task WHERE id = ?', params: [synced] })).toEqual([]);
  });
});

describe('a database Evolu refuses, on Evolu (B-31)', () => {
  it('[UI-73] a refusal while the app runs is a runtime fault (the banner), forwarded once through openEvolu; its writes are rejected', async () => {
    const faults: (StorageFault | null)[] = [];
    const errors: unknown[] = [];
    const defects: unknown[] = [];
    opened = await openTestEvolu('refusal-test', {
      isolated: true,
      failWrites: () => true, // its schema can't be written, so its database worker fails while starting: Evolu refuses the database
      reportDefect: (d) => void defects.push(d),
      faults: { onFault: (f) => void faults.push(f), onError: (e) => void errors.push(e) },
    });
    await expect(opened.adapter.mutate([task(opened.adapter.createId(), 'refused')])).rejects.toBeInstanceOf(
      StorageWriteError,
    );
    await expect.poll(() => defects.length).toBeGreaterThan(0);
    expect(faults).toEqual([{ kind: 'runtime', detail: expect.objectContaining({ type: 'UnknownError' }) }]);
    await expect.poll(() => errors).toContainEqual(faults[0]!.detail); // the error store gets it too, as an UnknownError: the console's, not a second banner
  });
});

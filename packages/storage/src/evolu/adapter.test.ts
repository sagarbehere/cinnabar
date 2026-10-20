import { describe, expect, it } from 'vitest';
import { StorageWriteError } from '../adapter';
import { createEvoluStorage } from './adapter';
import type { ErrorStore } from './faults';

// ADR 052 (Q72, R-141): Evolu drops a write's completion callback when it can't store the write; the adapter
// rejects the writes waiting then, rather than leave them waiting for ever.

/** An Evolu that completes a write only when told, and an error store the test sets. */
function fakeEvolu() {
  const completions: (() => void)[] = [];
  const write = (_table: string, _row: unknown, options?: { onComplete?: () => void }) => {
    if (options?.onComplete) completions.push(options.onComplete);
  };
  let error: unknown = null;
  const listeners: (() => void)[] = [];
  const errors: ErrorStore = { get: () => error, subscribe: (l) => listeners.push(l) };
  return {
    evolu: { upsert: write, update: write } as never,
    errors,
    completeAll: () => completions.splice(0).forEach((c) => c()),
    fail: (e: unknown) => ((error = e), listeners.forEach((l) => l())),
  };
}

describe('a write Evolu fails to store (R-141)', () => {
  it('[UI-73] mutate and localState.set reject with StorageWriteError when Evolu reports an error while they wait', async () => {
    const f = fakeEvolu();
    const { adapter, localState } = createEvoluStorage(f.evolu, f.errors);
    const write = adapter.mutate([{ type: 'upsert', table: 'task', id: 'a'.repeat(22), values: { title: 'x' } }]);
    const set = localState.set('lastView', 'v');
    const cause = { type: 'UnknownError', error: 'disk full' };
    f.fail(cause);
    await expect(write).rejects.toBeInstanceOf(StorageWriteError);
    await expect(write).rejects.toMatchObject({ cause });
    await expect(set).rejects.toBeInstanceOf(StorageWriteError);
  });

  it('[SYNC-02] a write that completed stays done; an error after it rejects only the writes still waiting', async () => {
    const f = fakeEvolu();
    const { adapter } = createEvoluStorage(f.evolu, f.errors);
    const done = adapter.mutate([{ type: 'upsert', table: 'task', id: 'a'.repeat(22), values: { title: 'x' } }]);
    f.completeAll();
    await expect(done).resolves.toEqual({ ids: ['a'.repeat(22)] });
    const waiting = adapter.mutate([{ type: 'upsert', table: 'task', id: 'b'.repeat(22), values: { title: 'y' } }]);
    f.fail({ type: 'UnknownError' });
    await expect(waiting).rejects.toBeInstanceOf(StorageWriteError);
    f.fail(null); // Evolu clears its error: nothing else happens
  });
});

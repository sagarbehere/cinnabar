import { describe, expect, it } from 'vitest';
import type { StorageFault } from '../adapter';
import { forwardFaults, forwardRefusals, storageFault } from './faults';

describe('storage faults (ADR 052)', () => {
  it('[UI-73] Evolu errors are classified; anything unrecognised is a runtime fault', () => {
    expect(storageFault({ type: 'UnsupportedDbVersionError', storedVersion: 2, supportedVersion: 1 }).kind).toBe(
      'needs-newer-version',
    );
    expect(storageFault({ type: 'OtherBuildRunningError' }).kind).toBe('other-version-open');
    expect(storageFault({ type: 'DatabaseHeldError' }).kind).toBe('held-elsewhere');
    expect(storageFault({ type: 'UnknownError', error: 'x' }).kind).toBe('runtime');
    expect(storageFault(new Error('boom')).kind).toBe('runtime');
    expect(storageFault('text').kind).toBe('runtime');
  });

  const testStore = () => {
    let current: unknown = null;
    const listeners: (() => void)[] = [];
    return {
      get: () => current,
      subscribe: (l: () => void) => (listeners.push(l), () => void listeners.splice(listeners.indexOf(l), 1)),
      set: (v: unknown) => {
        current = v;
        listeners.forEach((l) => l());
      },
    };
  };

  it('[UI-73] an error with no database to use is forwarded, and so is its clearing (bug 5: a wait for another version ends)', () => {
    const store = testStore();
    const seen: (StorageFault['kind'] | null)[] = [];
    forwardFaults(
      store,
      (f) => seen.push(f?.kind ?? null),
      () => {
        throw new Error('not an error');
      },
    );
    store.set({ type: 'OtherBuildRunningError' });
    store.set(null);
    store.set({ type: 'UnsupportedDbVersionError', storedVersion: 2, supportedVersion: 1 });
    expect(seen).toEqual(['other-version-open', null, 'needs-newer-version']);
  });

  it("[UI-73] a sync's error, or another tab's, in the store is no fault: it goes to onError (ADR 052, B-31)", () => {
    const store = testStore();
    const faults: unknown[] = [];
    const errors: unknown[] = [];
    forwardFaults(
      store,
      (f) => faults.push(f),
      (e) => errors.push(e),
    );
    // What Evolu stores when SQLite couldn't store a received sync change: its route error, wrapped as an UnknownError.
    const syncError = { type: 'UnknownError', error: { type: 'SyncRouteError', reason: 'SQLITE_FULL' } };
    const otherTab = { type: 'UnknownError', error: ['console.error from another tab'] };
    store.set(syncError);
    store.set(otherTab);
    expect(faults).toEqual([]);
    expect(errors).toEqual([syncError, otherTab]);
  });

  it('[UI-73] a refusal of this database while it runs is a fault, once until it ends, though the sync state it is read from changes', () => {
    const refusal = testStore();
    const seen: StorageFault[] = [];
    forwardRefusals(refusal, (f) => seen.push(f));
    const refused = { type: 'UnknownError', error: 'the database worker threw' };
    refusal.set(refused);
    refusal.set(refused);
    refusal.set({ ...refused });
    expect(seen).toEqual([{ kind: 'runtime', detail: refused }]);
    refusal.set(null);
    refusal.set({ type: 'DatabaseHeldError' });
    expect(seen.map((f) => f.kind)).toEqual(['runtime', 'held-elsewhere']);
  });

  it('[UI-73] once stopped, neither forwards anything: the store is the window’s, and outlives a database closed (B-74)', () => {
    const store = testStore();
    const seen: unknown[] = [];
    const stops = [
      forwardFaults(
        store,
        (f) => seen.push(f),
        (e) => seen.push(e),
      ),
      forwardRefusals(store, (f) => seen.push(f)),
    ];
    for (const stop of stops) stop();
    store.set({ type: 'DatabaseHeldError' });
    expect(seen).toEqual([]);
  });

  it('[UI-73] a refusal already there when forwarding starts is forwarded at once', () => {
    const refusal = testStore();
    refusal.set({ type: 'UnknownError', error: 'refused before' });
    const seen: StorageFault['kind'][] = [];
    forwardRefusals(refusal, (f) => seen.push(f.kind));
    expect(seen).toEqual(['runtime']);
  });
});

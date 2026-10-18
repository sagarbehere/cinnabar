import { describe, expect, it } from 'vitest';
import type { StorageFault } from '../adapter';
import { forwardFaults, storageFault } from './faults';

describe('storage faults (ADR 052)', () => {
  it('[UI-73] Evolu errors are classified; anything unrecognised is a runtime fault', () => {
    expect(storageFault({ type: 'UnsupportedDbVersionError', storedVersion: 2, supportedVersion: 1 }).kind).toBe('needs-newer-version');
    expect(storageFault({ type: 'OtherBuildRunningError' }).kind).toBe('other-version-open');
    expect(storageFault({ type: 'DatabaseHeldError' }).kind).toBe('held-elsewhere');
    expect(storageFault({ type: 'UnknownError', error: 'x' }).kind).toBe('runtime');
    expect(storageFault(new Error('boom')).kind).toBe('runtime');
    expect(storageFault('text').kind).toBe('runtime');
  });

  it('[UI-73] an error is forwarded, and so is its clearing (bug 5: a wait for another version ends)', () => {
    let current: unknown = null;
    const listeners: (() => void)[] = [];
    const store = { get: () => current, subscribe: (l: () => void) => listeners.push(l) };
    const seen: (StorageFault['kind'] | null)[] = [];
    forwardFaults(store, (f) => seen.push(f?.kind ?? null));
    const set = (v: unknown) => { current = v; listeners.forEach((l) => l()); };
    set({ type: 'OtherBuildRunningError' });
    set(null);
    expect(seen).toEqual(['other-version-open', null]);
  });
});

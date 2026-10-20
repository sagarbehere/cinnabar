// [UI-73] Evolu's errors as storage faults (ADR 052): Evolu's error types stay behind the adapter.
import type { EvoluError } from '@evolu/common/local-first';
import type { StorageFault } from '../adapter';

// Typed by Evolu's own errors, so an upgrade that drops or renames one stops this compiling.
const KINDS: Partial<Record<EvoluError['type'], StorageFault['kind']>> = {
  UnsupportedDbVersionError: 'needs-newer-version',
  OtherBuildRunningError: 'other-version-open',
  DatabaseHeldError: 'held-elsewhere',
};

/** Which fault an Evolu error is; anything unrecognised (`UnknownError` included) is a runtime fault. */
export function storageFault(error: unknown): StorageFault {
  const type = typeof error === 'object' && error !== null && 'type' in error ? String(error.type) : '';
  return { kind: (KINDS as Partial<Record<string, StorageFault['kind']>>)[type] ?? 'runtime', detail: error };
}

/** Evolu's error store, as the adapter and `forwardFaults` read it. */
export interface ErrorStore {
  get: () => unknown;
  subscribe: (listener: () => void) => unknown;
}

/**
 * Forwards Evolu's error store as faults, and `null` when Evolu clears it: an "other version open"
 * wait ends that way, and the app must hear it (bug 5 of the 2026-10-01 decisions).
 */
export function forwardFaults(store: ErrorStore, onFault: (fault: StorageFault | null) => void): void {
  store.subscribe(() => {
    const error = store.get();
    onFault(error ? storageFault(error) : null);
  });
}

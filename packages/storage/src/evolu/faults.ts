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
  /** Returns how to stop listening. */
  subscribe: (listener: () => void) => () => void;
}

/**
 * Forwards Evolu's error store (ADR 052, amended 2026-10-22): an error with no database to use as its fault, and
 * `null` when Evolu clears it: an "other version open" wait ends that way, and the app must hear it (bug 5 of the
 * 2026-10-01 decisions). Every other error (an `UnknownError`: any tab's or any build's, a sync's included) goes to
 * `onError`, not the banner: a write of this window's it failed is rejected by the adapter, and a refusal of its
 * database comes by `forwardRefusals`. Returns how to stop: the store is the window's, shared by every database it opens.
 */
export function forwardFaults(
  store: ErrorStore,
  onFault: (fault: StorageFault | null) => void,
  onError: (error: unknown) => void,
): () => void {
  return store.subscribe(() => {
    const error = store.get();
    if (!error) return onFault(null);
    const fault = storageFault(error);
    if (fault.kind === 'runtime') onError(error);
    else onFault(fault);
  });
}

/**
 * [UI-73] Forwards a refusal of this window's database while it runs as its fault (an `UnknownError`'s is `runtime`: the
 * banner), once until the refusal ends: Evolu's sync state, which it is read from, changes many times meanwhile. Returns how to stop.
 */
export function forwardRefusals(refusal: ErrorStore, onFault: (fault: StorageFault) => void): () => void {
  let last: unknown = null;
  const check = () => {
    const refused = refusal.get();
    if (refused && !last) onFault(storageFault(refused));
    last = refused;
  };
  const stop = refusal.subscribe(check);
  check();
  return stop;
}

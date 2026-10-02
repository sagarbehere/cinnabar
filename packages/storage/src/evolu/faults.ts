// [UI-73] Evolu's errors as storage faults (ADR 052): Evolu's error types stay behind the adapter.
import type { StorageFault } from '../adapter';

const KINDS: Record<string, StorageFault['kind']> = {
  UnsupportedDbVersionError: 'needs-newer-version',
  OtherBuildRunningError: 'other-version-open',
  ProtocolError: 'sync',
  DecryptWithXChaCha20Poly1305Error: 'sync',
  StorageQuotaError: 'sync', // the relay's quota
};

/** Which fault an Evolu error is; anything unrecognised (`UnknownError` included) is a runtime fault. */
export function storageFault(error: unknown): StorageFault {
  const type = typeof error === 'object' && error !== null && 'type' in error ? String(error.type) : '';
  return { kind: KINDS[type] ?? 'runtime', detail: error };
}

/**
 * Forwards Evolu's error store as faults, and `null` when Evolu clears it: an "other version open"
 * wait ends that way, and the app must hear it (bug 5 of the 2026-10-01 decisions).
 */
export function forwardFaults(store: { get(): unknown; subscribe(listener: () => void): unknown }, onFault: (fault: StorageFault | null) => void): void {
  store.subscribe(() => {
    const error = store.get();
    onFault(error ? storageFault(error) : null);
  });
}

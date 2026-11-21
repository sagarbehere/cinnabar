// [UI-76] Evolu's sync state as storage's `SyncStatus` (ADR 143): Evolu's types stay behind the adapter.
import { syncStateToOwnerSyncStatus, syncStateToRelaySyncStates, type SyncRouteError } from '@evolu/common/local-first';
import type { SyncProblem, SyncStatus } from '../adapter';

// Typed by Evolu's own errors, so an upgrade that drops or renames one stops this compiling. Anything else is `other`.
const PROBLEMS: Partial<Record<SyncRouteError['type'], SyncProblem>> = {
  ProtocolQuotaError: 'quota',
  ProtocolVersionError: 'version',
  ProtocolWriteKeyError: 'write-key',
  StorageQuotaError: 'device-storage',
  UnknownError: 'device-storage', // this device couldn't store what the relay sent, e.g. a full disk
};

type Relays = ReturnType<typeof syncStateToRelaySyncStates>;

/** Every connection is lost: since the last of them went (after a sleep, when it was replaced after waking). */
function lostSince(relays: Relays): SyncStatus {
  const lost = relays.flatMap(({ transport: { connection } }) =>
    connection.type === 'Disconnected' ? [connection.disconnectedAt] : [],
  );
  return { state: 'lost', since: Math.max(...lost) };
}

/**
 * [UI-76] ADR 194: up to date since the newest `completeAt` of the routes that are complete, which a quiet connection
 * keeps true; Evolu reads *Synced* only while one is.
 */
const upToDateSince = (relays: Relays): number =>
  Math.max(...relays.flatMap(({ route }) => (route.type === 'Complete' ? [route.completeAt] : [])));

/**
 * [UI-76] This owner's status in the database `name`, from a snapshot of Evolu's sync state (null before the first):
 * Evolu's own reading (`syncStateToOwnerSyncStatus`), with since when it is up to date while synced, since when every
 * connection is lost, and whether its error stopped syncing or only skipped a change.
 */
export function readSyncStatus(...[state, name, ownerId]: Parameters<typeof syncStateToOwnerSyncStatus>): SyncStatus {
  const status = syncStateToOwnerSyncStatus(state, name, ownerId);
  const relays = syncStateToRelaySyncStates(state, name, ownerId);
  switch (status.type) {
    case 'NoRelays':
      return { state: 'none' };
    case 'Syncing':
      return { state: 'syncing' };
    case 'Synced':
      return { state: 'synced', upToDateSince: upToDateSince(relays) };
    case 'Disconnected':
      return lostSince(relays);
    case 'Error': {
      // Evolu's error is the newest failure, or with none, the newest change skipped while the rest syncs. A skip
      // stays while a connection is lost (it recurs every round), so then the lost connection is what's true.
      if (relays.some(({ route }) => route.type === 'Pending' && route.failure !== null)) {
        return { state: 'failed', problem: PROBLEMS[status.error.type] ?? 'other', detail: status.error.type };
      }
      if (relays.every(({ transport }) => transport.connection.type === 'Disconnected')) return lostSince(relays);
      return { state: 'skipped', detail: status.error.type };
    }
  }
}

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

const latest = (times: readonly (number | null)[]): number | null =>
  times.reduce<number | null>((max, t) => (t !== null && (max === null || t > max) ? t : max), null);

/** Every connection is lost: since the last of them went. */
function lostSince(relays: ReturnType<typeof syncStateToRelaySyncStates>, syncedAt: number | null): SyncStatus {
  const lost = relays.flatMap(({ transport: { connection } }) => (connection.type === 'Disconnected' ? [connection.disconnectedAt] : []));
  return { state: 'lost', since: Math.max(...lost), syncedAt };
}

/**
 * [UI-76] ADR 185: when a relay last answered: the last frame received through a route (a failure's excepted, which
 * synced nothing), else the last complete round; not only the last complete round, which a quiet account rarely makes.
 */
const answeredAt = ({ route }: ReturnType<typeof syncStateToRelaySyncStates>[number]): number | null =>
  latest([route.completeAt, route.type === 'Pending' && route.failure !== null ? null : route.lastReceivedAt]);

/**
 * [UI-76] This owner's status in the database `name`, from a snapshot of Evolu's sync state (null before the first):
 * Evolu's own reading (`syncStateToOwnerSyncStatus`), with when a relay last answered for it (`answeredAt`), when every
 * connection is lost, since when (the last to go), and whether its error stopped syncing or only skipped a change.
 */
export function readSyncStatus(...[state, name, ownerId]: Parameters<typeof syncStateToOwnerSyncStatus>): SyncStatus {
  const status = syncStateToOwnerSyncStatus(state, name, ownerId);
  const relays = syncStateToRelaySyncStates(state, name, ownerId);
  const syncedAt = latest(relays.map(answeredAt));
  switch (status.type) {
    case 'NoRelays':
      return { state: 'none' };
    case 'Syncing':
      return { state: 'syncing', syncedAt };
    case 'Synced':
      return { state: 'synced', syncedAt };
    case 'Offline':
      return lostSince(relays, syncedAt);
    case 'Error': {
      // Evolu's error is the newest failure, or with none, the newest change skipped while the rest syncs. A skip
      // stays while a connection is lost (it recurs every round), so then the lost connection is what's true.
      if (relays.some(({ route }) => route.type === 'Pending' && route.failure !== null)) {
        return { state: 'failed', problem: PROBLEMS[status.error.type] ?? 'other', detail: status.error.type, syncedAt };
      }
      if (relays.every(({ transport }) => transport.connection.type === 'Disconnected')) return lostSince(relays, syncedAt);
      return { state: 'skipped', detail: status.error.type, syncedAt };
    }
  }
}

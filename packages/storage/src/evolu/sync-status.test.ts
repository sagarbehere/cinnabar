import {
  createId,
  createUnknownError,
  Millis,
  NonNegativeInt,
  RelayUrl,
  testCreateDeps,
  testName,
} from '@evolu/common';
import {
  testAppOwner,
  type PendingSyncRoute,
  type SyncConnection,
  type SyncRoute,
  type SyncState,
  type SyncTransportId,
} from '@evolu/common/local-first';
import { describe, expect, it } from 'vitest';
import { readSyncStatus } from './sync-status';

// Snapshots as Evolu's shared worker sends them, one route per relay (the shapes of Evolu's own examples).
const deps = testCreateDeps();
const primary = createId<'SyncTransport'>(deps);
const backup = createId<'SyncTransport'>(deps);
const at = (ms: number) => Millis.orThrow(ms);

const stateOf = (connections: readonly SyncConnection[], routes: readonly SyncRoute[]): SyncState => ({
  transports: connections.map((connection, i) => ({
    type: 'WebSocket',
    id: i === 0 ? primary : backup,
    label: RelayUrl.orThrow('wss://relay.example/'),
    connection,
  })),
  tenants: [{ type: 'Active', name: testName, owners: [{ type: 'Writable', ownerId: testAppOwner.id, routes }] }],
});
const pending = (transportId: SyncTransportId, completeAt: number | null = null): PendingSyncRoute => ({
  type: 'Pending',
  transportId,
  failure: null,
  skippedError: null,
  completeAt: completeAt === null ? null : at(completeAt),
  lastSentAt: null,
  lastReceivedAt: null,
});
const complete = (transportId: SyncTransportId, completeAt: number): SyncRoute => ({
  type: 'Complete',
  transportId,
  completeAt: at(completeAt),
  lastSentAt: at(completeAt),
  lastReceivedAt: null,
});
const open: SyncConnection = { type: 'Open', openedAt: at(1000), error: null };
const lost = (disconnectedAt: number): SyncConnection => ({
  type: 'Disconnected',
  disconnectedAt: at(disconnectedAt),
  openedAt: null,
  error: { type: 'WebSocketConnectError', at: at(disconnectedAt) },
});
const statusOf = (state: SyncState | null) => readSyncStatus(state, testName, testAppOwner.id);

describe('the sync status as storage reads it (ADR 143)', () => {
  it('[UI-76] nothing syncs the owner before the first snapshot, or with no relay', () => {
    expect(statusOf(null)).toEqual({ state: 'none' });
    expect(statusOf(stateOf([], []))).toEqual({ state: 'none' });
  });

  it('[UI-76] syncing has no time; synced is up to date since the newest complete route', () => {
    expect(statusOf(stateOf([{ type: 'Connecting' }], [pending(primary)]))).toEqual({ state: 'syncing' });
    expect(statusOf(stateOf([open], [pending(primary, 4000)]))).toEqual({ state: 'syncing' });
    expect(statusOf(stateOf([open, open], [complete(primary, 5000), complete(backup, 7000)]))).toEqual({
      state: 'synced',
      upToDateSince: 7000,
    });
  });

  it('[UI-76] [SYNC-24] ADR 194: a quiet connection’s later frames don’t move the time, and a route not complete now doesn’t count', () => {
    const quiet: SyncRoute = {
      type: 'Complete',
      transportId: primary,
      completeAt: at(1000),
      lastSentAt: at(1000),
      lastReceivedAt: at(9000),
    };
    expect(statusOf(stateOf([open], [quiet]))).toEqual({ state: 'synced', upToDateSince: 1000 }); // not 9000 (ADR 185 counted from that)
    // The backup relay was complete later, then its connection went: synced through the primary, up to date since then.
    expect(statusOf(stateOf([open, lost(9500)], [complete(primary, 2000), pending(backup, 8000)]))).toEqual({
      state: 'synced',
      upToDateSince: 2000,
    });
  });

  it('[UI-76] every connection lost, since the last went; refused and unreachable are the same (ADR 142)', () => {
    expect(statusOf(stateOf([lost(3000), lost(6000)], [pending(primary, 2000), pending(backup)]))).toEqual({
      state: 'lost',
      since: 6000,
    });
    const closed: SyncConnection = { type: 'Disconnected', disconnectedAt: at(8000), openedAt: at(1000), error: null };
    expect(statusOf(stateOf([closed], [pending(primary)]))).toEqual({ state: 'lost', since: 8000 });
  });

  it('[UI-76] a failure names its cause, by Evolu’s error type; anything else is `other`, with its type', () => {
    const failed = (failure: PendingSyncRoute['failure']) =>
      statusOf(stateOf([open], [{ ...pending(primary, 1500), failure }]));
    const owner = { ownerId: testAppOwner.id, at: at(2000) };
    expect(failed({ type: 'ProtocolQuotaError', ...owner })).toEqual({
      state: 'failed',
      problem: 'quota',
      detail: 'ProtocolQuotaError',
    });
    expect(
      failed({ type: 'ProtocolVersionError', version: NonNegativeInt.orThrow(0), isInitiator: false, ...owner }),
    ).toMatchObject({ problem: 'version' });
    expect(failed({ type: 'ProtocolWriteKeyError', ...owner })).toMatchObject({ problem: 'write-key' });
    expect(failed({ ...createUnknownError(new Error('disk full')), at: at(2000) })).toMatchObject({
      problem: 'device-storage',
    });
    expect(failed({ type: 'SyncFailed', at: at(2000) })).toEqual({
      state: 'failed',
      problem: 'other',
      detail: 'SyncFailed',
    });
  });

  it('[UI-76] a change skipped while the rest syncs is `skipped`, not a failure; a failure on any relay, or every connection lost, outweighs it', () => {
    // As Evolu's own example: a change not made with this account's key, which the relay offers again every round.
    const undecryptable = {
      type: 'DecryptWithXChaCha20Poly1305Error',
      error: createUnknownError(new Error('invalid tag')),
      at: at(3000),
    } as const;
    const settled: SyncRoute = {
      type: 'Settled',
      transportId: backup,
      skippedError: undecryptable,
      completeAt: at(2500),
      lastSentAt: at(2900),
      lastReceivedAt: at(3000),
    };
    expect(statusOf(stateOf([open, open], [complete(primary, 2000), settled]))).toEqual({
      state: 'skipped',
      detail: 'DecryptWithXChaCha20Poly1305Error',
    });
    const quota = { type: 'ProtocolQuotaError', ownerId: testAppOwner.id, at: at(1000) } as const;
    expect(statusOf(stateOf([open, open], [{ ...pending(primary), failure: quota }, settled]))).toMatchObject({
      state: 'failed',
      problem: 'quota',
    });
    expect(statusOf(stateOf([lost(4000)], [{ ...pending(primary), failure: quota }]))).toMatchObject({
      state: 'failed',
      problem: 'quota',
    }); // it outlasts a disconnect
    // [UI-76] A lost connection outweighs the skip, which stays while it lasts.
    expect(statusOf(stateOf([lost(4000), lost(5000)], [pending(primary, 2000), settled]))).toEqual({
      state: 'lost',
      since: 5000,
    });
    expect(statusOf(stateOf([lost(4000), open], [pending(primary, 2000), settled]))).toMatchObject({
      state: 'skipped',
    });
  });
});

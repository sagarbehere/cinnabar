// Opening Evolu, the same on every platform (R-118): the owner from a mnemonic or a new one, the faults
// forwarded, the database created; the platform files build only their run (`web.ts`, `node.ts`).
import * as Evolu from '@evolu/common';
import { createEvolu, type EvoluDeps } from '@evolu/common/local-first';
import type { Row, StorageFault, SyncStatus } from '../adapter';
import { createEvoluStorage, evoluTransport, type EvoluStorage } from './adapter';
import { forwardFaults, forwardRefusals } from './faults';
import { INDEXES, type ColumnType } from '../schema';
import { EVOLU_SCHEMA, newerEvoluSchema } from './schema';
import { readSyncStatus } from './sync-status';

export interface OpenEvoluOptions {
  /** Database name, e.g. `todos` (STORAGE_NAME). */
  appName: string;
  /** Restores this owner; without it a new owner is created. */
  mnemonic?: string;
  /**
   * [UI-73] Storage faults, classified (ADR 052): `null` when Evolu clears its error; and every other error Evolu
   * reports, a sync's or another tab's (`onError`), for the console.
   */
  faults?: { onFault: (fault: StorageFault | null) => void; onError: (error: unknown) => void };
  /** [DATA-13] ADR 230: the app has one window on this device, so a read under the windows' lock answers from memory too. */
  oneWindow?: boolean;
  /** Tests: a newer version's schema, beyond this one's (`newerEvoluSchema`): the database plays a newer device. */
  newerSchema?: Readonly<Record<string, Readonly<Record<string, ColumnType>>>>;
}

export interface OpenedEvolu extends EvoluStorage {
  /** The owner's mnemonic, to persist and to show when setting up sync. */
  mnemonic: string;
  /** [UI-73] False when the platform keeps no data once the database closes (a private window). */
  lastingStorage: boolean;
  /**
   * [SYNC-15] [SYNC-19] Starts syncing the account through the relay: it opens local-only, with no connection, and
   * syncs once the device's relay is read ([SYNC-04]). Returns how to stop.
   */
  syncThrough: (relay: string) => () => void;
  /** [UI-77] This account's id, which the relay sees as its owner id ([SYNC-15]); not `ownerId`, which names Evolu's column (ADR 057). */
  accountId: string;
  /** [UI-76] Calls `listener` with this account's sync status now and whenever it changes. Returns how to stop. */
  watchSyncStatus: (listener: (status: SyncStatus) => void) => () => void;
  /** ADR 176: the database's name, which names its files (`deleteDatabaseFiles`): Evolu's, per account. */
  databaseName: string;
  /** Tests, with `newerSchema`: writes a row as the newer version would, past this version's checks; else undefined. */
  newerWrite?: (table: string, values: Row & { id: string }) => Promise<void>;
  /**
   * Closes the database and the run behind it, and stops hearing the window's shared stores (a test that opens one
   * closes it). From its start `syncThrough` and `watchSyncStatus` do nothing: the window's timers and its
   * sync state outlive the database (R-296, R-305).
   */
  dispose: () => Promise<void>;
}

/** [UI-23] Whether words (in core's kept form, `normalizePhrase`) are a recovery phrase Evolu can open: BIP-39's English words, with their checksum. */
export const isRecoveryPhrase = (phrase: string): boolean => Evolu.Mnemonic.is(phrase);

/** The database's settings for Evolu: its name, owner and indexes; local-only, with no relay. */
const evoluConfig = (o: OpenEvoluOptions & { memoryOnly?: boolean }, appOwner: Evolu.AppOwner) => ({
  appName: Evolu.AppName.orThrow(o.appName),
  appOwner,
  transports: [], // [SYNC-15] never Evolu's default relay; `syncThrough` names the device's own
  indexes: (create: Parameters<NonNullable<Evolu.EvoluConfig['indexes']>>[0]) =>
    INDEXES.map((i) =>
      create(i.name)
        .on(i.table)
        .columns([...i.columns]),
    ), // ADR 178
  ...(o.memoryOnly ? { memoryOnly: true } : {}),
});

/** [UI-73] The error a refused database ([UI-73]'s "no database to use", or a refusal while running) was refused with, else null. */
const refusalOf = (state: Evolu.SyncState | null, name: string): unknown => {
  const tenant = state?.tenants.find((t) => t.name === name);
  return tenant?.type === 'Refused' ? tenant.error : null;
};

export async function openEvolu(
  run: Evolu.DisposableRun<EvoluDeps>,
  o: OpenEvoluOptions & { memoryOnly?: boolean },
): Promise<OpenedEvolu> {
  const secret = o.mnemonic
    ? Evolu.mnemonicToOwnerSecret(Evolu.Mnemonic.orThrow(o.mnemonic))
    : Evolu.createOwnerSecret({ randomBytes: Evolu.createRandomBytes() });
  const appOwner = Evolu.createAppOwner(secret);
  // The window's stores, shared by every database it opens (`openEvoluWeb`): each listener here stops when this one
  // closes, and from then on what the window asks of it does nothing (R-296, R-305).
  const stops = o.faults ? [forwardFaults(run.deps.evoluError, o.faults.onFault, o.faults.onError)] : [];
  let closing = false;
  const schema = o.newerSchema ? newerEvoluSchema(o.newerSchema) : EVOLU_SCHEMA;
  const evolu = await run.ok(createEvolu(schema as typeof EVOLU_SCHEMA, evoluConfig(o, appOwner)));
  const refusal = {
    get: () => refusalOf(run.deps.syncState.get(), evolu.name),
    subscribe: (listener: () => void) => run.deps.syncState.subscribe(listener),
  };
  if (o.faults) stops.push(forwardRefusals(refusal, o.faults.onFault));
  const { stopListening, ...storage } = createEvoluStorage(
    evolu,
    { errors: run.deps.evoluError, refusal },
    run.deps.lockManager,
    { oneWindow: o.oneWindow ?? false },
  );
  stops.push(stopListening);
  return {
    ...storage,
    mnemonic: appOwner.mnemonic,
    accountId: appOwner.id,
    databaseName: evolu.name,
    ...(o.newerSchema
      ? {
          newerWrite: (table: string, values: Row & { id: string }) =>
            new Promise<void>((done) => {
              // eslint-disable-next-line @typescript-eslint/no-explicit-any -- a table or column this version's types don't name
              (evolu as any).upsert(table, values, { onComplete: () => done() });
            }),
        }
      : {}),
    syncThrough: (relay) =>
      closing ? () => undefined : evolu.useOwner(appOwner, [evoluTransport(relay, appOwner.id)]),
    watchSyncStatus: (listener) => {
      if (closing) return () => undefined;
      const { syncState } = run.deps;
      const report = () => listener(readSyncStatus(syncState.get(), evolu.name, appOwner.id));
      report();
      const stop = syncState.subscribe(report);
      stops.push(stop);
      return stop;
    },
    lastingStorage: (await evolu.devicePersistence) !== 'NotPersisted', // `Unknown` is kept, though a browser may clear it later
    dispose: async () => {
      closing = true;
      for (const stop of stops) stop();
      await evolu[Symbol.asyncDispose]();
      await run[Symbol.asyncDispose]();
    },
  };
}

// Opening Evolu, the same on every platform (R-118): the owner from a mnemonic or a new one, the faults
// forwarded, the database created; the platform files build only their run (`web.ts`, `node.ts`).
import * as Evolu from '@evolu/common';
import { createEvolu, type EvoluDeps } from '@evolu/common/local-first';
import type { StorageFault } from '../adapter';
import { createEvoluStorage, evoluTransports, type EvoluStorage } from './adapter';
import { forwardFaults } from './faults';
import { EVOLU_SCHEMA } from './schema';

export interface OpenEvoluOptions {
  /** Database name, e.g. `todos` (STORAGE_NAME). */
  appName: string;
  /** Restores this owner; without it a new owner is created. */
  mnemonic?: string;
  /** Relay URLs. Empty means local-only: no network connections ([SYNC-04], [SYNC-15]). */
  relays: readonly string[];
  /** [UI-73] Storage faults, classified (ADR 052); `null` when Evolu clears its error. */
  onFault?: (fault: StorageFault | null) => void;
}

export interface OpenedEvolu extends EvoluStorage {
  /** The owner's mnemonic, to persist and to show when setting up sync. */
  mnemonic: string;
  /** [UI-73] False when the platform keeps no data once the database closes (a private window). */
  lastingStorage: boolean;
  /** Closes the database and the run behind it (a test that opens one closes it). */
  dispose: () => Promise<void>;
}

export async function openEvolu(run: Evolu.DisposableRun<EvoluDeps>, o: OpenEvoluOptions & { memoryOnly?: boolean }): Promise<OpenedEvolu> {
  const secret = o.mnemonic
    ? Evolu.mnemonicToOwnerSecret(Evolu.Mnemonic.orThrow(o.mnemonic))
    : Evolu.createOwnerSecret({ randomBytes: Evolu.createRandomBytes() });
  const appOwner = Evolu.createAppOwner(secret);
  if (o.onFault) forwardFaults(run.deps.evoluError, o.onFault);
  const evolu = await run.ok(
    createEvolu(EVOLU_SCHEMA, {
      appName: Evolu.AppName.orThrow(o.appName),
      appOwner,
      transports: evoluTransports(o.relays, appOwner.id),
      ...(o.memoryOnly ? { memoryOnly: true } : {}),
    }),
  );
  return {
    ...createEvoluStorage(evolu),
    mnemonic: appOwner.mnemonic,
    lastingStorage: (await evolu.devicePersistence) !== 'NotPersisted', // `Unknown` is kept, though a browser may clear it later
    dispose: async () => {
      await evolu[Symbol.asyncDispose]();
      await run[Symbol.asyncDispose]();
    },
  };
}

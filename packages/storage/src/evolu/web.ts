// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import * as Evolu from '@evolu/common';
import { createEvolu } from '@evolu/common/local-first';
import { createEvoluDeps, createRun } from '@evolu/web';
import { createEvoluStorage, evoluTransports, type EvoluStorage } from './adapter';
import { EVOLU_SCHEMA } from './schema';

export interface OpenEvoluOptions {
  /** Database name, e.g. `todos` (STORAGE_NAME). */
  appName: string;
  /** Restores this owner; without it a new owner is created. */
  mnemonic?: string;
  /** Relay URLs. Empty means local-only: no network connections ([SYNC-04], [SYNC-15]). */
  relays: readonly string[];
  onStorageUnavailable?: () => void;
  /** Evolu reports failures (bad SQL, storage problems) here instead of rejecting. */
  onError?: (error: unknown) => void;
}

export interface OpenedEvolu extends EvoluStorage {
  /** The owner's mnemonic, to persist and to show when setting up sync. */
  mnemonic: string;
}

export async function openEvoluWeb(o: OpenEvoluOptions): Promise<OpenedEvolu> {
  const secret = o.mnemonic
    ? Evolu.mnemonicToOwnerSecret(Evolu.Mnemonic.orThrow(o.mnemonic))
    : Evolu.createOwnerSecret({ randomBytes: Evolu.createRandomBytes() });
  const appOwner = Evolu.createAppOwner(secret);
  const run = createRun(createEvoluDeps(o.onStorageUnavailable ? { onStorageUnavailable: o.onStorageUnavailable } : {}));
  const errors = run.deps.evoluError;
  errors.subscribe(() => {
    const error = errors.get();
    if (error) o.onError?.(error);
  });
  const evolu = await run.ok(
    createEvolu(EVOLU_SCHEMA, {
      appName: Evolu.AppName.orThrow(o.appName),
      appOwner,
      transports: evoluTransports(o.relays),
    }),
  );
  return { ...createEvoluStorage(evolu), mnemonic: appOwner.mnemonic ?? '' };
}

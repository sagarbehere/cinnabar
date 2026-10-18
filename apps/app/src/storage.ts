// Opens the local database, local-only; then syncs through this device's relay when one is set ([SYNC-15], [SYNC-19]).
import { readRelay } from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { openEvoluWeb } from '@cinnabar/storage/evolu/web';
import type { PhraseStore } from './account-key';

/**
 * Opens this device's account, or creates one when none is kept yet: `created` says which, so the
 * built-in views are written only into a new account ([VIEW-02], ADR 083). A new account's phrase is
 * kept ([SYNC-21], `phrases`) only by `keep()`, called once the account is set up: a first launch that
 * stops before then starts again as a new account, rather than leaving one that was never seeded.
 */
export async function openStorage(onFault: (fault: StorageFault | null) => void, phrases: PhraseStore) {
  const mnemonic = await phrases.read();
  const opened = await openEvoluWeb({ appName: STORAGE_NAME, onFault, ...(mnemonic ? { mnemonic } : {}) });
  const relay = await readRelay(opened.localState);
  if (relay) opened.syncThrough(relay); // none: local-only, no connection ([SYNC-04])
  const keep = async () => {
    if (!mnemonic) await phrases.keep(opened.mnemonic);
  };
  return { ...opened, created: !mnemonic, keep };
}

// Opens the local database. Phase 2 runs local-only: no relays, so no network ([SYNC-04]).
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { openEvoluWeb } from '@cinnabar/storage/evolu/web';

// Until onboarding (Phase 4) the owner's mnemonic lives in the webview's local storage, so the
// same local database opens on every launch.
const OWNER_KEY = 'cinnabar:owner';

/**
 * Opens this device's account, or creates one when none is stored yet: `created` says which, so the
 * built-in views are written only into a new account ([VIEW-02], ADR 083). A new account's phrase is
 * kept only by `keep()`, called once the account is set up: a first launch that stops before then
 * starts again as a new account, rather than leaving one that was never seeded.
 */
export async function openStorage(onFault: (fault: StorageFault | null) => void, onStorageUnavailable: () => void) {
  const mnemonic = localStorage.getItem(OWNER_KEY) ?? undefined;
  const opened = await openEvoluWeb({ appName: STORAGE_NAME, relays: [], onFault, onStorageUnavailable, ...(mnemonic ? { mnemonic } : {}) });
  const keep = () => {
    if (!mnemonic) localStorage.setItem(OWNER_KEY, opened.mnemonic);
  };
  return { ...opened, created: !mnemonic, keep };
}

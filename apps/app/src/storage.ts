// Opens the local database. Phase 2 runs local-only: no relays, so no network ([SYNC-04]).
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { openEvoluWeb } from '@cinnabar/storage/evolu/web';

// Until onboarding (Phase 4) the owner's mnemonic lives in the webview's local storage, so the
// same local database opens on every launch.
const OWNER_KEY = 'todos:owner';

export async function openStorage(onFault: (fault: StorageFault | null) => void, onStorageUnavailable: () => void) {
  const mnemonic = localStorage.getItem(OWNER_KEY) ?? undefined;
  const opened = await openEvoluWeb({ appName: STORAGE_NAME, relays: [], onFault, onStorageUnavailable, ...(mnemonic ? { mnemonic } : {}) });
  if (!mnemonic) localStorage.setItem(OWNER_KEY, opened.mnemonic);
  return opened;
}

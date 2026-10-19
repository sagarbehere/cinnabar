// Opens the local database, local-only; then syncs through this device's relay when one is set ([SYNC-15], [SYNC-19]).
// Joining another account replaces it ([UI-23], ADR 140).
import { askToKeepOnOpen, DEVICE_STATE_KEYS, joinPlan, readRelay, readSyncPaused, setRelay } from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import { isRecoveryPhrase, openEvoluWeb } from '@cinnabar/storage/evolu/web';
import type { PhraseStore } from './account-key';
import type { SyncAccount } from './state/sync';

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
  const paused = await readSyncPaused(opened.localState); // [UI-78] a pause lasts until resumed
  const connection = syncConnection(opened);
  if (relay && !paused) connection.connect(relay); // none: local-only, no connection ([SYNC-04])
  const keep = async () => {
    if (!mnemonic) await phrases.keep(opened.mnemonic);
  };
  return { ...opened, relay: relay ?? null, paused, connection, created: !mnemonic, keep };
}

/** [UI-78] [UI-79] This account's one connection to its relay: started, and closed when sync is paused or removed. */
function syncConnection(opened: { syncThrough: (relay: string) => () => void }) {
  let stop: (() => void) | null = null;
  const disconnect = () => {
    stop?.();
    stop = null;
  };
  return {
    connect: (relay: string) => {
      disconnect();
      stop = opened.syncThrough(relay);
    },
    disconnect,
  };
}

/**
 * [UI-23] ADR 140: joins the account `phrase` opens, replacing this device's (`current`), once core's `joinPlan`
 * accepts both: opens it, sets the relay in its own LocalState ([SYNC-19]) and carries this device's own state there
 * from `local` (its name and theme, `DEVICE_STATE_KEYS`), closes it, then keeps its phrase. The caller then reloads
 * onto it; this device's own database stays on disk (B-21).
 */
export async function joinAccount(typed: { phrase: string; relay: string }, o: { current: string; phrases: PhraseStore; local: Pick<LocalState, 'get'> }): Promise<void> {
  const plan = joinPlan({ ...typed, current: o.current }, isRecoveryPhrase);
  const joined = await openEvoluWeb({ appName: STORAGE_NAME, mnemonic: plan.phrase });
  try {
    for (const key of DEVICE_STATE_KEYS) {
      const value = await o.local.get<unknown>(key);
      if (value !== undefined) await joined.localState.set(key, value); // none set: the joined account's default, as here
    }
    await setRelay(joined.localState, plan.relay);
    await askToKeepOnOpen(joined.localState); // [UI-40] the reload would end the browser's question: the joined account asks
  } finally {
    await joined.dispose();
  }
  await o.phrases.keep(plan.phrase);
}

/** [UI-23] The account as the sync dialog and Settings → Sync use it (`SyncAccount`): its phrase and relay, syncing, pausing, joining then reloading. */
export function syncAccount(opened: Awaited<ReturnType<typeof openStorage>>, phrases: PhraseStore, host: { copy: (text: string) => Promise<void>; reload: () => void }): SyncAccount & { relay: string | null; paused: boolean } {
  return {
    phrase: opened.mnemonic, relay: opened.relay, paused: opened.paused, copy: host.copy, accountId: opened.accountId, watchSyncStatus: opened.watchSyncStatus,
    syncThrough: opened.connection.connect, disconnect: opened.connection.disconnect,
    join: async (phrase, relay) => {
      await joinAccount({ phrase, relay }, { current: opened.mnemonic, phrases, local: opened.localState });
      host.reload();
    },
  };
}

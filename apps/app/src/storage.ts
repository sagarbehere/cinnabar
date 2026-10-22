// Opens the local database, local-only; then syncs through this device's relay when one is set ([SYNC-15], [SYNC-19]).
// Joining another account replaces it ([UI-23], ADR 140).
import { askToKeepOnOpen, carryDeviceState, connectionFor, joinPlan, readSync, setRelay } from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import { isRecoveryPhrase, openEvoluWeb } from '@cinnabar/storage/evolu/web';
import type { PhraseStore } from './account-key';
import { logRaw } from './errors';
import { ERROR_LOG } from './fault-log';
import type { SyncAccount } from './state/sync';

/**
 * Opens this device's account, or creates one when none is kept yet: `created` says which, so the
 * built-in views are written only into a new account ([VIEW-02], ADR 083). A new account's phrase is
 * kept ([SYNC-21], `phrases`) only by `keep()`, called once the account is set up: a first launch that
 * stops before then starts again as a new account, rather than leaving one that was never seeded.
 */
export async function openStorage(onFault: (fault: StorageFault | null) => void, phrases: PhraseStore) {
  const mnemonic = await phrases.read();
  const opened = await openEvoluWeb({ appName: STORAGE_NAME, faults: { onFault, onError: (e) => logRaw(ERROR_LOG, e) }, ...(mnemonic ? { mnemonic } : {}) });
  const sync = await readSync(opened.localState);
  const connection = syncConnection(opened);
  connection.follow(connectionFor(sync)); // none: local-only, no connection ([SYNC-04]); [UI-78] a pause lasts until resumed
  const keep = async () => {
    if (!mnemonic) await phrases.keep(opened.mnemonic);
  };
  return { ...opened, relay: sync?.relay ?? null, paused: sync?.paused ?? false, connection, created: !mnemonic, keep };
}

/**
 * [UI-78] [UI-79] This window's one connection to its relay, following `connectionFor` (ADR 167): opened, moved, or
 * closed when sync is paused or removed; the relay it already uses changes nothing.
 */
function syncConnection(opened: { syncThrough: (relay: string) => () => void }) {
  let current: { relay: string; stop: () => void } | null = null;
  return {
    follow: (relay: string | null) => {
      if (current?.relay === relay) return;
      current?.stop();
      current = relay === null ? null : { relay, stop: opened.syncThrough(relay) };
    },
  };
}

/**
 * [UI-23] ADR 140: joins the account `phrase` opens, replacing this device's (`current`), once core's `joinPlan`
 * accepts both: opens it, sets the relay in its own LocalState, unpaused ([SYNC-19], ADR 160), and carries this
 * device's own state there from `local` (its name and theme, `carryDeviceState`), closes it, then keeps its phrase. The caller then reloads
 * onto it; this device's own database stays on disk (B-21).
 */
export async function joinAccount(typed: { phrase: string; relay: string }, o: { current: string; phrases: PhraseStore; local: Pick<LocalState, 'get'> }): Promise<void> {
  const plan = joinPlan({ ...typed, current: o.current }, isRecoveryPhrase);
  const joined = await openEvoluWeb({ appName: STORAGE_NAME, mnemonic: plan.phrase });
  try {
    await carryDeviceState(o.local, joined.localState);
    await setRelay(joined.localState, plan.relay);
    await askToKeepOnOpen(joined.localState); // [UI-40] the reload would end the browser's question: the joined account asks
  } finally {
    await joined.dispose();
  }
  await o.phrases.keep(plan.phrase);
}

/** [UI-23] The account as the sync dialog and Settings → Sync use it (`SyncAccount`): its phrase and relay, syncing, pausing, joining then reloading. */
export function syncAccount(opened: Awaited<ReturnType<typeof openStorage>>, phrases: PhraseStore, host: { copy: (text: string) => Promise<void>; reload: () => void }): SyncAccount & { relay: string | null; paused: boolean } {
  phrases.onKept?.(host.reload); // ADR 167 decision 5: another window joined an account: this one follows it there
  return {
    phrase: opened.mnemonic, relay: opened.relay, paused: opened.paused, copy: host.copy, accountId: opened.accountId, watchSyncStatus: opened.watchSyncStatus,
    follow: opened.connection.follow,
    join: async (phrase, relay) => {
      await joinAccount({ phrase, relay }, { current: opened.mnemonic, phrases, local: opened.localState });
      host.reload();
    },
  };
}

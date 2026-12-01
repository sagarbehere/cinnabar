// Opens the local database, local-only; then syncs through this device's relay when one is set ([SYNC-15], [SYNC-19]).
// Joining another account replaces it ([UI-23], ADR 140); erasing starts this device over with a new one ([CMD-53], ADR 176).
import {
  askToKeepOnOpen,
  carryDeviceState,
  connectionFor,
  ERASE_HELD,
  joinPlan,
  readSync,
  setRelay,
  type FatalProblem,
  type ReloadReason,
} from '@cinnabar/core';
import { STORAGE_NAME } from '@cinnabar/core/app-info';
import type { StorageAdapter } from '@cinnabar/storage';
import type { LocalState, StorageFault } from '@cinnabar/storage/adapter';
import {
  deleteDatabaseWeb,
  isRecoveryPhrase,
  openEvoluWeb,
  type DeleteRefusal,
  type OpenedEvolu,
} from '@cinnabar/storage/evolu/web';
import { ERASE_RETRY_MS, ERASE_WAIT_MS, timerNow, windowTimers } from '@cinnabar/ui/logic';
import type { AccountStart, ClearedPhrase, PhraseStore } from './account-key';
import { failureWords } from '@cinnabar/storage/failure-words';
import { reportError } from './errors';
import { ERROR_LOG } from './fault-log';
import type { SyncAccount } from './state/sync';

/**
 * Opens this device's account, or creates one when none is kept yet: `created` says which, so the
 * built-in views are written only into a new account ([VIEW-02], ADR 083). A new account's phrase is
 * kept ([SYNC-21], `phrases`) only by `keep()`, called once the account is set up: a first launch that
 * stops before then starts again as a new account, rather than leaving one that was never seeded.
 * [UI-111] ADR 211: a phrase whose storage was cleared opens as `askCleared` answers, before anything else: reopened, its
 * relay set as a join sets it (unpaused, ADR 160) and kept again by `keep()`; or a first launch.
 */
export async function openStorage(
  onFault: (fault: StorageFault | null) => void,
  phrases: PhraseStore,
  askCleared: (cleared: ClearedPhrase) => Promise<AccountStart>,
  oneWindow: boolean,
) {
  const found = await phrases.read();
  const start: AccountStart = found.kind === 'cleared' ? await askCleared(found) : found;
  const mnemonic = start.kind === 'none' ? undefined : start.phrase;
  const began = performance.now(); // [UI-113] ADR 243 decision 6: the storage's time, after any question to the person
  const opened = await openEvoluWeb({
    appName: STORAGE_NAME,
    oneWindow, // [DATA-13] ADR 230: the host's, said with every open
    faults: { onFault, onError: (e) => reportError(ERROR_LOG, e) },
    ...(mnemonic ? { mnemonic } : {}),
  });
  if (start.kind === 'reopened') await setRelay(opened.localState, start.relay);
  const sync = await readSync(opened.localState);
  const connection = syncConnection(opened);
  connection.follow(connectionFor(sync)); // none: local-only, no connection ([SYNC-04]); [UI-78] a pause lasts until resumed
  const keep = async () => {
    if (start.kind !== 'kept') await phrases.keep(opened.mnemonic, start.kind === 'reopened' ? start.relay : null);
  };
  return {
    ...opened,
    relay: sync?.relay ?? null,
    paused: sync?.paused ?? false,
    connection,
    created: start.kind === 'none',
    keep,
    oneWindow,
    storageMs: performance.now() - began,
  };
}

/**
 * [UI-78] [UI-79] This window's one connection to its relay, following `connectionFor` (ADR 167): opened, moved, or
 * closed when sync is paused or removed; the relay it already uses changes nothing. A dead connection is Evolu's to
 * notice ([SYNC-24]); the app asks for no round of its own (ADR 194).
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
 * device's own values there from `local` (`carryDeviceState`), closes it, then keeps its phrase. The caller then reloads
 * onto it; this device's own database stays on disk until the join deletes it as the erase does (B-21).
 */
export async function joinAccount(
  typed: { phrase: string; relay: string },
  o: { current: string; phrases: PhraseStore; local: Pick<LocalState, 'get'>; oneWindow: boolean },
): Promise<void> {
  const plan = joinPlan({ ...typed, current: o.current }, isRecoveryPhrase);
  const joined = await openEvoluWeb({ appName: STORAGE_NAME, mnemonic: plan.phrase, oneWindow: o.oneWindow });
  let relay: string;
  try {
    await carryDeviceState(o.local, joined.localState);
    relay = await setRelay(joined.localState, plan.relay);
    await askToKeepOnOpen(joined.localState); // [UI-40] the reload would end the browser's question: the joined account asks
  } finally {
    await joined.dispose();
  }
  await o.phrases.keep(plan.phrase, relay); // [UI-111] the shell's mark with the relay it syncs through
}

/**
 * [UI-23] The account as the sync dialog and Settings → Sync use it (`SyncAccount`): its phrase and relay, syncing, pausing,
 * joining then reloading; and [CMD-53] erasing, then reloading or saying why nothing was erased (`show`).
 */
export function syncAccount(
  opened: Awaited<ReturnType<typeof openStorage>>,
  phrases: PhraseStore,
  host: {
    copy: (text: string) => Promise<void>;
    reload: (why: ReloadReason) => void;
    signal: EraseSignal;
    show: (problem: { kind: FatalProblem; reason?: string }) => void;
    /** `?eraseWait=` */ eraseWaitMs?: number | undefined;
  },
): SyncAccount & { relay: string | null; paused: boolean } {
  phrases.onKept?.(() => host.reload('followed-other-window')); // ADR 167 decision 5: another window joined an account, or erased this device's: this one follows it there
  followErase(host.signal, opened, host);
  return {
    phrase: opened.mnemonic,
    relay: opened.relay,
    paused: opened.paused,
    copy: host.copy,
    accountId: opened.accountId,
    watchSyncStatus: opened.watchSyncStatus,
    follow: opened.connection.follow,
    remember: phrases.remember,
    join: async (phrase, relay) => {
      await joinAccount(
        { phrase, relay },
        { current: opened.mnemonic, phrases, local: opened.localState, oneWindow: opened.oneWindow },
      );
      host.reload('join');
    },
    erase: async (seed) => {
      const end = await eraseAccount({
        current: opened,
        phrases,
        signal: host.signal,
        seed,
        waitMs: host.eraseWaitMs ?? ERASE_WAIT_MS,
      });
      if (end === null) return host.reload('erase');
      if (end.reason === 'held') return host.show({ kind: 'erase-failed', reason: ERASE_HELD });
      reportError('erasing this device’s data', end.error);
      return host.show({
        kind: end.reason === 'refused' ? 'erase-failed' : 'erase-unfinished',
        reason: failureWords(end.error),
      });
    },
  };
}

/** What one window tells the app's other windows on this device while it erases (D58): it erases; it ended with no new account kept. */
export type EraseNews = 'erasing' | 'not-erased';

/** [CMD-53] D58: how this window tells the app's other windows on this device, and hears them. */
export interface EraseSignal {
  send: (news: EraseNews) => void;
  listen: (listener: (news: EraseNews) => void) => void;
}

/** The browser's: a channel the app's windows on this device share (one window's own message never reaches itself). */
export function browserEraseSignal(): EraseSignal {
  const channel = new BroadcastChannel(`${STORAGE_NAME}:erase`);
  return {
    send: (news) => channel.postMessage(news),
    listen: (listener) => channel.addEventListener('message', (e: MessageEvent<EraseNews>) => listener(e.data)),
  };
}

/**
 * [CMD-53] D58: another window erasing this device's data: this one lets go of the database and says so, until that
 * window keeps the new account's phrase (`onKept` reloads it there) or says nothing was erased (it reloads as it was).
 */
function followErase(
  signal: EraseSignal,
  opened: Pick<OpenedEvolu, 'dispose'>,
  host: { reload: (why: ReloadReason) => void; show: (problem: { kind: FatalProblem }) => void },
) {
  signal.listen((news) => {
    if (news === 'not-erased') return host.reload('followed-other-window');
    host.show({ kind: 'erasing-elsewhere' });
    return void opened
      .dispose()
      .catch((error: unknown) => reportError('letting go of the database for an erase', error)); // the erase then finds it held, and says so
  });
}

/** [CMD-53] ADR 176 (D57): deletes a closed database's files here, waiting `waitMs` at most for every window to let go. */
const deleteFiles = (name: string, waitMs: number) =>
  deleteDatabaseWeb(name, {
    waitMs,
    retryMs: ERASE_RETRY_MS,
    now: timerNow,
    sleep: (ms) => new Promise<void>((resolve) => windowTimers.set(resolve, ms)),
  });

/** [CMD-53] Why an erase ended without its new account: the old database's files weren't deleted, or (D62) they were and the new phrase couldn't be kept. */
export type EraseEnd = DeleteRefusal | { reason: 'unfinished'; error: unknown };

/**
 * [CMD-53] ADR 176, D58: erases this device's data, all or nothing (D56). It makes a new account (`seed`, then this
 * device's own state carried from the old: `carryDeviceState`), tells the other windows, lets go of the old account's
 * database (`current`), deletes its files, and only then keeps the new account's phrase in place of the old. Null once
 * erased: the caller reloads onto the new account. Until this window lets go, a failure is the command's (an error, the
 * new account's files deleted again); after it, none is thrown: it ends how it ended (`EraseEnd`), the other windows
 * told to reload as they were, the new account's files deleted again.
 */
export async function eraseAccount(o: {
  current: Pick<OpenedEvolu, 'databaseName' | 'dispose' | 'localState'> & { oneWindow: boolean };
  phrases: Pick<PhraseStore, 'keep'>;
  signal: Pick<EraseSignal, 'send'>;
  seed: (storage: StorageAdapter) => Promise<void>;
  waitMs: number;
}): Promise<EraseEnd | null> {
  const fresh = await openEvoluWeb({ appName: STORAGE_NAME, oneWindow: o.current.oneWindow }); // no phrase: a new account, as a first launch makes
  const failed = await o
    .seed(fresh.adapter)
    .then(() => carryDeviceState(o.current.localState, fresh.localState))
    .then(
      () => null,
      (error: unknown) => ({ error }),
    );
  await fresh.dispose();
  if (failed) {
    await forget(fresh.databaseName);
    throw failed.error;
  }
  o.signal.send('erasing');
  const end: EraseEnd | null =
    (await letGoAndDelete(o)) ??
    (await o.phrases.keep(fresh.mnemonic, null).then(
      () => null,
      (error: unknown) => ({ reason: 'unfinished', error }) as const,
    ));
  if (end) {
    o.signal.send('not-erased'); // no new phrase kept: they reload onto this device's phrase as it is
    await forget(fresh.databaseName);
  }
  return end;
}

/** Lets go of this window's database and deletes its files; any error is the browser's refusal, nothing deleted ([CMD-53]). */
const letGoAndDelete = (o: {
  current: Pick<OpenedEvolu, 'databaseName' | 'dispose'>;
  waitMs: number;
}): Promise<DeleteRefusal | null> =>
  o.current
    .dispose()
    .then(() => deleteFiles(o.current.databaseName, o.waitMs))
    .catch((error: unknown) => ({ reason: 'refused', error }) as const);

/**
 * Deletes an account made for an erase that didn't happen, waiting the full time: no other window has it, but the worker
 * that just closed it can hold its files a moment longer. One left behind (its phrase never kept, so never opened again)
 * goes to the console, never stopping what the erase says.
 */
async function forget(name: string): Promise<void> {
  const refusal = await deleteFiles(name, ERASE_WAIT_MS).catch(
    (error: unknown) => ({ reason: 'refused', error }) as const,
  );
  if (refusal) reportError('a new account’s database, left by an erase that didn’t happen', refusal);
}

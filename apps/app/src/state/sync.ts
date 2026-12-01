// [UI-23] The sync dialog (ADR 139): its pages, what each page's actions run, and the empty list's hint. Starting
// and joining are commands (`sync.start`, `sync.join`), which call `ui` here; the checks and words are core's.
import {
  connectionFor,
  heldTaskCount,
  joinText,
  JOIN_TEXT_COPIED,
  OWNER_ID_COPIED,
  PHRASE_COPIED,
  readSync,
  relayProblem,
  setRelay,
  setSyncPaused,
  SYNC_REMOVED,
  syncActionDetail,
  type SyncAction,
  type TimeFormat,
} from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import type { LocalState, SyncStatus } from '@cinnabar/storage/adapter';
import type { SyncPage } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import { type SectionDeps, type OnRefresh } from '../runner';
import type { AppState } from './app-state';
import { createSyncStatus } from './sync-status';
import { copyNow } from './copy-now';
import type { HeldLog } from '../held-log';
import type { DiagnosticLog } from '../tauri-wakes';
import { reportLogFailure } from '../errors';

/** What `copyNow` needs of sync's deps. */
const copier = (d: SyncDeps) => ({ post: d.post, copy: d.account.copy, toast: d.toast });

/** This device's account as the app opened it (`storage.ts`): what the dialog shows and does with it. */
export interface SyncAccount {
  /** [UI-23] Its recovery phrase, shown when sync is set up. */
  phrase: string;
  /** [SYNC-15] [UI-78] [UI-79] Connects through the relay, or closes the connection (null): `connectionFor`'s answer (ADR 167). */
  follow: (relay: string | null) => void;
  /** [UI-111] ADR 211: the relay this device syncs through, or none, for the shell's mark, which a cleared storage leaves. */
  remember: (relay: string | null) => Promise<void>;
  /** [UI-77] Its id, which the relay sees as its owner id. */
  accountId: string;
  /** [UI-76] Calls `listener` with its sync status now and on every change. Returns how to stop. */
  watchSyncStatus: (listener: (status: SyncStatus) => void) => () => void;
  /** ADR 140: joins another account and reloads onto it; refuses (a `CoreError`) before anything is kept. */
  join: (phrase: string, relay: string) => Promise<void>;
  /** Puts text on the clipboard. */
  copy: (text: string) => Promise<void>;
  /** [CMD-53] ADR 176: erases this device's data, `seed` making the new account's built-in views, then reloads onto it, or says why nothing was erased. */
  erase: (seed: (storage: StorageAdapter) => Promise<void>) => Promise<void>;
}

export interface SyncDeps extends Pick<SectionDeps, 'core' | 'post' | 'run' | 'runThen'> {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  /** [UI-98] B-125: the time format the sync status's time is shown in. */
  timeFormat: () => TimeFormat;
  localState: LocalState;
  account: SyncAccount;
  /** Settings → Sync, behind the dialog (inside a job). */
  openSettings: (section: 'sync') => Promise<void>;
  toast: (text: string) => void;
  /** [UI-40] Asks the browser to keep the data (ADR 148), outside the queue; nothing in a native app. */
  askToKeep: () => void;
  /** [UI-76] How long a lost connection reads as syncing, when a test shortens it (`devTimings`). */
  lostGraceMs?: number;
  /**
   * [UI-113] ADR 243 decisions 4 and 6: where sync's lines go, where a log is kept (those that can repeat through the
   * held writer); the time since the page loaded, and each showing, which sync's line after the start is judged by.
   */
  held: HeldLog | null;
  log: DiagnosticLog | null;
  sinceLoad: () => number;
  onShown: (listener: () => void) => void;
}

/** [UI-113] ADR 243 decision 4: what the person did to sync, written by the command that did it, each time (no repeat rule). */
function noted(d: Pick<SyncDeps, 'log'>, action: SyncAction): void {
  if (d.log) d.log.log('connection', syncActionDetail(action)).catch(reportLogFailure);
}

export function createSync(d: SyncDeps) {
  const { state } = d;
  const setError = (error: string | null) => {
    if (state.sync.dialog) state.sync.dialog.error = error;
  };
  const show = (page: SyncPage) => {
    if (state.sync.dialog) state.sync.dialog = { ...state.sync.dialog, page, error: null };
  };
  /** Esc and *Back*: the phrase goes back to the relay, the ways' pages to the first, and the first closes it. */
  const back = () => {
    const page = state.sync.dialog?.page;
    if (page === 'choose') state.sync.dialog = null;
    else show(page === 'phrase' ? 'relay' : 'choose');
  };

  /** [UI-80] The text Add a device's code holds: this account's phrase and this device's relay. */
  const deviceCode = computed(() => (state.sync.relay === null ? null : joinText(d.account.phrase, state.sync.relay)));
  // The dialog's own steps are UI state, queued after what was pressed before them (ADR 053); its writes are commands.
  const actions = {
    choose: (way: 'sync' | 'join') => d.post(() => show(way === 'sync' ? 'relay' : 'join'), 'Choose how to sync'),
    back: () => d.post(back, 'Back'),
    /** [SYNC-19] *Continue* on the relay's page: the phrase next, or why the address isn't a relay. */
    checkRelay: (relay: string) =>
      d.post(() => {
        const problem = relayProblem(relay);
        if (problem) setError(problem);
        else show('phrase');
      }, 'Check the relay'),
    start: (relay: string) => d.runThen('sync.start', { relay }, { field: setError }),
    join: (phrase: string, relay: string) => d.runThen('sync.join', { phrase, relay }, { field: setError }),
    copyPhrase: () => copyNow(copier(d), d.account.phrase, PHRASE_COPIED, 'Copy the recovery phrase'),
    /** [UI-80] ADR 149: Add a device's *Copy*: the code's own text, which Join takes pasted. */
    copyJoinText: () => {
      const text = deviceCode.value;
      if (text === null) throw new Error('Add a device shows only while this device syncs.'); // its dialog needs the code
      copyNow(copier(d), text, JOIN_TEXT_COPIED, 'Copy the code’s text');
    },
    ...settingsActions(d),
  };

  const { ui, device } = commandActions(d, follow);

  /**
   * ADR 167: how this device syncs, as another window (or this one) kept it: the connection, Settings → Sync and the
   * shell's mark ([UI-111]) follow, inside a job; once after the start too, for a mark from before the relay was in it.
   */
  async function follow() {
    const sync = await readSync(d.localState);
    d.account.follow(connectionFor(sync));
    Object.assign(state.sync, { relay: sync?.relay ?? null, paused: sync?.paused ?? false });
    await d.account.remember(sync?.relay ?? null);
  }

  /** ADR 057: a step of the one refresh: whether the account holds a task, for the empty list's hint (none while it syncs). */
  async function reload() {
    if (state.sync.relay === null) state.sync.holdsTasks = (await heldTaskCount(d.core)) > 0;
  }

  const { shown } = createSyncStatus({
    state,
    watch: d.account.watchSyncStatus,
    timeZone: () => d.core.clock.timeZone,
    timeFormat: d.timeFormat,
    ...(d.lostGraceMs ? { lostGraceMs: d.lostGraceMs } : {}),
    held: d.held,
    sinceLoad: d.sinceLoad,
    onShown: d.onShown,
  });
  d.onRefresh('the sync status', reload); // [UI-23] the empty list's hint
  d.localState.onChange(() => d.post(follow, 'Follow this device’s sync')); // ADR 167
  return { actions, ui, device, phrase: d.account.phrase, accountId: d.account.accountId, shown, deviceCode, follow };
}

/** Settings → Sync's own controls, at their key or click. */
function settingsActions(d: SyncDeps) {
  return {
    /** [UI-79] The question's answers. */
    // arch-exception(command-wrapper-action): a question's answer; ConfirmDialog's choices are values, not commands (ADR 164)
    removeSync: () => d.run('sync.remove', { confirmed: true }),
    keepSyncing: () => d.post(() => void (d.state.sync.removeAsk = false), 'Keep syncing'),
    /** [UI-80] Add a device's steps: its UI state, queued after what was pressed before them (ADR 053). */
    // Each acts only on the page it was pressed on: an Esc queued before it may have closed the dialog (review F1 of 2ea35dd).
    showCode: () =>
      d.post(() => {
        if (d.state.sync.addDevice === 'warning') d.state.sync.addDevice = 'code';
      }, 'Show the code'),
    toggleWords: () =>
      d.post(() => {
        const page = d.state.sync.addDevice;
        if (page === 'code' || page === 'words') d.state.sync.addDevice = page === 'code' ? 'words' : 'code';
      }, 'Show the words or the code'),
    closeAddDevice: () => d.post(() => void (d.state.sync.addDevice = null), 'Close Add a device'),
    /** [UI-77] *Copy* beside the owner id, and its key. */
    copyOwnerId: () => copyNow(copier(d), d.account.accountId, OWNER_ID_COPIED, 'Copy the owner id'),
  };
}

/** What the sync commands call, inside their jobs: the dialogs and the question (`UiActions`), and starting, joining, pausing and removing sync (`DeviceActions`, R-143). */
function commandActions(d: SyncDeps, follow: () => Promise<void>) {
  const { state } = d;
  const connection = connectionActions(d, follow);
  const ui = {
    openSyncSetup: async () => {
      await d.openSettings('sync');
      state.sync.dialog = { page: 'choose', tasks: await heldTaskCount(d.core), error: null };
    },
    ...connection.ui,
  };
  const device = {
    // Each only on the page it is that page's answer: an Esc queued before it may have gone back or closed the dialog (review F1 of 7a9efd6).
    startSync: async (relay: string) => {
      if (state.sync.dialog?.page !== 'phrase') return;
      await setRelay(d.localState, relay);
      await follow(); // ADR 167's one reader: the connection and Settings → Sync from what is kept (R-229)
      state.sync.dialog = null;
      noted(d, 'on');
      d.askToKeep(); // [UI-40] the device is now one the person relies on
    },
    joinAccount: async (phrase: string, relay: string) => {
      if (state.sync.dialog?.page === 'join') await d.account.join(phrase, relay);
    },
    ...connection.device,
  };
  return { ui, device };
}

/** [UI-78] [UI-79] What pausing, resuming and removing sync call, inside their commands' jobs (ADR 145): the question and Add a device (`UiActions`), the connection (`DeviceActions`). */
function connectionActions(d: SyncDeps, follow: () => Promise<void>) {
  const { state } = d;
  const ui = {
    askRemoveSync: () => void (state.sync.removeAsk = true),
    /** [UI-80] Opens on the warning: nothing secret shows before *Show the code* (ADR 146). */
    openAddDevice: () => void (state.sync.addDevice = 'warning'),
  };
  const device = {
    /** Kept on this device first, so a launch after it opens as it left; then followed as kept, which another window may have removed (R-229). */
    pauseSync: async (paused: boolean) => {
      await setSyncPaused(d.localState, paused);
      await follow();
      noted(d, paused ? 'paused' : 'resumed');
    },
    /** The connection closed, then the relay and its pause forgotten, one write (ADR 160); Set up sync… comes back. Only while its question is still open: a *Keep syncing* queued before the answer closed it. */
    removeSync: async () => {
      if (!state.sync.removeAsk) return;
      d.account.follow(null); // the connection closed before the relay is forgotten
      await setRelay(d.localState, null);
      await follow();
      state.sync.removeAsk = false;
      noted(d, 'stopped');
      d.toast(SYNC_REMOVED);
    },
  };
  return { ui, device };
}

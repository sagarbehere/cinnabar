// [UI-23] The sync dialog (ADR 139): its pages, what each page's actions run, and the empty list's hint. Starting
// and joining are commands (`sync.start`, `sync.join`), which call `ui` here; the checks and words are core's.
import { heldTaskCount, PHRASE_COPIED, relayProblem, setRelay } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import type { SyncPage } from '@cinnabar/ui/logic';
import type { SectionDeps } from '../runner';
import type { AppState } from './app-state';


/** This device's account as the app opened it (`storage.ts`): what the dialog shows and does with it. */
export interface SyncAccount {
  /** [UI-23] Its recovery phrase, shown when sync is set up. */
  phrase: string;
  /** [SYNC-15] Starts syncing through the relay. */
  syncThrough: (relay: string) => void;
  /** ADR 140: joins another account and reloads onto it; refuses (a `CoreError`) before anything is kept. */
  join: (phrase: string, relay: string) => Promise<void>;
  /** Puts text on the clipboard. */
  copy: (text: string) => Promise<void>;
}

export interface SyncDeps extends Pick<SectionDeps, 'core' | 'post' | 'run' | 'runThen'> {
  state: AppState;
  localState: LocalState;
  account: SyncAccount;
  /** Settings → Sync, behind the dialog (inside a job). */
  openSettings: (section: 'sync') => Promise<void>;
  toast: (text: string) => void;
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

  // The dialog's own steps are UI state, queued after what was pressed before them (ADR 053); its writes are commands.
  const actions = {
    choose: (way: 'sync' | 'join') => d.post(() => show(way === 'sync' ? 'relay' : 'join'), 'Choose how to sync'),
    back: () => d.post(back, 'Back'),
    /** [SYNC-19] *Continue* on the relay's page: the phrase next, or why the address isn't a relay. */
    checkRelay: (relay: string) => d.post(() => {
      const problem = relayProblem(relay);
      if (problem) setError(problem);
      else show('phrase');
    }, 'Check the relay'),
    start: (relay: string) => d.runThen('sync.start', { relay }, { field: setError }),
    join: (phrase: string, relay: string) => d.runThen('sync.join', { phrase, relay }, { field: setError }),
    exportFirst: () => d.run('data.export'), // [EXP-01]
    /** Starts the copy while the key or click is being handled (a browser allows it only then), then says so in turn. */
    copyPhrase: () => {
      const copied = d.account.copy(d.account.phrase).then(() => null, (error: unknown) => ({ error }));
      d.post(async () => {
        const failed = await copied;
        if (failed) throw failed.error; // reported by the queue, as any job's error
        d.toast(PHRASE_COPIED);
      }, 'Copy the recovery phrase');
    },
  };

  /** What the sync commands call (`UiActions`), inside their jobs. */
  const ui = {
    openSyncSetup: async () => {
      await d.openSettings('sync');
      state.sync.dialog = { page: 'choose', tasks: await heldTaskCount(d.core), error: null };
    },
    startSync: async (relay: string) => {
      const kept = await setRelay(d.localState, relay);
      d.account.syncThrough(kept);
      state.sync.relay = kept;
      state.sync.dialog = null;
    },
    joinAccount: (phrase: string, relay: string) => d.account.join(phrase, relay),
  };

  /** ADR 057: a step of the one refresh: whether the account holds a task, for the empty list's hint (none while it syncs). */
  async function reload() {
    if (state.sync.relay === null) state.sync.holdsTasks = (await heldTaskCount(d.core)) > 0;
  }

  return { actions, ui, reload, phrase: d.account.phrase };
}

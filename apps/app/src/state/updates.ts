// [UI-81] A new version that waits (ADR 147 decision 6): the web app's, to reload onto, or the Mac app's release, to
// download (ADR 219 amendment 2). The banner shows until its button or ×, and × hides it until the app next launches.
// The worker's side is `service-worker.ts`, the Mac's `mac-updates.ts`; none in the iOS app.
import { MAC_UPDATES, macUpdatesOn, readLocal, writeLocal } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import type { AppUpdates } from '../service-worker';
import type { SectionDeps } from '../runner';
import type { LeaveTo } from '../screen-keys';
import type { AppState } from './app-state';

export interface UpdatesDeps extends Pick<SectionDeps, 'post'> {
  state: AppState;
  updates: AppUpdates | null;
  /** [UI-81] ADR 254 decision 5: this device's values, where *Check for updates* is kept. */
  localState: LocalState;
  /** [UI-67] Leaving the view editor, which asks first while it has unsaved changes (`editor.ts`). */
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
}

export function createUpdates(d: UpdatesDeps) {
  const { state, updates } = d;
  return {
    /** ADR 159: once start-up is queued. In its own job, as anything that changes what the window shows (ADR 053); a hidden banner stays hidden. */
    listen: () => {
      updates?.onWaiting((next) =>
        d.post(() => {
          if (next === null)
            state.update = null; // [UI-81] the Mac's check turned off: no version is told of
          else state.update = state.update ? { ...state.update, next } : { banner: 'waiting', next }; // a newer release, the banner as it was
        }, 'A new version waits'),
      );
      // [UI-81] ADR 254 decision 5: the Mac's check asks once this device's switch is read, after the account opened, and
      // follows it as another window changes it (ADR 167)
      const switchTo = updates?.switchTo;
      if (!switchTo) return;
      // any value of this device changing calls it (a view opened writes one): only a change of the switch is passed on
      const follow = () =>
        d.post(async () => {
          const on = macUpdatesOn(await readLocal(d.localState, MAC_UPDATES));
          if (on === state.macUpdates) return;
          state.macUpdates = on;
          switchTo(on);
        }, 'Check for updates');
      follow();
      d.localState.onChange(follow);
    },
    /** What the update commands call (`DeviceActions`), inside their jobs. */
    device: {
      // Their commands run only while a version waits (and × only while the banner shows), which only `updates` reports.
      // [UI-67] R-328: a reload leaves the view editor too, so with unsaved changes it asks first, as every other way out
      reloadToUpdate: async () => {
        if (!updates) throw new Error('Nothing reports new versions here.');
        await d.leaveEditor(() => updates.apply());
      },
      downloadUpdate: async () => {
        if (!updates) throw new Error('Nothing reports new versions here.');
        await updates.apply();
      },
      hideUpdate: () => {
        if (state.update) state.update = { ...state.update, banner: 'hidden' };
      },
      setMacUpdates: async (on: boolean) => {
        const switchTo = updates?.switchTo;
        if (!switchTo) throw new Error('This app checks for no updates of its own.');
        await writeLocal(d.localState, MAC_UPDATES, on);
        state.macUpdates = on;
        switchTo(on);
      },
    },
  };
}

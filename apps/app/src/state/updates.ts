// [UI-81] A new version of the web app that waits (ADR 147 decision 6): the banner shows until *Reload* or ×, and ×
// hides it until the app next launches. The worker's side is `service-worker.ts`; none in the desktop app.
import type { AppUpdates } from '../service-worker';
import type { SectionDeps } from '../runner';
import type { LeaveTo } from '../screen-keys';
import type { AppState } from './app-state';

export interface UpdatesDeps extends Pick<SectionDeps, 'post'> {
  state: AppState;
  updates: AppUpdates | null;
  /** [UI-67] Leaving the view editor, which asks first while it has unsaved changes (`editor.ts`). */
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
}

export function createUpdates(d: UpdatesDeps) {
  const { state, updates } = d;
  return {
    /** ADR 159: once start-up is queued. In its own job, as anything that changes what the window shows (ADR 053); a hidden banner stays hidden. */
    listen: () => updates?.onWaiting(() => d.post(() => void (state.update ??= 'waiting'), 'A new version waits')),
    /** What the update commands call (`DeviceActions`), inside their jobs. */
    device: {
      // Their commands run only while a version waits (and × only while the banner shows), which only `updates` reports.
      // [UI-67] R-328: a reload leaves the view editor too, so with unsaved changes it asks first, as every other way out
      reloadToUpdate: async () => {
        if (!updates) throw new Error('Nothing reports new versions here.');
        await d.leaveEditor(() => updates.apply());
      },
      hideUpdate: () => void (state.update = 'hidden'),
    },
  };
}

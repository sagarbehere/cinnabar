/// <reference types="vite-plugin-pwa/client" />
// [UI-39] The service worker (ADR 147 decision 2), registered only in a browser: a native app loads its files
// from itself, and Vite's development server has none (vite-plugin-pwa's register is a no-op there). [UI-81] A new
// version waits for the person (decisions 5, 6): `onWaiting` says one has installed, `apply` hands over and reloads;
// an open window looks for one every 15 minutes while visible, and each time it is shown again (ADR 147 decision 5, as
// amended 2026-11-04; `whileShown`, R-306).
import type { NewVersion } from '@cinnabar/core';
import { UPDATE_CHECK_MS, whileShown, windowTimers, type ShownLife } from '@cinnabar/ui/logic';
import { registerSW } from 'virtual:pwa-register';
import { reportError } from './errors';
import type { Host } from './host';

export interface AppUpdates {
  /**
   * Calls `listener` with what a new version asks once one is known: the worker's, installed and waiting; the Mac's, out
   * (`mac-updates.ts`); null when none waits any more (the Mac's check turned off, ADR 254 decision 5).
   */
  onWaiting: (listener: (next: NewVersion | null) => void) => void;
  /** Does what it asks: the waiting version takes over and the page reloads; the Mac's download page opens. */
  apply: () => Promise<void>;
  /**
   * [UI-81] ADR 254 decision 5: the person's *Check for updates*, the Mac's check alone (the worker's has no switch: the
   * web app updates from the site it is loaded from). It asks nothing until told, once this device's value can be read.
   */
  switchTo?: (on: boolean) => void;
}

const RELOAD: NewVersion = { kind: 'reload' };

/** What the worker needs of the page: whether it is shown, when that changes, and reloading it ([UI-81]). */
export interface PageHost extends ShownLife {
  reload: () => void;
}

export function startServiceWorker(host: Pick<Host, 'updates'>, page: PageHost): AppUpdates | null {
  if (!host.updates) return null;
  const listeners: ((next: NewVersion) => void)[] = [];
  let waiting = false;
  let registration: ServiceWorkerRegistration | undefined;
  registerSW({
    immediate: true,
    onNeedRefresh: () => {
      waiting = true;
      for (const listener of listeners) listener(RELOAD);
    },
    onNeedReload: () => undefined, // the hand-over reloads (`handOver`); vite-plugin-pwa's own would reload a second time
    onRegisteredSW: (_url, registered) => {
      registration = registered;
      if (registered)
        whileShown({ timers: windowTimers, life: page, everyMs: UPDATE_CHECK_MS, run: () => lookAgain(registered) }); // registering looked
    },
    // A failed registration leaves the app working online, as before it had one; the console says why.
    onRegisterError: (error: unknown) => reportError('service worker registration failed', error),
  });
  return {
    onWaiting: (listener) => {
      listeners.push(listener);
      if (waiting) listener(RELOAD);
    },
    apply: async () => handOver(registration, page),
  };
}

/**
 * The waiting version takes over, and the page reloads once it is active, so the reload loads it. On a page no worker
 * controlled (a first visit), a new one doesn't wait: the page just reloads. Not vite-plugin-pwa's own update, which
 * there finds nothing waiting and does nothing, so the banner's Reload would do nothing.
 */
function handOver(registration: ServiceWorkerRegistration | undefined, page: PageHost) {
  const next = registration?.waiting;
  if (!next) return page.reload(); // a page no worker controlled (a first visit): the new one is active already
  next.addEventListener('statechange', () => {
    if (next.state === 'activated') page.reload();
  });
  next.postMessage({ type: 'SKIP_WAITING' }); // the worker vite-plugin-pwa generates takes over on this message
}

/** [UI-81] Asks the browser to look for a new version now (`whileShown` decides when). */
function lookAgain(registration: ServiceWorkerRegistration) {
  registration.update().then(
    () => undefined,
    (error: unknown) => reportError('looking for a new version failed', error), // offline, most often: the next look tries again
  );
}

/// <reference types="vite-plugin-pwa/client" />
// [UI-39] The service worker (ADR 147 decision 2), registered only in a browser: the desktop app loads its files
// from itself, and Vite's development server has none (vite-plugin-pwa's register is a no-op there). [UI-81] A new
// version waits for the person (decisions 5, 6): `onWaiting` says one has installed, `apply` hands over and reloads.
import { lookAgainWhenShown, timerNow } from '@cinnabar/ui/logic';
import { registerSW } from 'virtual:pwa-register';
import { logRaw } from './errors';

export interface AppUpdates {
  /** Calls `listener` once a new version has installed and waits. */
  onWaiting: (listener: () => void) => void;
  /** Tells the waiting version to take over; the page reloads once it has. */
  apply: () => Promise<void>;
}

/** What the worker needs of the page: whether it is shown, when that changes, and reloading it ([UI-81]). */
export interface PageHost {
  shown: () => boolean;
  onShown: (listener: () => void) => void;
  reload: () => void;
}

export function startServiceWorker(isTauri: boolean, page: PageHost): AppUpdates | null {
  if (isTauri) return null;
  const listeners: (() => void)[] = [];
  let waiting = false;
  let registration: ServiceWorkerRegistration | undefined;
  registerSW({
    immediate: true,
    onNeedRefresh: () => {
      waiting = true;
      for (const listener of listeners) listener();
    },
    onRegisteredSW: (_url, registered) => {
      registration = registered;
      if (registered) page.onShown(lookAgainWhenShown({ now: timerNow, shown: page.shown, look: () => lookAgain(registered) }));
    },
    // A failed registration leaves the app working online, as before it had one; the console says why.
    onRegisterError: (error: unknown) => logRaw('service worker registration failed', error),
  });
  return {
    onWaiting: (listener) => {
      listeners.push(listener);
      if (waiting) listener();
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
    else if (next.state === 'redundant') handOver(registration, page); // a newer version replaced it: that one takes over
  });
  next.postMessage({ type: 'SKIP_WAITING' }); // the worker vite-plugin-pwa generates takes over on this message
}

/** [UI-81] Asks the browser to look for a new version now (`lookAgainWhenShown` decides when). */
function lookAgain(registration: ServiceWorkerRegistration) {
  registration.update().then(
    () => undefined,
    (error: unknown) => logRaw('looking for a new version failed', error), // offline, most often: the next look tries again
  );
}

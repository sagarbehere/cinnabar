// [UI-39] The service worker (ADR 147 decision 2), registered only in a browser: the desktop app loads its files
// from itself, and Vite's development server has none (vite-plugin-pwa's register is a no-op there).
import { registerSW } from 'virtual:pwa-register';
import { logRaw } from './errors';

export function startServiceWorker(isTauri: boolean): void {
  if (isTauri) return;
  // A failed registration leaves the app working online, as before it had one; the console says why.
  registerSW({ immediate: true, onRegisterError: (error: unknown) => logRaw('service worker registration failed', error) });
}

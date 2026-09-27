// Must run on the main thread before any other Evolu code ([SYNC-16], [SYNC-17]).
import { installPolyfills } from '@evolu/common/polyfills';

export interface PlatformWindow {
  SharedWorker?: unknown;
}

/**
 * Installs Evolu's polyfills (Safari and WKWebView lack DisposableStack; Node 24 lacks the Map
 * upsert methods). In Tauri it also removes SharedWorker, so Evolu uses its one-tab fallback:
 * Evolu's SharedWorker never starts in WKWebView under tauri:// (ADR 014).
 */
export function prepareEvoluPlatform(win: PlatformWindow, o: { isTauri: boolean }): void {
  installPolyfills();
  if (o.isTauri) delete win.SharedWorker;
}

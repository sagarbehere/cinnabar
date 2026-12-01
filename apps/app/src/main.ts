// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { hearDoubleTaps } from './double-tap';
import { keepEvoluEvents } from '@cinnabar/storage/evolu/web';
import { keepNativeStorage, resolveHost } from './host';
import { logRaw } from './errors';
import { createPageLife } from './page-life';
import { timerNow, windowTimers } from '@cinnabar/ui/logic';
import { reloadPage } from './reload';
import { startServiceWorker } from './service-worker';
import { invoke } from '@tauri-apps/api/core';
import { LINKS } from './build-info';
import { linkOpener } from './links';
import { startMacUpdates } from './mac-updates';

// [UI-90] ADR 175: the page's lifecycle, its one owner, made first so everything that follows it hears it.
const life = createPageLife({
  doc: document,
  win: window,
  locks: navigator.locks,
  newId: () => crypto.randomUUID(),
  now: timerNow,
});
// [UI-69] A double tap on a touch screen is a double-click: iOS's web view needs the page to listen for one.
hearDoubleTaps(document);
// R-443: what this app runs in and offers, once, before anything decides by it.
const host = await resolveHost(navigator);
keepNativeStorage(host, navigator.storage, logRaw); // [UI-40] ADR 211: a native app asks, silently
if (host.log) keepEvoluEvents(); // [UI-113] ADR 223's second amendment: Evolu's events kept for the diagnostic log (iOS, the Mac), before the first open
// [UI-39] [UI-81] The service worker, and the new versions it reports to the app; looked for again when the window is shown.
const updates =
  startServiceWorker(host, {
    shown: life.shown,
    onShown: life.onShown,
    onHidden: life.onHidden,
    reload: () => reloadPage('update'), // the hand-over's, after `afterWrites` waited (App.vue)
  }) ??
  // [UI-81] ADR 219 amendment 2: the Mac app's release build asks the website for the latest release instead.
  startMacUpdates(host, {
    timers: windowTimers,
    life,
    now: timerNow,
    website: LINKS.website,
    latest: (address) => invoke<string>('latest_version', { address }),
    open: linkOpener(host, window),
    log: logRaw,
  });
createApp(App, { host, updates, life }).mount('#app');

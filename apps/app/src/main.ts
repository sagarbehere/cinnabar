// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { hearDoubleTaps } from './double-tap';
import { keepEvoluEvents, oneWindow } from '@cinnabar/storage/evolu/web';
import { keepNativeStorage, resolveHost } from './host';
import { logRaw } from './errors';
import { createPageLife } from './page-life';
import { startServiceWorker } from './service-worker';

// [UI-90] ADR 175: the page's lifecycle, its one owner, made first so everything that follows it hears it.
const life = createPageLife({ doc: document, win: window, locks: navigator.locks, newId: () => crypto.randomUUID() });
// [UI-69] A double tap on a touch screen is a double-click: iOS's web view needs the page to listen for one.
hearDoubleTaps(document);
// R-443: what this app runs in and offers, once, before anything decides by it.
const host = await resolveHost(navigator);
keepNativeStorage(host, navigator.storage, logRaw); // [UI-40] ADR 211: a native app asks, silently
if (host.wakes) keepEvoluEvents(); // [UI-113] ADR 223's second amendment: Evolu's events kept for the diagnostic log (iOS), before the first open
if (host.oneWindow) oneWindow(); // [DATA-13] ADR 230: a read under the windows' lock answers from memory too
// [UI-39] [UI-81] The service worker, and the new versions it reports to the app; looked for again when the window is shown.
const updates = startServiceWorker(host, {
  shown: life.shown,
  onShown: life.onShown,
  onHidden: life.onHidden,
  reload: () => location.reload(),
});
createApp(App, { host, updates, life }).mount('#app');

// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import { isTauri } from './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { createPageLife } from './page-life';
import { startServiceWorker } from './service-worker';

// [UI-90] ADR 175: the page's lifecycle, its one owner, made first so everything that follows it hears it.
const life = createPageLife({ doc: document, win: window, locks: navigator.locks, newId: () => crypto.randomUUID() });
// [UI-39] [UI-81] The service worker, and the new versions it reports to the app; looked for again when the window is shown.
const updates = startServiceWorker(isTauri, { shown: life.shown, onShown: life.onShown, onHidden: life.onHidden, reload: () => location.reload() });
createApp(App, { updates, life }).mount('#app');

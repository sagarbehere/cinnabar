// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import { isTauri } from './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { startServiceWorker } from './service-worker';

// [UI-39] [UI-81] The service worker, and the new versions it reports to the app; looked for again when the window is shown.
const updates = startServiceWorker(isTauri, { shown: () => document.visibilityState === 'visible', onShown: (listener) => document.addEventListener('visibilitychange', listener), reload: () => location.reload() });
createApp(App, { updates }).mount('#app');

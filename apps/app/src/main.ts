// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import { isTauri } from './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { startServiceWorker } from './service-worker';

startServiceWorker(isTauri); // [UI-39]
createApp(App).mount('#app');

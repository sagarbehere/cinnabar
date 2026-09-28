// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';

createApp(App).mount('#app');

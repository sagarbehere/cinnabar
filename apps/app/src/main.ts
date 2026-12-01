// Evolu's platform setup must run before anything else imports Evolu ([SYNC-16]).
import './platform';
import { createApp } from 'vue';
import '@cinnabar/ui/styles.css';
import App from './App.vue';
import { hearDoubleTaps } from './double-tap';
import { keepEvoluEvents } from '@cinnabar/storage/evolu/web';
import { keepNativeStorage, resolveHost } from './host';
import { consoleOnly, errorsTo, reportError, reportLogFailure } from './errors';
import { heldLog } from './held-log';
import { deviceLog, deviceWakes } from './tauri-wakes';
import { devWakes } from './dev-wakes';
import { devClock } from './dev';
import { instantMs, reloadedDetail } from '@cinnabar/core';
import { createPageLife } from './page-life';
import { timerNow, windowTimers } from '@cinnabar/ui/logic';
import { reloadPage, takeReloadMark } from './reload';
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
const clock = devClock(); // [DATA-03] the one source of now and today
const now = () => instantMs(clock.now());
/** [UI-108] [UI-113] ADR 208: iOS's background wakes and their log, through the shell; a dev build's `?wakes=memory`, one kept in memory. */
const wakes = deviceWakes(host) ?? devWakes(now);
/**
 * [UI-113] ADR 243 decision 1: the diagnostic log, made here, before anything that can write to it: the wakes' on iOS (or
 * the dev build's), the shell's own on the Mac (ADR 242's amendment decision 5); none in a browser. Its start line first.
 */
const log = wakes ?? deviceLog(host);
log?.started().catch(reportLogFailure);
const reloaded = takeReloadMark(); // [UI-113] ADR 243 decision 9: why the app reloaded itself, read once, after the start line
if (log && reloaded) log.log('reloaded', reloadedDetail(reloaded)).catch(reportLogFailure);
/** [UI-113] ADR 243 decision 2: the one writer of the lines that can repeat; a count still held is written at each hide. */
const held = log ? heldLog(log, now, reportLogFailure) : null;
if (held) life.onHidden(held.flush);
errorsTo(held); // decision 3: errors from now on write their line; before, the console alone
keepNativeStorage(host, navigator.storage, reportError); // [UI-40] ADR 211: a native app asks, silently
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
    log: consoleOnly, // its line is the check's own (`noted`)
    noted: log ? (detail) => void log.log('update', detail).catch(reportLogFailure) : null, // [UI-113] ADR 243 decision 7
  });
createApp(App, { host, updates, life, clock, wakes, log, held }).mount('#app');

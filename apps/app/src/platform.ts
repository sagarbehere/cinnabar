// Imported first by main.ts: Evolu's polyfills and the Tauri SharedWorker workaround must be in
// place before any other Evolu code runs ([SYNC-16], [SYNC-17]).
import { prepareEvoluPlatform } from '@cinnabar/storage/evolu/platform';

export const isTauri = '__TAURI_INTERNALS__' in window;
prepareEvoluPlatform(window as { SharedWorker?: unknown }, { isTauri });

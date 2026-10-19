// [UI-81] A new version of the web app that waits for the person (ADR 147 decisions 5, 6): its banner's words, and
// whether it shows. The service worker's side is the web platform's (`apps/app/src/service-worker.ts`).
import { APP_DISPLAY_NAME } from './app-info';

/** `waiting`: a new version has installed and the banner shows; `hidden`: × hid it until the app next launches. */
export type UpdateState = 'waiting' | 'hidden';

export const UPDATE_READY = `A new version of ${APP_DISPLAY_NAME} is ready. Reload when it suits you; nothing you’ve saved is lost.`;

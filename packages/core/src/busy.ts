// [UI-92] ADR 177: what the app says while the job in its turn is slow; the wording the spec defines.
import { APP_DISPLAY_NAME } from './app-info';

/** The queue's job in its turn: not slow (or none), slower than a second, slower than half a minute. */
export type BusyState = 'idle' | 'working' | 'long';

export const BUSY_TEXT: Record<Exclude<BusyState, 'idle'>, string> = {
  working: 'Working…',
  long: `Still working. If this doesn’t finish, quit and reopen ${APP_DISPLAY_NAME}.`,
};

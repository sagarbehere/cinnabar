// [UI-92] ADR 177: what the app says while the job in its turn is slow; the wording the spec defines.
import { APP_DISPLAY_NAME } from './app-info';
import type { WorkingText } from './commands/registry';

/** The queue's job in its turn: not slow (or none), slower than a second, slower than half a minute. */
export type BusyState = 'idle' | 'working' | 'long';

export const BUSY_TEXT: Record<Exclude<BusyState, 'idle'>, string> = {
  working: 'Working…',
  long: `Still working. If this doesn’t finish, quit and reopen ${APP_DISPLAY_NAME}.`,
};

/** [UI-92] [EXP-10] What the app shows while work is slow: the toasts' line, or a long command's dialog. */
export interface BusyShown {
  /** The line above the toasts: none while a command's dialog says what it does. */
  toast?: string;
  /** A long command's dialog (ADR 182): its words, and [UI-92]'s 30-second words after half a minute. */
  dialog?: WorkingText & { long?: string };
}

/** [UI-92] [EXP-10] ADR 182 decisions 4, 6: the dialog takes "Working…"'s place, and takes its 30-second words. */
export function busyShown(busy: BusyState, working: WorkingText | null): BusyShown {
  if (working) return { dialog: busy === 'long' ? { ...working, long: BUSY_TEXT.long } : working };
  return busy === 'idle' ? {} : { toast: BUSY_TEXT[busy] };
}

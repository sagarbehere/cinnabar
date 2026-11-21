// [UI-73] What the app says when storage or a command fails (ADR 052): the wording the spec defines.
import { APP_DISPLAY_NAME } from './app-info';

/** Why there is no database to use: the window shows only this. */
export type FatalProblem =
  | 'cannot-open'
  | 'needs-newer-version'
  | 'other-version-open'
  | 'held-elsewhere'
  | 'erasing-elsewhere'
  | 'erase-failed'
  | 'erase-unfinished';

export const FATAL_TEXT: Record<FatalProblem, string> = {
  'cannot-open': `${APP_DISPLAY_NAME} couldn’t open your data.`,
  'needs-newer-version': `Your data needs a newer version of ${APP_DISPLAY_NAME}.`,
  'other-version-open': `Another version of ${APP_DISPLAY_NAME} has this data open. Close it to continue.`,
  'held-elsewhere': `Another window of ${APP_DISPLAY_NAME} is holding your data. Close it, or restart the browser, then reopen ${APP_DISPLAY_NAME}.`,
  'erasing-elsewhere': `Another window of ${APP_DISPLAY_NAME} is erasing this device’s data.`, // [CMD-53] until it reloads
  'erase-failed': 'Couldn’t erase this device’s data, so nothing was erased.', // [CMD-53] with the reason, and *Reload*
  'erase-unfinished': 'This device’s data was erased, but its new account couldn’t be kept.', // [CMD-53] D62: with the reason, and *Reload*
};

/** [UI-73] [CMD-53] Whether the message offers *Reload*: after an erase ended in this window, which let go of its database (D60, D62). */
export const FATAL_RELOADS: Record<FatalProblem, boolean> = {
  'cannot-open': false,
  'needs-newer-version': false,
  'other-version-open': false,
  'held-elsewhere': false,
  'erasing-elsewhere': false,
  'erase-failed': true,
  'erase-unfinished': true,
};

/** The banners: a storage error while running, and a browser that gives no lasting storage. */
export const BANNER_TEXT = {
  runtime: `Something went wrong saving your data. Recent changes may not be saved. Quit and reopen ${APP_DISPLAY_NAME}.`,
  volatile: 'This window can’t store data permanently: changes are lost when it closes.',
} as const;

/** A command that failed with an error the app doesn't word for the user. */
export const couldNotFinish = (command: string) => `Couldn’t finish “${command}”.`;

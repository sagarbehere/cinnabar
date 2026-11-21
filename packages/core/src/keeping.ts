// [UI-40] Whether the browser keeps this device's data for good (ADR 148): the states, their words in
// Settings → Data, and the note a join leaves for the joined account to ask once it has opened. Reading
// the state and asking are the web platform's (`apps/app/src/keep-data.ts`); a native app has neither.
import type { LocalState } from '@cinnabar/storage/adapter';
import { APP_DISPLAY_NAME } from './app-info';
import { localValue, updateLocal, writeLocal } from './local-value';

/** [UI-40] What the browser says: it keeps the data; it refused; or it hasn't been asked, or hasn't said. */
export type KeepState = 'protected' | 'refused' | 'unprotected';

export const KEEP_TITLE = 'Keep your data in this browser';

/** [UI-40] The state's words, the button (none once protected) and the notes under it. */
export interface KeepWords {
  state: string;
  /** How the state is drawn: `ok` once the data is kept, `mute` while it isn't (words carry it; colour is never the only cue). */
  tone: 'ok' | 'mute';
  button: string | null;
  notes: string[];
}

/** [UI-40] ADR 168: Safari's 7-day rule, ending the section in a Safari tab on an iPhone or iPad, whatever the state. */
const SAFARI_TAB_NOTE = `Safari deletes a site’s data after 7 days of using Safari without opening it. Added to your Home Screen, ${APP_DISPLAY_NAME} keeps its data, but starts without the tasks here: to take them with you, set up sync first and join this account from the Home Screen, or export them and import them there.`;

export function keepWords(state: KeepState, syncing: boolean, safariTab = false): KeepWords {
  const words = stateWords(state, syncing);
  return safariTab ? { ...words, notes: [...words.notes, SAFARI_TAB_NOTE] } : words;
}

function stateWords(state: KeepState, syncing: boolean): KeepWords {
  if (state === 'protected') {
    return {
      state: 'Protected',
      tone: 'ok',
      button: null,
      notes: [
        'Your tasks are saved in this browser, on this device, and the browser won’t delete them to make room. They stay until you clear them yourself.',
      ],
    };
  }
  if (state === 'refused') {
    return {
      state: 'The browser said no',
      tone: 'mute',
      button: 'Ask again',
      notes: [
        'Your tasks are saved in this browser, on this device, but the browser may still delete them if the device runs very low on disk space.',
        'Some browsers agree only for sites you use often or have installed as an app.',
        ...(syncing
          ? ['Your synced tasks are also on your relay, so they come back when this device syncs again.']
          : []),
      ],
    };
  }
  return {
    state: 'Not yet protected',
    tone: 'mute',
    button: 'Protect it',
    notes: [
      `Your tasks are saved in this browser, on this device. Browsers can delete what websites save when the device runs very low on disk space. Protecting it asks the browser never to delete ${APP_DISPLAY_NAME}’s data for that reason; it then stays until you clear it yourself.`,
      'Your browser may ask you to allow it.',
    ],
  };
}

/** The note a join leaves in the joined account ([UI-40]): only a kept `true` is one (lesson 6). */
export const ASK_TO_KEEP = localValue<true>('askToKeepData', 'account', (v) => (v === true ? true : undefined));

/** [UI-40] *Join* reloads the window, which would end the browser's question: the joined account asks once it has opened. */
export const askToKeepOnOpen = (local: Pick<LocalState, 'set' | 'oneAtATime'>): Promise<void> =>
  writeLocal(local, ASK_TO_KEEP, true);

/** [UI-40] Whether a join left the note; taking it clears it, so it asks once, in one window of all that start together. */
export const takeAskToKeep = (local: Pick<LocalState, 'get' | 'set' | 'oneAtATime'>): Promise<boolean> =>
  updateLocal(local, ASK_TO_KEEP, (kept) => (kept === true ? { keep: null, answer: true } : { answer: false })); // R-304: every window starts after a join

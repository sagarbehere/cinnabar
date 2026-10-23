// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createEvoluDeps, createRun } from '@evolu/web';
import { deleteDatabaseFiles, type DeleteDatabaseDeps, type DeleteRefusal } from './delete';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';

export { isRecoveryPhrase } from './open';
export type { DeleteRefusal } from './delete';
export type { OpenedEvolu } from './open';

/**
 * [UI-40] Evolu never asks the browser to keep the data (since `@evolu/web` 3.4 it asks after the first change, which
 * Firefox puts to the person with no context): the app asks when sync starts, and from Settings → Data (ADR 148).
 */
const neverAsk = () => undefined;

export const openEvoluWeb = (o: OpenEvoluOptions): Promise<OpenedEvolu> => openEvolu(createRun(createEvoluDeps({ requestPersistentStorage: neverAsk })), o);

/** ADR 176 decision 4: deletes closed database `name`'s files from this browser's (or webview's) storage, all or nothing (`deleteDatabaseFiles`). */
export const deleteDatabaseWeb = (name: string, o: Omit<DeleteDatabaseDeps, 'locks' | 'root'>): Promise<DeleteRefusal | null> =>
  deleteDatabaseFiles(name, { locks: navigator.locks, root: () => navigator.storage.getDirectory(), ...o });

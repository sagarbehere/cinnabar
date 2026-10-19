// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createEvoluDeps, createRun } from '@evolu/web';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';

export { isRecoveryPhrase } from './open';

/**
 * [UI-40] Evolu never asks the browser to keep the data (since `@evolu/web` 3.4 it asks after the first change, which
 * Firefox puts to the person with no context): the app asks when sync starts, and from Settings → Data (ADR 148).
 */
const neverAsk = () => undefined;

export const openEvoluWeb = (o: OpenEvoluOptions): Promise<OpenedEvolu> => openEvolu(createRun(createEvoluDeps({ requestPersistentStorage: neverAsk })), o);

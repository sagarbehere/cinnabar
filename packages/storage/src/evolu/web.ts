// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createEvoluDeps, createRun } from '@evolu/web';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';

export { isRecoveryPhrase } from './open';

export const openEvoluWeb = (o: OpenEvoluOptions): Promise<OpenedEvolu> => openEvolu(createRun(createEvoluDeps()), o);

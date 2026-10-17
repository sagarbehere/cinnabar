// Opens Evolu in a browser or webview (the app and the PWA). Call prepareEvoluPlatform first.
import { createEvoluDeps, createRun } from '@evolu/web';
import { openEvolu, type OpenEvoluOptions, type OpenedEvolu } from './open';

export interface OpenEvoluWebOptions extends OpenEvoluOptions {
  onStorageUnavailable?: () => void;
}

export const openEvoluWeb = (o: OpenEvoluWebOptions): Promise<OpenedEvolu> =>
  openEvolu(createRun(createEvoluDeps(o.onStorageUnavailable ? { onStorageUnavailable: o.onStorageUnavailable } : {})), o);

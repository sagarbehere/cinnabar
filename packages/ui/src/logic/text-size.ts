// [UI-94] ADR 184: this device's text size, applied on the root as `--title-size` (tokens.css scales the type and the
// rows by it), a device value as the theme is (`startDeviceValue`).
import { TEXT_SIZE, TEXT_SIZES } from '@cinnabar/core';
import { startDeviceValue, type LocalStore } from './device-value';

export interface TextSizeHost {
  /** Sets `--title-size` on the document element: a task title's size in pixels. */
  setTextSize: (size: number) => void;
}

/** Applies the kept size, or the default (D69: always set, so one path draws every size). */
export const startTextSize = (host: TextSizeHost, local: LocalStore) =>
  startDeviceValue(local, TEXT_SIZE, TEXT_SIZES.default, host.setTextSize);

/** [UI-94] A size in words, "17 px", wherever it is shown (R-271). */
export const textSizeText = (size: number): string => `${size} px`;

/** The browser implementation of TextSizeHost. */
export const browserTextSizeHost = (doc: Document): TextSizeHost => ({
  setTextSize: (size) => doc.documentElement.style.setProperty('--title-size', String(size)),
});

// [UI-94] The stories' text size, set on the root as the app sets it (`browserTextSizeHost`), and its largest.
import { TEXT_SIZES } from '@cinnabar/core';
import { browserTextSizeHost } from '../logic/text-size';

/** Draws the story at `size` px, as Settings → General does. */
export const setTextSize = (size: number) => browserTextSizeHost(document).setTextSize(size);

/** The largest text size Settings → General offers. */
export const largestText = () => setTextSize(TEXT_SIZES.max);

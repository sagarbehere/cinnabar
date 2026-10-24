// [UI-94] ADR 184: the spec's pixel sizes for text, rows and the indent are at a 15px title; the app draws them scaled
// to its text size, 17px by default, rounded to whole pixels as tokens.css rounds them.
import { TEXT_SIZES } from '../../../packages/core/src/commands/text-size';

/** A size the spec gives at a 15px title, as drawn at the default text size. */
export const atDefaultSize = (px: number): number => Math.round((px * TEXT_SIZES.default) / 15);

// [UI-94] [CMD-54] This device's text size (ADR 184): a task title's size in whole pixels, kept only on the device ([DATA-13]).
import { localValue } from '../local-value';

/** ADR 184 decisions 1 and 4: the range (from 14, iOS's smallest, ADR 237), and the size with nothing chosen, on every device. */
export const TEXT_SIZES = { min: 14, max: 24, default: 17 } as const;

/** A size in the range: the nearest whole pixel, a size past an end that end (ADR 184 decision 1). */
export const textSizeIn = (size: number) => Math.min(TEXT_SIZES.max, Math.max(TEXT_SIZES.min, Math.round(size)));

/**
 * As kept, a device's own (a join carries it, ADR 140): a number outside the range reads as its nearest end, so a
 * later range can't break a device; anything else as none, the default.
 */
export const TEXT_SIZE = localValue<number>('textSize', 'device', (v) =>
  typeof v === 'number' && !Number.isNaN(v) ? textSizeIn(v) : undefined,
);

/** [CMD-54] The size one pixel larger (`1`) or smaller (`-1`); none at the range's end, where the command does nothing. */
export function textSizeAfter(size: number, by: 1 | -1): number | null {
  const next = textSizeIn(size + by);
  return next === size ? null : next;
}

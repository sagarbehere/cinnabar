import { describe, expect, it } from 'vitest';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { readLocal } from '../local-value';
import { TEXT_SIZE, textSizeAfter } from './text-size';

describe('this device’s text size (ADR 184)', () => {
  it('[UI-94] a kept size outside 13–24 reads as the nearest end, a fraction as the nearest pixel, and anything but a number as none', async () => {
    const read = (kept: unknown) => readLocal(createMemoryLocalState({ textSize: kept }), TEXT_SIZE);
    expect(await Promise.all([20, 9, 40, 16.6, '18', null, Number.NaN].map(read))).toEqual([
      20,
      13,
      24,
      17,
      undefined,
      undefined,
      undefined,
    ]);
  });

  it('[CMD-54] one pixel larger or smaller, and none past the range’s ends', () => {
    expect([
      textSizeAfter(17, 1),
      textSizeAfter(17, -1),
      textSizeAfter(24, 1),
      textSizeAfter(13, -1),
      textSizeAfter(23, 1),
    ]).toEqual([18, 16, null, null, 24]);
  });
});

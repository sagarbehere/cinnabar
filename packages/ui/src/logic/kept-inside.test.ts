import { describe, expect, it } from 'vitest';
import { keptInside } from './kept-inside';

describe('[UI-18] [UI-68] a floating thing kept inside the window', () => {
  it('[UI-18] the ghost sits where it is asked while it fits; near the right edge it moves left, never past the left edge', () => {
    expect(keptInside(100, 200, 1440, 8)).toBe(100); // fits
    expect(keptInside(300, 200, 393, 8)).toBe(185); // a phone's right edge: 393 - 8 - 200
    expect(keptInside(300, 377, 393, 8)).toBe(8); // as wide as the window allows: at the left edge
    expect(keptInside(-20, 200, 393, 8)).toBe(8); // never off the left
  });
});

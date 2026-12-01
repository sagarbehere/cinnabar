// [UI-113] [CMD-33] ADR 242's amendment, decision 4: the click guard's lines in the diagnostic log.
import { describe, expect, it } from 'vitest';
import { guardedDetail, latePaintDetail } from './guard-lines';

describe('the click guard’s diagnostic lines', () => {
  it('[UI-113] a click it would have ignored: which input, how long after the move, what moved the rows; no title', () => {
    expect(guardedDetail({ input: 'checkbox', afterMs: 300, cause: 'run' })).toBe(
      'Click guard (watching): a checkbox 0.3 s after the rows moved (the ticked tasks leaving); it went through',
    );
    expect(guardedDetail({ input: 'open', afterMs: 1200, cause: 'elsewhere' })).toBe(
      'Click guard (watching): a double-click or tap opening a task 1.2 s after the rows moved (another device’s change); it went through',
    );
    expect(guardedDetail({ input: 'swipe', afterMs: 0, cause: 'countdown' })).toContain('a swipe 0.0 s');
    expect(guardedDetail({ input: 'select', afterMs: 0, cause: 'clock' })).toContain(
      '(the minute’s or the day’s turn)',
    );
  });

  it('[UI-113] a move painted after the guard’s cap', () => {
    expect(latePaintDetail({ afterMs: 1800, capMs: 1500, cause: 'elsewhere' })).toBe(
      'Click guard: the rows moved by another device’s change were painted 1.8 s after the move, after the guard’s 1.5 s',
    );
  });
});

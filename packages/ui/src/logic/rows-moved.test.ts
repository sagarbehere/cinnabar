import { describe, expect, it } from 'vitest';
import { rowsMoved } from './rows-moved';

const rows = (...ids: string[]) => ids.map((id) => ({ id }));

describe('whether the list’s rows changed (ADR 242)', () => {
  it('[CMD-33] a row leaving, appearing, or changing place is a change', () => {
    expect(rowsMoved(rows('a', 'b', 'c'), rows('a', 'c'))).toBe(true); // left: a completion's 2 seconds, another device
    expect(rowsMoved(rows('a', 'c'), rows('a', 'b', 'c'))).toBe(true); // appeared: another device's new task
    expect(rowsMoved(rows('a', 'b', 'c'), rows('b', 'a', 'c'))).toBe(true); // changed place
  });
  it('[CMD-33] the same rows in the same order are none; nor is a first load (a new list, not a move)', () => {
    expect(rowsMoved(rows('a', 'b'), rows('a', 'b'))).toBe(false);
    expect(rowsMoved([], rows('a', 'b'))).toBe(false);
  });
  it('[CMD-33] a task drawn in another group (date groups draw one task in several) is a change', () => {
    expect(rowsMoved([{ id: 'a', groupValue: 'today' }], [{ id: 'a', groupValue: 'tomorrow' }])).toBe(true);
  });
});

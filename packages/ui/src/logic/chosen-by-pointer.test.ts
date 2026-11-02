import { describe, expect, it } from 'vitest';
import { chosenByPointer } from './chosen-by-pointer';

describe('chosenByPointer (R-346)', () => {
  it('[UI-55] the change the pointer made is its own, once; any other change, or a later one, is not', () => {
    const chosen = chosenByPointer();
    chosen.mark('a');
    expect([chosen.takes('a'), chosen.takes('a')]).toEqual([true, false]); // forgotten after the watch reads it
    chosen.mark('a');
    expect(chosen.takes('b')).toBe(false); // the keys moved it elsewhere first
    expect(chosen.takes('a')).toBe(false); // and the mark went with that change
    chosen.mark('a');
    expect([chosen.takes(null), chosen.takes('a')]).toEqual([false, false]); // a change to nothing forgets the mark too (review F1 of 2315145)
  });
});

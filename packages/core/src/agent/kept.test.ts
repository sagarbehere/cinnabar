// [AGENT-25] [AGENT-26] The one rule for what the agent keeps of its steps and answers: the rows past the limits once a
// new one joins them, newest first.
import { describe, expect, it } from 'vitest';
import { BYTES_KEPT, bytesOf, pastLimits, STEPS_KEPT } from './kept';

/** `count` rows newest first, ids r0, r1, …, each of `bytes`. */
const rows = (count: number, bytes = 1) => Array.from({ length: count }, (_, i) => ({ id: `r${i}`, bytes }));

describe('[AGENT-25] [AGENT-26] the kept rows past the limits', () => {
  it('[AGENT-25] [AGENT-26] counts the new one first: with 2,499 kept all stay, with 2,500 the oldest goes', () => {
    expect(pastLimits(rows(STEPS_KEPT - 1), 'x')).toEqual([]);
    expect(pastLimits(rows(STEPS_KEPT), 'x')).toEqual([`r${STEPS_KEPT - 1}`]);
  });

  it('[AGENT-25] [AGENT-26] counts bytes in UTF-8, the new one’s first: at the limit all stay, a byte past it the older go', () => {
    const adding = 'é'; // 2 bytes in UTF-8, 1 character
    expect(bytesOf(adding)).toBe(2);
    const full = [{ id: 'a', bytes: BYTES_KEPT - 2 - 10 }, ...rows(10)];
    expect(pastLimits(full, adding)).toEqual([]);
    expect(pastLimits([{ id: 'a', bytes: BYTES_KEPT - 2 - 10 }, ...rows(11)], adding)).toEqual(['r10']);
  });

  it('[AGENT-25] [AGENT-26] keeps the new one alone past 100 MB, and a row whose size can’t be read counts none', () => {
    expect(pastLimits(rows(3), 'x'.repeat(BYTES_KEPT + 1))).toEqual(['r0', 'r1', 'r2']);
    expect(pastLimits([{ id: 'a', bytes: null }], 'x')).toEqual([]);
  });
});

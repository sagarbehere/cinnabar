import { describe, expect, it } from 'vitest';
import { HOLD_RESET_MS, HOLD_STEPS_MS, repeatHold } from './repeat-hold';

const min = 60_000;

describe('the repeat rule (ADR 243 decision 2)', () => {
  it('[UI-113] the first is written; the same again within a minute is held, and counted in the next written', () => {
    const h = repeatHold<string>();
    expect(h.see('a', 'A', 0)).toEqual({ write: true, held: null });
    expect(h.see('a', 'A', 10_000).write).toBe(false);
    expect(h.see('a', 'A', 20_000).write).toBe(false);
    expect(h.see('a', 'A', min)).toEqual({ write: true, held: { count: 2, since: 10_000 } });
  });

  it('[UI-113] the hold grows from a minute to ten minutes to an hour while it keeps coming, and starts again after an hour without it', () => {
    const h = repeatHold<string>();
    const writtenAt: number[] = [];
    let t = 0;
    for (let i = 0; i < 200; i++, t += min) if (h.see('a', 'A', t).write) writtenAt.push(t); // once a minute, all night
    expect(writtenAt.slice(0, 4)).toEqual([0, HOLD_STEPS_MS[0], HOLD_STEPS_MS[0] + HOLD_STEPS_MS[1], 71 * min]);
    expect(writtenAt[4]! - writtenAt[3]!).toBe(HOLD_STEPS_MS[2]); // an hour at most
    t += HOLD_RESET_MS;
    const back = h.see('a', 'A', t);
    expect(back.write && back.held !== null).toBe(true); // the count since its last line, no hide having written it
    expect(h.see('a', 'A', t + 1).write).toBe(false); // a minute's hold again
    expect(h.see('a', 'A', t + min).write).toBe(true);
  });

  it('[UI-113] a burst, then hours without it and no hide (a Mac’s page shown for days): its next line carries the count', () => {
    const h = repeatHold<string>();
    h.see('a', 'A', 0);
    h.see('a', 'A', 1_000);
    h.see('a', 'A', 2_000);
    expect(h.see('a', 'A', 3 * HOLD_RESET_MS)).toEqual({ write: true, held: { count: 2, since: 1_000 } });
  });

  it('[UI-113] a burst, then silence, then a hide: the hide writes the count still held, once', () => {
    const h = repeatHold<string>();
    h.see('a', 'A', 0);
    for (let i = 1; i <= 5; i++) h.see('a', 'A2', i * 1_000);
    expect(h.flush()).toEqual([{ key: 'a', line: 'A2', held: { count: 5, since: 1_000 } }]);
    expect(h.flush()).toEqual([]); // written: nothing held now
  });

  it('[UI-113] keys are independent; a count whose write failed is held again, with any that came meanwhile', () => {
    const h = repeatHold<string>();
    h.see('a', 'A', 0);
    h.see('b', 'B', 0);
    h.see('a', 'A', 1_000);
    expect(h.see('b', 'B', 2_000).write).toBe(false);
    const flushed = h.flush();
    expect(flushed.map((f) => [f.key, f.held.count])).toEqual([
      ['a', 1],
      ['b', 1],
    ]);
    h.see('a', 'A', 3_000);
    h.giveBack(flushed[0]!);
    expect(h.flush()).toEqual([{ key: 'a', line: 'A', held: { count: 2, since: 1_000 } }]);
  });
});

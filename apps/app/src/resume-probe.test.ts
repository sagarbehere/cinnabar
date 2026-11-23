import { describe, expect, it } from 'vitest';
import { resumeProbe, type ResumeProbeDeps } from './resume-probe';

/** A probe whose clock, ticks and answer the test moves by hand. */
function harness(events: string[] = []) {
  let now = 1_000;
  let answer: (ranAt: number) => void = () => undefined;
  let refuse: (e: unknown) => void = () => undefined;
  let ticking: (() => void) | null = null;
  const lines: string[] = [];
  const failures: unknown[] = [];
  const pings: number[] = [];
  const d: ResumeProbeDeps = {
    ping: () => {
      pings.push(now);
      return new Promise((resolve, reject) => ((answer = resolve), (refuse = reject)));
    },
    now: () => now,
    every: (_ms, tick) => {
      ticking = tick;
      return () => void (ticking = null);
    },
    eventsSince: (at) => (at <= now ? events.map((name) => ({ name })) : []),
    log: async (detail) => void lines.push(detail),
    report: (e) => void failures.push(e),
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return {
    shown: resumeProbe(d),
    advance: (ms: number, tick = true) => {
      now += ms;
      if (tick) ticking?.();
    },
    fail: async (e: unknown) => {
      refuse(e);
      await settle();
    },
    answer: async (ranAfterMs: number) => {
      answer(1_000 + ranAfterMs);
      await settle();
    },
    lines,
    failures,
    pings,
    ticking: () => ticking !== null,
  };
}

describe('[UI-113] the page shown again: a probe of the database', () => {
  it('[UI-113] an answer that took a second or more is written: when the worker ran it, the page’s longest pause, and Evolu’s events', async () => {
    const h = harness(['transportOpen', 'requestApplySyncMessage', 'requestApplySyncMessage']);
    h.shown();
    for (let i = 0; i < 50; i++) h.advance(100); // the page ticking on time: 5 s
    h.advance(100);
    await h.answer(4_900);
    expect(h.lines).toEqual([
      '5.1 s (run after 4.9 s; the page paused 0.0 s at most); Evolu meanwhile: transportOpen, requestApplySyncMessage ×2',
    ]);
    expect(h.ticking()).toBe(false); // the ticks stop with the answer
  });

  it('[UI-113] a page frozen meanwhile shows as its pause, the gap between ticks beyond one tick', async () => {
    const h = harness();
    h.shown();
    h.advance(100);
    h.advance(3_100); // no tick for 3 s: the page frozen
    h.advance(100);
    await h.answer(3_200);
    expect(h.lines[0]).toContain('the page paused 3.0 s at most');
  });

  it('[UI-113] a quick answer writes nothing; a second shown while one runs makes no second probe; a failure is reported', async () => {
    const h = harness();
    h.shown();
    h.shown();
    expect(h.pings).toHaveLength(1);
    h.advance(300);
    await h.answer(200);
    expect(h.lines).toEqual([]);
    h.shown(); // the first done: a new one runs
    expect(h.pings).toHaveLength(2);
    const broken = new Error('the database closed');
    await h.fail(broken);
    expect([h.failures, h.ticking()]).toEqual([[broken], false]);
    h.shown(); // and after a failure, a new one runs too
    expect(h.pings).toHaveLength(3);
  });
});

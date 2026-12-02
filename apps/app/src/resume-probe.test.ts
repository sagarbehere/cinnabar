// [UI-113] ADR 224 decision 1: the trace of the first seconds after the page is shown again, on a fake clock.
import { describe, expect, it } from 'vitest';
import { TRACE_HOPS, type TraceHop, type WakeStep } from '@cinnabar/core';
import type { Stages } from '@cinnabar/storage/adapter';
import { TRACE_MAX_MS } from '@cinnabar/ui/logic';
import { deviceTraceFor, resumeTrace } from './resume-probe';
import { markedLines } from './state/testing';

/** A trace on a clock the test moves: each hop answers after the delay its function gives, the other side halfway. */
function traceOn(
  delay: (hop: TraceHop, at: number) => number | null,
  o: {
    events?: { at: number; name: string }[];
    deviceMs?: number | null;
    stages?: Stages;
    detailed?: boolean;
    hiddenAgainAt?: number;
    /** The showing's `hiddenMs` from the page's life: 3 minutes, or null for a page loaded hidden shown the first time. */
    hiddenMs?: number | null;
    /** The showing's one probe fails, as a database that can't be reached does. */
    probeFails?: boolean;
  } = {},
) {
  let now = 1_000_000;
  let tick: (() => void) | null = null;
  const due: { at: number; answer: () => void }[] = [];
  const logged: { step: WakeStep; detail: string }[] = [];
  const reported: unknown[] = [];
  const lined: unknown[] = [];
  let collectedFrom: number | null = null;
  const hops = Object.fromEntries(
    TRACE_HOPS.map((hop) => [
      hop,
      () =>
        new Promise<number | undefined>((resolve) => {
          const ms = delay(hop, now - 1_000_000);
          if (ms !== null) due.push({ at: now + ms, answer: () => resolve(now - ms / 2) });
        }),
    ]),
  ) as Record<TraceHop, () => Promise<number | undefined>>;
  let pings = 0;
  const trace = resumeTrace({
    now: () => now,
    mono: () => now - 1_000_000,
    every: (_ms, t) => {
      tick = t;
      return () => void (tick = null);
    },
    hops: { ...hops, database: () => (pings++, hops.database()) },
    eventsSince: (at) => (o.events ?? []).filter((e) => e.at >= at),
    collect: async () => ({
      between: (from) => {
        collectedFrom = from;
        return o.stages ?? { requests: [], deliveries: [], gaps: [], locks: [] };
      },
      missing: [],
    }),
    life: { since: () => [{ at: 1_000_000 - 5, name: 'visible' }] },
    detailed: () => o.detailed ?? true, // the whole trace, as before ADR 232; off tested on its own
    wait: (ms) => new Promise<void>((resolve) => void due.push({ at: now + ms, answer: () => resolve() })),
    device: () =>
      new Promise<string>((resolve) =>
        o.deviceMs === null
          ? undefined
          : due.push({
              at: now + (o.deviceMs ?? 0),
              answer: () => resolve('Low Power Mode off, thermal state nominal, protected data available'),
            }),
      ),
    log: async (lines) => void logged.push(...lines.map(({ step, detail }) => ({ step, detail: detail ?? '' }))),
    failed: (e) => void reported.push(e),
    lined: (e) => void lined.push(e),
    logFailed: (e) => void reported.push(e),
  });
  /** Moves the clock in steps of a quarter of the page's tick (an answer due now measures under the slow mark), answering what is due and letting the trace see it. */
  async function run(ms: number) {
    for (let t = 0; t < ms; t += 25) {
      now += 25;
      for (const d of due.filter((x) => x.at <= now)) {
        due.splice(due.indexOf(d), 1);
        d.answer();
      }
      await Promise.resolve();
      await Promise.resolve();
      tick?.();
      for (let i = 0; i < 20; i++) await Promise.resolve();
    }
  }
  /** Shown again: the showing's one probe, sent through the database's hop as storage's ping would be. */
  const shown = () =>
    trace({
      // the showing's hide after it, as page-life tells it: from the moment the test hides it
      hiddenAgainAt: () => (o.hiddenAgainAt !== undefined && now >= o.hiddenAgainAt ? o.hiddenAgainAt : null),
      shownAt: now,
      hiddenMs: o.hiddenMs === undefined ? 180_000 : o.hiddenMs,
      probe: () => ({
        sentAt: now,
        answer: o.probeFails ? Promise.reject(new Error('gone')) : (hops.database() as Promise<number>),
      }),
    });
  return {
    shown,
    pings: () => pings,
    run,
    logged,
    reported,
    lined,
    running: () => tick !== null,
    from: () => collectedFrom,
  };
}

describe('the trace as the page is shown again (ADR 224 decision 1)', () => {
  it('[UI-113] ADR 243 decision 3: the showing’s probe failing writes one line: the stuck check’s after a hide it measures, else the trace’s error', async () => {
    for (const [hiddenMs, stuckLine] of [
      [180_000, true],
      [10_000, false],
    ] as const) {
      const t = traceOn(() => 1, { hiddenMs, probeFails: true });
      t.shown();
      await t.run(100);
      expect([t.lined.length, t.reported.length], `hidden ${hiddenMs} ms`).toEqual(stuckLine ? [1, 0] : [0, 1]);
    }
  });

  it('[UI-113] a showing soon after a trace’s sampling ended is traced, while that one still waits on the device and its write', async () => {
    const t = traceOn((hop, at) => (hop === 'database' && at < 1_000 ? 1_000 - at : 1), { deviceMs: null }); // the shell never says
    t.shown();
    await t.run(4_000);
    expect(t.running()).toBe(false); // the first's sampling is over; its write waits on the device
    t.shown(); // shown again after a quick lock
    await t.run(25);
    expect(t.running()).toBe(true);
  });

  it('[UI-113] the database’s first sample is the showing’s one probe, which the stuck check reads too: no ping of the trace’s own at the showing', async () => {
    const t = traceOn(() => 1);
    t.shown();
    await t.run(100);
    expect(t.pings()).toBe(0);
    await t.run(400);
    expect(t.pings()).toBeGreaterThan(0); // the next samples are its own
  });

  it('[UI-113] ADR 232 decision 7: the probe and the trace, Detailed timing on and off, write no user text: they read none, only times, the shell’s device state and Evolu’s event names', async () => {
    const lines: string[] = [];
    for (const detailed of [true, false]) {
      const t = traceOn((hop, at) => (hop === 'database' && at < 4_000 ? 4_000 - at : 1), {
        detailed,
        events: [{ at: 1_000_000 + 3_000, name: 'transportReplaced' }],
      });
      t.shown();
      await t.run(10_000);
      lines.push(...t.logged.map((l) => `${l.step}: ${l.detail}`));
    }
    expect(lines.length).toBeGreaterThan(5);
    expect(markedLines(lines.join('\n'))).toEqual([]);
  });

  it('[UI-113] a database slow for 4 s at first: the shown line, then each hop’s samples, Evolu’s events and the page’s life', async () => {
    const t = traceOn((hop, at) => (hop === 'database' && at < 4_000 ? 4_000 - at : 1), {
      events: [{ at: 1_000_000 + 3_000, name: 'transportReplaced' }],
    });
    t.shown();
    await t.run(10_000);
    expect(t.running()).toBe(false); // every hop fast for 2 s: done
    const lines = t.logged.map((l) => `${l.step}: ${l.detail}`);
    expect(lines[0]).toMatch(/^shown: 4\.0\u00a0s \(run after 2\.0\u00a0s; .*Evolu meanwhile: transportReplaced$/);
    expect(lines[1]).toMatch(
      /^trace: Traced \d+\.\d\u00a0s after the page was shown again, hidden 180\.0\u00a0s; .*protected data available$/,
    );
    expect(lines.find((l) => l.startsWith('trace: The database'))).toMatch(
      /worst 4000\u00a0ms, fast from \+4\.\d\u00a0s; slow: \+0\.0 4000\u00a0ms \(had it after 2000\u00a0ms\)/,
    );
    expect(lines.find((l) => l.startsWith('trace: Fast throughout'))).toMatch(/the page’s timer, the page’s port$/); // ADR 232 decision 5
    expect(lines).toContain('trace: Evolu: +3.0 transportReplaced');
    expect(lines).toContain('trace: The page: +0.0 visible');
  });

  it('[UI-113] every hop fast writes nothing, and stops after 2 s', async () => {
    const t = traceOn(() => 1);
    t.shown();
    await t.run(5_000);
    expect([t.running(), t.logged]).toEqual([false, []]);
  });

  it('[UI-113] a hop never answered stops the trace at 30 s, named as no answer, its late answer ignored; a second showing meanwhile adds nothing', async () => {
    // answered only after the trace has ended, while the shell is still saying the device's state
    const t = traceOn((hop) => (hop === 'pagePort' ? TRACE_MAX_MS + 500 : 1), { deviceMs: TRACE_MAX_MS + 1_000 });
    t.shown();
    t.shown();
    await t.run(TRACE_MAX_MS + 3_000);
    expect(t.running()).toBe(false);
    const port = t.logged.find((l) => l.detail.startsWith('The page’s port'));
    expect(port?.detail).toMatch(
      /^The page’s port: 1 samples, worst no answer, still slow at the end; slow: \+0\.0 no answer$/,
    );
    expect(t.logged.filter((l) => l.detail.startsWith('Traced'))).toHaveLength(1);
  });

  it('[UI-113] a shell that never says the device’s state: the trace is written without it, and the next showing traced', async () => {
    const slowAt = (at: number) => at < 2_000 || (at >= 10_000 && at < 12_000); // each showing's first seconds
    const t = traceOn((hop, at) => (hop === 'database' && slowAt(at) ? 2_000 : 1), { deviceMs: null });
    t.shown();
    await t.run(10_000);
    const head = t.logged.find((l) => l.detail.startsWith('Traced'));
    expect(head?.detail).toMatch(/against the monotonic one$/); // no device clause
    t.shown(); // `running` went back: a new trace starts
    await t.run(10_000);
    expect(t.logged.filter((l) => l.detail.startsWith('Traced'))).toHaveLength(2); // the second showing traced too
  });

  it('[UI-113] ADR 224’s amendment: the trace ends with every stage’s lines since the page was hidden', async () => {
    const hiddenAt = 1_000_000 - 180_000;
    const t = traceOn((hop, at) => (hop === 'database' && at < 2_000 ? 2_000 : 1), {
      stages: {
        requests: [],
        deliveries: [{ message: 'Query', to: 'coordinator', postedAt: 1_000_000, receivedAt: 1_000_000 + 2_000 }],
        gaps: [],
        locks: [],
      },
    });
    t.shown();
    await t.run(10_000);
    expect(t.from()).toBe(hiddenAt);
    expect(t.logged.slice(-4).map((l) => l.detail)).toEqual([
      expect.stringMatching(/^The database’s requests: 0 from hidden to \+\d+\.\d\u00a0s; none slow$/),
      'Evolu’s messages delivered late: +0.0 Query to the coordinator 2000\u00a0ms',
      'Threads not running: none',
      'Locks granted late: none',
    ]);
  });

  it('[UI-113] a page loaded hidden for a wake, shown the first time: its hide’s length is unknown, as the page’s life says, and the stages are from the showing', async () => {
    const t = traceOn((hop, at) => (hop === 'database' && at < 2_000 ? 2_000 : 1), { hiddenMs: null });
    t.shown();
    await t.run(10_000);
    expect(t.from()).toBe(1_000_000);
    expect(t.logged.find((l) => l.detail.startsWith('Traced'))?.detail).toMatch(/hidden for an unknown time/);
    expect(t.logged.at(-4)?.detail).toMatch(/ from shown to /);
  });

  it('[UI-113] ADR 224’s amendment: a hop of half a second, short of “Working…”, is traced', async () => {
    const t = traceOn((hop, at) => (hop === 'pageTimer' && at < 1_000 ? 500 : 1));
    t.shown();
    await t.run(10_000);
    expect(t.logged.find((l) => l.detail.startsWith('The page’s timer'))?.detail).toMatch(/worst 500\u00a0ms/);
  });

  it('[UI-113] ADR 232 decision 4: with Detailed timing off, the database alone is probed, and its line written only from a second, with no trace', async () => {
    const asked: TraceHop[] = [];
    const quick = traceOn((hop, at) => (asked.push(hop), hop === 'database' && at < 500 ? 600 : 1), {
      detailed: false,
    });
    quick.shown();
    await quick.run(10_000);
    expect([quick.logged, [...new Set(asked)]]).toEqual([[], ['database']]); // 0.6 s: not written
    const slow = traceOn((hop, at) => (hop === 'database' && at < 500 ? 4_000 : 1), { detailed: false });
    slow.shown();
    await slow.run(10_000);
    expect([slow.reported, slow.logged.map((l) => l.step)]).toEqual([[], ['shown']]);
    expect(slow.logged[0]!.detail).not.toMatch(/Evolu/);
  });

  it('[UI-113] ADR 232 decision 5: the page hidden again ends the trace there, saying so; what wasn’t answered by then isn’t a stall', async () => {
    const t = traceOn(
      (hop, at) => (hop === 'database' && at < 300 ? 600 : hop === 'pagePort' && at >= 300 ? null : 1),
      {
        hiddenAgainAt: 1_000_000 + 1_000,
      },
    );
    t.shown();
    await t.run(10_000);
    const lines = t.logged.map((l) => l.detail);
    expect(lines).toContain('Hidden again at +1.0\u00a0s: the trace ended');
    expect(lines.join('\n')).not.toMatch(/worst no answer/); // cut short by the hide, not a stall
    expect(lines.find((l) => l.startsWith('The page’s port'))).toMatch(/no answer in 700\u00a0ms, then hidden/);
  });

  it('[UI-113] ADR 232 decision 4: with Detailed timing off, a database stuck before the page is hidden again says so; an answer after the hide is no sample', async () => {
    const t = traceOn((hop) => (hop === 'database' ? 60_000 : 1), {
      detailed: false,
      hiddenAgainAt: 1_000_000 + 5_000,
    });
    t.shown();
    await t.run(70_000);
    expect(t.logged).toEqual([{ step: 'unanswered', detail: '5.0' }]);
  });
});

describe('a slow job’s trace on each host (ADR 242’s amendment, decision 5)', () => {
  it('[UI-113] the iOS build collects the stages; the Mac, whose build records none, gets Evolu’s events and the switch alone', () => {
    const ios = deviceTraceFor({ wakes: true });
    const mac = deviceTraceFor({ wakes: false });
    expect([typeof ios.collect, typeof ios.eventsSince]).toEqual(['function', 'function']);
    expect([mac.collect, typeof mac.eventsSince, typeof mac.detailed]).toEqual([undefined, 'function', 'function']);
  });
});

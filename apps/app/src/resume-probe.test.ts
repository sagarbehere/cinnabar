// [UI-113] ADR 224 decision 1: the trace of the first seconds after the page is shown again, on a fake clock.
import { describe, expect, it } from 'vitest';
import { TRACE_HOPS, type TraceHop, type TracedRequest, type WakeStep } from '@cinnabar/core';
import { resumeTrace, TRACE_MAX_MS } from './resume-probe';

/** A trace on a clock the test moves: each hop answers after the delay its function gives, the other side halfway. */
function traceOn(
  delay: (hop: TraceHop, at: number) => number | null,
  o: { events?: { at: number; name: string }[]; deviceMs?: number | null; requests?: TracedRequest[] } = {},
) {
  let now = 1_000_000;
  let tick: (() => void) | null = null;
  const due: { at: number; answer: () => void }[] = [];
  const logged: { step: WakeStep; detail: string }[] = [];
  const reported: unknown[] = [];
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
  const shown = resumeTrace({
    now: () => now,
    mono: () => now - 1_000_000,
    every: (_ms, t) => {
      tick = t;
      return () => void (tick = null);
    },
    hops,
    eventsSince: (at) => (o.events ?? []).filter((e) => e.at >= at),
    requestsSince: (at) => (o.requests ?? []).filter((r) => r.answeredAt === null || r.answeredAt >= at),
    life: { hiddenAt: () => 1_000_000 - 180_000, since: () => [{ at: 1_000_000 - 5, name: 'visible' }] },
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
    log: async (step, detail) => void logged.push({ step, detail }),
    report: (e) => void reported.push(e),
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
  return { shown, run, logged, reported, running: () => tick !== null };
}

describe('the trace as the page is shown again (ADR 224 decision 1)', () => {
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
    expect(lines.find((l) => l.startsWith('trace: A worker’s timer'))).toMatch(/fast throughout/);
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
    const t = traceOn((hop) => (hop === 'workerPort' ? TRACE_MAX_MS + 500 : 1), { deviceMs: TRACE_MAX_MS + 1_000 });
    t.shown();
    t.shown();
    await t.run(TRACE_MAX_MS + 3_000);
    expect(t.running()).toBe(false);
    const port = t.logged.find((l) => l.detail.startsWith('A worker’s port'));
    expect(port?.detail).toMatch(
      /^A worker’s port: 1 samples, worst no answer, still slow at the end; slow: \+0\.0 no answer$/,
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

  it('[UI-113] ADR 224’s amendment: the last line, the database’s requests answered since the page was hidden or not yet', async () => {
    const hiddenAt = 1_000_000 - 180_000;
    const request = (queuedAt: number, answeredAt: number | null): TracedRequest => ({
      kind: 'Write/Mutate',
      queuedAt,
      sentAt: queuedAt,
      answeredAt,
      ran: null,
    });
    const t = traceOn((hop, at) => (hop === 'database' && at < 2_000 ? 2_000 : 1), {
      requests: [request(hiddenAt - 9_000, hiddenAt - 8_000), request(hiddenAt - 10, 1_000_000 + 2_000)],
    });
    t.shown();
    await t.run(10_000);
    expect(t.logged.at(-1)?.detail).toMatch(
      /^The database’s requests: 1 from hidden to \+\d+\.\d\u00a0s; slow: \u2212180\.0 a write: waited 0\u00a0ms, ran 182010\u00a0ms$/,
    );
  });
});

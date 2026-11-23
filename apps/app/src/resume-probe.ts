// [UI-113] ADR 223's second amendment: on iOS, as the page is shown again, one probe of the database: how long a read
// waited before the database worker ran it (the worker's own clock), how long its answer took to come back, whether
// the page itself was paused meanwhile (a tick that came late), and what Evolu did meanwhile, written to the diagnostic
// log when the answer took a second or more. A read waiting after an unlock (5 s each, the owner's iPhone, 2026-11-23)
// may wait behind Evolu's sync work in its one queue, or on WebKit resuming the worker: the line tells which.
import { SHOWN_PROBE_MS, shownDetail } from '@cinnabar/core';
import { evoluEventsSince } from '@cinnabar/storage/evolu/web';
import { PAUSE_TICK_MS, timerNow } from '@cinnabar/ui/logic';
import { logRaw } from './errors';
import type { WakeShell } from './tauri-wakes';

export interface ResumeProbeDeps {
  /** The database worker's instant for a query that reads nothing (storage's `ping`). */
  ping: () => Promise<number>;
  /** Milliseconds since the epoch: the worker's clock is the same. */
  now: () => number;
  /** Calls `tick` every `ms` until stopped. */
  every: (ms: number, tick: () => void) => () => void;
  /** What Evolu did at or after an instant, oldest first (storage's `evoluEventsSince`). */
  eventsSince: (at: number) => readonly { name: string }[];
  /** Writes the line's detail to the diagnostic log (the shell's `shown` step). */
  log: (detail: string) => Promise<void>;
  /** A probe or a write that failed, logged as the diagnostic log's own failures are. */
  report: (error: unknown) => void;
}

/** What the page shown again runs: one probe at a time (a second shown while one runs adds nothing). */
export function resumeProbe(d: ResumeProbeDeps): () => void {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    const sentAt = d.now();
    let lastTick = sentAt;
    let pausedMs = 0;
    const tick = () => {
      const at = d.now();
      pausedMs = Math.max(pausedMs, at - lastTick - PAUSE_TICK_MS);
      lastTick = at;
    };
    const stop = d.every(PAUSE_TICK_MS, tick);
    d.ping()
      .then(async (ranAt) => {
        tick(); // a pause that ends with the answer counts too
        stop();
        const answeredMs = d.now() - sentAt;
        if (answeredMs < SHOWN_PROBE_MS) return;
        const events = d.eventsSince(sentAt).map((e) => e.name);
        await d.log(shownDetail({ answeredMs, ranMs: Math.max(0, ranAt - sentAt), pausedMs, events }));
      })
      .catch(d.report)
      .finally(() => {
        stop();
        running = false;
      });
  };
}

/** The window's interval, stopped by the function it hands back. */
const windowEvery = (ms: number, tick: () => void): (() => void) => {
  const id = setInterval(tick, ms);
  return () => clearInterval(id);
};

/** [UI-113] The device's probe: on iOS (where the diagnostic log is), the database opened's `ping`; elsewhere none. */
export function deviceResumeProbe(
  opened: { ping: () => Promise<number> },
  wakes: WakeShell | null,
): (() => void) | null {
  if (!wakes) return null;
  return resumeProbe({
    ping: opened.ping,
    now: timerNow,
    every: windowEvery,
    eventsSince: evoluEventsSince,
    log: (detail) => wakes.log('shown', detail),
    report: (e) => logRaw('the diagnostic log', e),
  });
}

// [UI-113] ADR 223's second amendment and ADR 224 decision 1: on iOS, the first seconds after the page is shown again,
// traced. Every hop is sampled on its own every 0.3 s (the database, the page's own timer and port), beside Evolu's
// events, the page's life and the device's state, until every hop has been fast for two seconds or thirty have passed.
// When any hop took `SHOWN_PROBE_MS` or more, the log gets the `shown` line (the first database sample, as the second
// amendment wrote it) and the trace's lines, so a slow unlock says which hop waited, when, and in what steps.
import {
  SHOWN_ALWAYS_MS,
  SHOWN_PROBE_MS,
  secondsDetail,
  shownDetail,
  stageLines,
  stuckChecked,
  TRACE_FAST_MS,
  TRACE_HOPS,
  traceLines,
  type TraceHop,
  type TraceSample,
  type LogDetail,
  type WakeStep,
} from '@cinnabar/core';
import type { CollectedTrace } from '@cinnabar/storage/adapter';
import { collectTrace, evoluEventsSince, isDetailedTiming, removeTraceDirectories } from '@cinnabar/storage/evolu/web';
import {
  PAUSE_TICK_MS,
  TRACE_COLLECT_MS,
  TRACE_DEVICE_WAIT_MS,
  TRACE_EVERY_MS,
  TRACE_MAX_MS,
  TRACE_SETTLED_MS,
  timerNow,
  windowEvery,
  windowWait,
} from '@cinnabar/ui/logic';
import { consoleOnly, reportError, reportLogFailure } from './errors';
import type { PageLife as AppPageLife } from './page-life';
import type { Probe, ProbedShowing } from './showing-probe';
import type { WakeShell } from './tauri-wakes';
import type { EvoluTrace } from './state/wakes';
import type { Host } from './host';

/** The page's life as the trace reads it: what changed (shown, hidden, focus, network), and when it was hidden after an instant. */
interface PageLife {
  /** When the page was first hidden after `at`, by `now`; null if it hasn't been. */
  hiddenAfter: (at: number) => number | null;
  since: (at: number) => readonly { at: number; name: string }[];
}

export interface ResumeTraceDeps {
  /** The wall clock in milliseconds (the database worker's is the same). */
  now: () => number;
  /** The monotonic clock: the wall clock's drift against it says a clock stepped. */
  mono: () => number;
  /** Calls `tick` every `ms` until stopped. */
  every: (ms: number, tick: () => void) => () => void;
  /** Resolves after `ms`: how long the trace waits for the shell's word on the device. */
  wait: (ms: number) => Promise<void>;
  /** Each hop, sent now: resolves when answered, with the instant the other side had it, when it says. */
  hops: Record<TraceHop, () => Promise<number | undefined>>;
  /** What Evolu did at or after an instant, oldest first (storage's `evoluEventsSince`). */
  eventsSince: (at: number) => readonly { at: number; name: string }[];
  /** ADR 224's amendment: every stage's measure, gathered from the page and Evolu's workers (storage's `collectTrace`). */
  collect: () => Promise<CollectedTrace>;
  /** ADR 232 decision 5: *Detailed timing*: on, every hop traced; off, the database's probe alone, written from a second. */
  detailed: () => boolean;
  life: PageLife;
  /** The device's state in words, from the shell. */
  device: () => Promise<string>;
  /** Writes lines one after another, none of another write between them. */
  log: (lines: readonly { step: WakeStep; detail: LogDetail }[]) => Promise<void>;
  /** A probe or the device's state that failed (an error, ADR 243 decision 3). */
  failed: (error: unknown) => void;
  /** The showing's probe that failed where the stuck check writes its own line for it: the console alone. */
  lined: (error: unknown) => void;
  /** The trace's lines that couldn't be written (the console alone). */
  logFailed: (error: unknown) => void;
}

/** Whether every hop has been answered within `TRACE_FAST_MS` for the last `TRACE_SETTLED_MS`, none still waiting. */
function settled(
  hops: readonly TraceHop[],
  samples: Record<TraceHop, TraceSample[]>,
  waiting: number,
  elapsed: number,
): boolean {
  if (waiting || elapsed < TRACE_SETTLED_MS) return false;
  return hops.every((hop) => {
    const recent = samples[hop].filter((s) => s.at >= elapsed - TRACE_SETTLED_MS);
    return recent.length > 0 && recent.every((s) => s.ms < TRACE_FAST_MS);
  });
}

type FirstDatabase = { answeredMs: number; ranMs: number; pausedMs: number; events: string[] };

/** Each of `hops` sent again once answered, its samples kept from `shownAt`; the database's first as the `shown` line's. */
function sampler(
  d: ResumeTraceDeps,
  hops: readonly TraceHop[],
  {
    shownAt,
    hiddenMs,
    pausedMs,
    probe,
  }: { shownAt: number; hiddenMs: number | null; pausedMs: () => number; probe: () => Probe },
) {
  // ADR 243 decision 3: the showing's probe, failed after a hide the stuck check measures, has that check's line: no second
  const failed = (e: unknown, shared: boolean) => (shared && stuckChecked(hiddenMs) ? d.lined(e) : d.failed(e));
  const samples = Object.fromEntries(TRACE_HOPS.map((hop) => [hop, []])) as unknown as Record<TraceHop, TraceSample[]>;
  const waiting = new Map<TraceHop, number>();
  let first: FirstDatabase | null = null;
  let closed = false;
  let probed = false;
  const send = (hop: TraceHop) => {
    // the database's first sample is the showing's one probe, which the stuck check reads too
    const given = hop === 'database' && !probed ? ((probed = true), probe()) : null;
    const sent = given?.sentAt ?? d.now();
    waiting.set(hop, sent);
    (given?.answer ?? d.hops[hop]()).then(
      (had) => {
        if (closed) return; // counted as never answered already
        if (d.life.hiddenAfter(shownAt) !== null) return; // answered after a hide: its time holds the page's sleep
        const ms = d.now() - sent;
        const ran = had === undefined ? undefined : Math.max(0, had - sent);
        waiting.delete(hop);
        samples[hop].push({ at: sent - shownAt, ms, ran });
        if (hop === 'database' && !first)
          first = {
            answeredMs: ms,
            ranMs: ran ?? 0,
            pausedMs: pausedMs(),
            events: d.eventsSince(sent).map((e) => e.name),
          };
      },
      (e: unknown) => {
        if (!closed) waiting.delete(hop);
        failed(e, given !== null);
      },
    );
  };
  return {
    samples,
    sendAll: () => hops.forEach((hop) => !waiting.has(hop) && send(hop)),
    waiting: () => waiting.size,
    /**
     * At the end: what is still unanswered counts as never answered; at a hide (`hiddenAt`), as waiting until then, cut
     * short (the page stopped, not the database); with the probe alone (`alone`), not counted.
     */
    close: (o: { hiddenAt: number | null; alone: boolean }) => {
      closed = true;
      for (const [hop, sent] of waiting) {
        if (o.hiddenAt !== null)
          samples[hop].push({ at: sent - shownAt, ms: Math.max(0, o.hiddenAt - sent), cut: true });
        else if (!o.alone) samples[hop].push({ at: sent - shownAt, ms: Infinity });
      }
    },
    first: () => first,
  };
}

/**
 * The trace written, when any hop took `SHOWN_PROBE_MS` or more: the `shown` line, then `traceLines`' lines. ADR 232
 * decision 4: with *Detailed timing* off, the `shown` line alone, when the database took `SHOWN_ALWAYS_MS` or more.
 */
async function writeTrace(
  d: ResumeTraceDeps,
  t: {
    shownAt: number;
    end: number;
    /** How long the page was hidden before this showing (null: unknown, a page loaded hidden shown the first time). */
    hiddenMs: number | null;
    hiddenAgain: number | null;
    driftMs: number;
    device: string | null;
    detailed: boolean;
  },
  s: ReturnType<typeof sampler>,
): Promise<void> {
  const first = s.first();
  if (!t.detailed) {
    const slow = s.samples.database.some((x) => x.ms >= SHOWN_ALWAYS_MS);
    const cut = s.samples.database.find((x) => x.cut && x.ms >= SHOWN_ALWAYS_MS);
    if (slow && first) await d.log([{ step: 'shown', detail: shownDetail({ ...first, evolu: false }) }]);
    else if (cut) await d.log([{ step: 'unanswered', detail: secondsDetail(cut.ms) }]); // stuck, then the phone locked
    return;
  }
  if (!TRACE_HOPS.some((hop) => s.samples[hop].some((x) => x.ms >= SHOWN_PROBE_MS))) return;
  const shown = first ? [{ step: 'shown' as const, detail: shownDetail({ ...first, evolu: true }) }] : [];
  const relative = (list: readonly { at: number; name: string }[]) =>
    list.filter((e) => e.at <= t.end).map((e) => ({ at: e.at - t.shownAt, name: e.name }));
  const lines = traceLines({
    hiddenMs: t.hiddenMs,
    tracedMs: t.end - t.shownAt,
    driftMs: t.driftMs,
    device: t.device,
    life: relative(d.life.since(t.shownAt - TRACE_EVERY_MS)), // the showing's own change comes just before it
    events: relative(d.eventsSince(t.shownAt)),
    hops: s.samples,
    hiddenAgainMs: t.hiddenAgain === null ? null : t.hiddenAgain - t.shownAt,
  });
  // ADR 224's amendment: every stage since the page was hidden, gathered from the page and Evolu's workers
  const c = await d.collect();
  const since = t.hiddenMs === null ? 'shown' : 'hidden';
  lines.push(
    ...stageLines(c.between(t.shownAt - (t.hiddenMs ?? 0), t.end), {
      origin: t.shownAt,
      end: t.end,
      since,
      missing: c.missing,
    }),
  );
  await d.log([...shown, ...lines.map((detail) => ({ step: 'trace' as const, detail }))]);
}

/** What the page shown again runs: one trace sampling at a time (a second showing while one samples adds nothing). */
export function resumeTrace(
  d: ResumeTraceDeps,
): (showing: Pick<ProbedShowing, 'shownAt' | 'probe' | 'hiddenMs'>) => void {
  let running = false;
  return (showing) => {
    if (running) return;
    running = true;
    const { shownAt, hiddenMs } = showing;
    const offsetAtShown = shownAt - d.mono();
    // the device's state, or none after a while: the trace is written whatever the shell does
    const device = Promise.race([
      d.device().catch((e: unknown) => (d.failed(e), null)),
      d.wait(TRACE_DEVICE_WAIT_MS).then(() => null),
    ]);
    const detailed = d.detailed(); // as the page is shown: the whole trace, or the database's probe alone
    const hops = detailed ? TRACE_HOPS : (['database'] as const);
    let [lastTick, lastSample, pausedMs] = [shownAt, shownAt, 0];
    const s = sampler(d, hops, { shownAt, hiddenMs, pausedMs: () => pausedMs, probe: showing.probe });
    s.sendAll(); // the first at once: the moment shown is the one that matters
    const stop = d.every(PAUSE_TICK_MS, () => {
      const at = d.now();
      pausedMs = Math.max(pausedMs, at - lastTick - PAUSE_TICK_MS);
      lastTick = at;
      if (at - lastSample >= TRACE_EVERY_MS) {
        lastSample = at;
        s.sendAll();
      }
      // hidden again, the trace ends there: what came after is the page asleep, not a stall
      const hiddenAgain = d.life.hiddenAfter(shownAt);
      const done = !detailed && s.first() !== null; // the probe alone: its first answer is all it waits for
      if (
        hiddenAgain === null &&
        !done &&
        at - shownAt < TRACE_MAX_MS &&
        !settled(hops, s.samples, s.waiting(), at - shownAt)
      )
        return;
      stop();
      running = false; // the sampling is over: a showing from now is traced, while this one's device and write finish
      s.close({ hiddenAt: hiddenAgain, alone: !detailed }); // the probe alone ends at its first answer: a second in flight is no stall
      const end = hiddenAgain ?? at;
      const t = { shownAt, end, hiddenMs, hiddenAgain, driftMs: at - d.mono() - offsetAtShown, detailed };
      void device.then((dev) => writeTrace(d, { ...t, device: dev }, s)).catch(d.logFailed);
    });
  };
}

/**
 * [UI-113] The page's life, kept from the start: each time it was hidden and shown, as its one owner (`page-life.ts`)
 * tells them, and its focus and the network's state, each with its time.
 */
function pageLife(win: Window, life: Pick<AppPageLife, 'onShown' | 'onHidden'>, now: () => number): PageLife {
  const changes: { at: number; name: string }[] = [];
  const note = (name: string) => {
    changes.push({ at: now(), name });
    if (changes.length > 100) changes.shift();
  };
  life.onHidden(() => note('hidden'));
  life.onShown(() => note('shown'));
  for (const name of ['focus', 'blur', 'online', 'offline'] as const) win.addEventListener(name, () => note(name));
  return {
    hiddenAfter: (at) => changes.find((c) => c.name === 'hidden' && c.at > at)?.at ?? null,
    since: (at) => changes.filter((c) => c.at >= at),
  };
}

/** The page's own hops: a `setTimeout(0)`, and a message through a port to itself. */
function pageHops(): Pick<ResumeTraceDeps['hops'], 'pageTimer' | 'pagePort'> {
  const channel = new MessageChannel();
  const waiting: (() => void)[] = [];
  channel.port2.onmessage = () => waiting.shift()?.();
  return {
    pageTimer: () => windowWait(0).then(() => undefined),
    pagePort: () =>
      new Promise<undefined>((resolve) => {
        waiting.push(() => resolve(undefined));
        channel.port1.postMessage(null);
      }),
  };
}

/** [UI-113] What Evolu did and every stage's measure on this device, as the trace and a slow job's line read them. */
const deviceTrace: EvoluTrace & Required<Pick<EvoluTrace, 'collect'>> = {
  eventsSince: evoluEventsSince,
  collect: () => collectTrace(TRACE_COLLECT_MS),
  detailed: isDetailedTiming,
};

/**
 * [UI-113] A slow job's trace on this host: the stages' measure only where the build records it, the iOS build (whose
 * shell offers the wakes); the Mac's log gets Evolu's events alone (ADR 242's amendment decision 5).
 */
export const deviceTraceFor = (host: Pick<Host, 'wakes'>): EvoluTrace =>
  host.wakes ? deviceTrace : { eventsSince: deviceTrace.eventsSince, detailed: deviceTrace.detailed };

/** [UI-113] The device's trace: on iOS (with its device state, the wakes' shell's), over the database opened; elsewhere none. */
export function deviceResumeProbe(
  opened: { ping: () => Promise<number> },
  wakes: WakeShell | null,
  life: Pick<AppPageLife, 'onShown' | 'onHidden'>,
): ((showing: ProbedShowing) => void) | null {
  if (!wakes) return null;
  removeTraceDirectories().catch((e: unknown) => reportError('removing the trace folders', e)); // ADR 232 decision 6: the test workers' folders, on a phone that ran them
  return resumeTrace({
    now: timerNow,
    mono: () => performance.now(),
    every: windowEvery,
    wait: windowWait,
    hops: { database: opened.ping, ...pageHops() },
    ...deviceTrace,
    life: pageLife(window, life, timerNow),
    device: wakes.deviceState,
    log: (lines) => wakes.logTogether(lines),
    failed: (e) => reportError('the trace', e),
    lined: (e) => consoleOnly('the trace’s probe', e),
    logFailed: reportLogFailure,
  });
}

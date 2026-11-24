// [UI-113] ADR 223's second amendment and ADR 224 decision 1: on iOS, the first seconds after the page is shown again,
// traced. Every hop is sampled on its own every 0.3 s (the database, a worker's message, a port to it, its
// timer, the page's own timer and port), beside Evolu's events, the page's life and the device's state, until every hop
// has been fast for two seconds or thirty have passed. When any hop took `SHOWN_PROBE_MS` or more, the log gets the `shown` line
// (the first database sample, as the second amendment wrote it) and the trace's lines, so a slow unlock says which hop
// waited, when, and in what steps.
import {
  SHOWN_PROBE_MS,
  shownDetail,
  stageLines,
  TRACE_FAST_MS,
  TRACE_HOPS,
  traceLines,
  type TraceHop,
  type TracedStages,
  type TraceSample,
  type WakeStep,
} from '@cinnabar/core';
import { collectTrace, evoluEventsSince } from '@cinnabar/storage/evolu/web';
import { PAUSE_TICK_MS, TRACE_COLLECT_MS, timerNow, windowEvery } from '@cinnabar/ui/logic';
import { logRaw } from './errors';
import type { PageLife as AppPageLife } from './page-life';
import type { WakeShell } from './tauri-wakes';

/** How often each hop is sampled; how long all must be fast to stop; the longest a trace runs (ADR 224 decision 1). */
const TRACE_EVERY_MS = 300; // three of the page's 100 ms ticks
const TRACE_SETTLED_MS = 2_000;
/** How long the trace waits for the shell's word on the device before writing without it. */
const DEVICE_WAIT_MS = 3_000;
export const TRACE_MAX_MS = 30_000;

/** The page's life as the trace reads it: when it was last hidden, and what changed (shown, hidden, focus, network). */
interface PageLife {
  hiddenAt: () => number | null;
  since: (at: number) => readonly { at: number; name: string }[];
}

/** ADR 224's amendment: what the measure gathered, and which workers' entries didn't come in time. */
export interface CollectedStages {
  between: (from: number, to: number) => TracedStages;
  missing: readonly string[];
}

export interface ResumeTraceDeps {
  /** The wall clock in milliseconds (the database worker's and the echo worker's are the same). */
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
  collect: () => Promise<CollectedStages>;
  /** ADR 224's amendment: a trace starts: the worker made for each trace is made anew. */
  renew: () => void;
  life: PageLife;
  /** The device's state in words, from the shell. */
  device: () => Promise<string>;
  /** Writes lines one after another, none of another write between them. */
  log: (lines: readonly { step: WakeStep; detail: string }[]) => Promise<void>;
  /** A probe or a write that failed, logged as the diagnostic log's own failures are. */
  report: (error: unknown) => void;
}

/** Whether every hop has been answered within `TRACE_FAST_MS` for the last `TRACE_SETTLED_MS`, none still waiting. */
function settled(samples: Record<TraceHop, TraceSample[]>, waiting: number, elapsed: number): boolean {
  if (waiting || elapsed < TRACE_SETTLED_MS) return false;
  return TRACE_HOPS.every((hop) => {
    const recent = samples[hop].filter((s) => s.at >= elapsed - TRACE_SETTLED_MS);
    return recent.length > 0 && recent.every((s) => s.ms < TRACE_FAST_MS);
  });
}

type FirstDatabase = { answeredMs: number; ranMs: number; pausedMs: number; events: string[] };

/** Each hop sent again once answered, its samples kept from `shownAt`; the database's first as the `shown` line's. */
function sampler(d: ResumeTraceDeps, shownAt: number, pausedMs: () => number) {
  const samples = Object.fromEntries(TRACE_HOPS.map((hop) => [hop, []])) as unknown as Record<TraceHop, TraceSample[]>;
  const waiting = new Map<TraceHop, number>();
  let first: FirstDatabase | null = null;
  let closed = false;
  const send = (hop: TraceHop) => {
    const sent = d.now();
    waiting.set(hop, sent);
    d.hops[hop]().then(
      (had) => {
        if (closed) return; // counted as never answered already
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
        d.report(e);
      },
    );
  };
  return {
    samples,
    sendAll: () => TRACE_HOPS.forEach((hop) => !waiting.has(hop) && send(hop)),
    waiting: () => waiting.size,
    /** At the end: what is still unanswered counts as never answered. */
    close: () => {
      closed = true;
      for (const [hop, sent] of waiting) samples[hop].push({ at: sent - shownAt, ms: Infinity });
    },
    first: () => first,
  };
}

/** The trace written, when any hop took `SHOWN_PROBE_MS` or more: the `shown` line, then `traceLines`' lines. */
async function writeTrace(
  d: ResumeTraceDeps,
  t: { shownAt: number; end: number; hiddenAt: number | null; driftMs: number; device: string | null },
  s: ReturnType<typeof sampler>,
): Promise<void> {
  if (!TRACE_HOPS.some((hop) => s.samples[hop].some((x) => x.ms >= SHOWN_PROBE_MS))) return;
  const first = s.first();
  const shown = first ? [{ step: 'shown' as const, detail: shownDetail(first) }] : [];
  const relative = (list: readonly { at: number; name: string }[]) =>
    list.filter((e) => e.at <= t.end).map((e) => ({ at: e.at - t.shownAt, name: e.name }));
  const lines = traceLines({
    hiddenMs: t.hiddenAt === null ? null : Math.max(0, t.shownAt - t.hiddenAt),
    tracedMs: t.end - t.shownAt,
    driftMs: t.driftMs,
    device: t.device,
    life: relative(d.life.since(t.shownAt - TRACE_EVERY_MS)), // the showing's own change comes just before it
    events: relative(d.eventsSince(t.shownAt)),
    hops: s.samples,
  });
  // ADR 224's amendment: every stage since the page was hidden, gathered from the page and Evolu's workers
  const c = await d.collect();
  const since = t.hiddenAt === null ? 'shown' : 'hidden';
  lines.push(
    ...stageLines(c.between(t.hiddenAt ?? t.shownAt, t.end), {
      origin: t.shownAt,
      end: t.end,
      since,
      missing: c.missing,
    }),
  );
  await d.log([...shown, ...lines.map((detail) => ({ step: 'trace' as const, detail }))]);
}

/** What the page shown again runs: one trace at a time (a second showing while one runs adds nothing). */
export function resumeTrace(d: ResumeTraceDeps): () => void {
  let running = false;
  return () => {
    if (running) return;
    running = true;
    d.renew();
    const shownAt = d.now();
    const offsetAtShown = shownAt - d.mono();
    const hiddenAt = d.life.hiddenAt();
    // the device's state, or none after a while: the trace is written whatever the shell does
    const device = Promise.race([
      d.device().catch((e: unknown) => (d.report(e), null)),
      d.wait(DEVICE_WAIT_MS).then(() => null),
    ]);
    let [lastTick, lastSample, pausedMs] = [shownAt, shownAt, 0];
    const s = sampler(d, shownAt, () => pausedMs);
    s.sendAll(); // the first at once: the moment shown is the one that matters
    const stop = d.every(PAUSE_TICK_MS, () => {
      const at = d.now();
      pausedMs = Math.max(pausedMs, at - lastTick - PAUSE_TICK_MS);
      lastTick = at;
      if (at - lastSample >= TRACE_EVERY_MS) {
        lastSample = at;
        s.sendAll();
      }
      if (at - shownAt < TRACE_MAX_MS && !settled(s.samples, s.waiting(), at - shownAt)) return;
      stop();
      s.close();
      const t = { shownAt, end: at, hiddenAt, driftMs: at - d.mono() - offsetAtShown };
      void device
        .then((dev) => writeTrace(d, { ...t, device: dev }, s))
        .catch(d.report)
        .finally(() => (running = false));
    });
  };
}

/**
 * [UI-113] The page's life, kept from the start: when it was last hidden and shown (the page's own owner of those,
 * `page-life.ts`), and its focus and the network's state, each with its time.
 */
function pageLife(win: Window, life: Pick<AppPageLife, 'onShown' | 'onHidden'>, now: () => number): PageLife {
  const changes: { at: number; name: string }[] = [];
  let hiddenAt: number | null = null;
  const note = (name: string) => {
    changes.push({ at: now(), name });
    if (changes.length > 100) changes.shift();
  };
  life.onHidden(() => {
    hiddenAt = now();
    note('hidden');
  });
  life.onShown(() => note('shown'));
  for (const name of ['focus', 'blur', 'online', 'offline'] as const) win.addEventListener(name, () => note(name));
  return { hiddenAt: () => hiddenAt, since: (at) => changes.filter((c) => c.at >= at) };
}

/** A worker that only answers (`echo-worker.ts`), with a port given to it. */
function echoWorker(answered: (e: MessageEvent<{ id: number; had: number }>) => void) {
  const worker = new Worker(new URL('./echo-worker.ts', import.meta.url), { type: 'module' });
  const channel = new MessageChannel();
  worker.postMessage({ port: channel.port2 }, [channel.port2]);
  worker.onmessage = answered;
  channel.port1.onmessage = answered;
  return { worker, port: channel.port1 };
}
type Echo = ReturnType<typeof echoWorker>;

/**
 * The test workers' hops (ADR 224's amendment): one made for each trace (its message, a port given to it, its timer); one
 * made at the start, as old as Evolu's workers and frozen with them (its message, its timer); and two made at the start,
 * the first asking the second through a port passed between them, as Evolu's coordinator asks its database worker. A worker
 * that can't be made fails its hops, reported once, never the app.
 */
function echoHops(): { hops: Pick<ResumeTraceDeps['hops'], EchoHop>; renew: () => void } {
  let next = 0;
  const waiting = new Map<number, (had: number) => void>();
  const answered = (e: MessageEvent<{ id: number; had: number }>) => {
    waiting.get(e.data.id)?.(e.data.had);
    waiting.delete(e.data.id);
  };
  /** A worker made now, or its failure kept to report as its hop's. */
  const made = (make: () => Echo): (() => Echo) => {
    try {
      const echo = make();
      return () => echo;
    } catch (e) {
      return () => {
        throw e;
      };
    }
  };
  const aged = made(() => echoWorker(answered));
  const paired = made(() => {
    const first = echoWorker(answered);
    const second = new Worker(new URL('./echo-worker.ts', import.meta.url), { type: 'module' });
    const link = new MessageChannel();
    first.worker.postMessage({ pair: link.port1 }, [link.port1]);
    second.postMessage({ pairOf: link.port2 }, [link.port2]);
    return first;
  });
  let fresh: Echo | null = null;
  const broken = new Set<() => Echo>(); // a worker that couldn't be made: its hops never answer, its failure reported once
  const ask =
    (target: () => Echo, post: (e: Echo, m: unknown) => void, m: Record<string, unknown> = {}) =>
    () =>
      new Promise<number | undefined>((resolve) => {
        if (broken.has(target)) return; // counted as never answered
        const id = ++next;
        try {
          post(target(), { ...m, id });
        } catch (e) {
          broken.add(target);
          throw e; // the hop's failure, reported once
        }
        waiting.set(id, resolve);
      });
  const freshOne = () => (fresh ??= echoWorker(answered));
  const message = (e: Echo, m: unknown) => e.worker.postMessage(m);
  return {
    hops: {
      worker: ask(freshOne, message),
      workerPort: ask(freshOne, (e, m) => e.port.postMessage(m)),
      workerTimer: ask(freshOne, message, { timer: true }),
      agedWorker: ask(aged, message),
      agedWorkerTimer: ask(aged, message, { timer: true }),
      pairPort: ask(paired, message, { via: 'pair' }),
    },
    renew: () => {
      fresh?.worker.terminate();
      fresh = null;
    },
  };
}
type EchoHop = 'worker' | 'workerPort' | 'workerTimer' | 'agedWorker' | 'agedWorkerTimer' | 'pairPort';

/** The page's own hops: a `setTimeout(0)`, and a message through a port to itself. */
function pageHops(): Pick<ResumeTraceDeps['hops'], 'pageTimer' | 'pagePort'> {
  const channel = new MessageChannel();
  const waiting: (() => void)[] = [];
  channel.port2.onmessage = () => waiting.shift()?.();
  return {
    pageTimer: () => new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 0)),
    pagePort: () =>
      new Promise<undefined>((resolve) => {
        waiting.push(() => resolve(undefined));
        channel.port1.postMessage(null);
      }),
  };
}

/** [UI-113] The device's trace: on iOS (where the diagnostic log is), over the database opened; elsewhere none. */
export function deviceResumeProbe(
  opened: { ping: () => Promise<number> },
  wakes: WakeShell | null,
  life: Pick<AppPageLife, 'onShown' | 'onHidden'>,
): (() => void) | null {
  if (!wakes) return null;
  const echo = echoHops(); // the workers made at the start are made now, as the app starts
  return resumeTrace({
    now: timerNow,
    mono: () => performance.now(),
    every: windowEvery,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    hops: { database: opened.ping, ...echo.hops, ...pageHops() },
    eventsSince: evoluEventsSince,
    collect: () => collectTrace(TRACE_COLLECT_MS),
    renew: echo.renew,
    life: pageLife(window, life, timerNow),
    device: wakes.deviceState,
    log: (lines) => wakes.logTogether(lines),
    report: (e) => logRaw('the diagnostic log', e),
  });
}
